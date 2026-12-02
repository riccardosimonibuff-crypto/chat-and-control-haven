import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { decryptToken, encryptToken } from "./token-crypto.server";
import { hashPairingCode, isAllowedTelegramChat, splitTelegramText, telegramUpdate, webhookSecret } from "./telegram-security";

export async function telegramCall(method: string, body: Record<string, unknown> = {}) {
  const key = process.env["TELEGRAM_API_KEY"];
  const gateway = process.env["LOVABLE_API_KEY"];
  if (!key || !gateway) throw new Error("Collegamento Telegram non configurato.");
  const res = await fetch(`https://connector-gateway.lovable.dev/telegram/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${gateway}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error(`Telegram ${method} [${res.status}]: ${await res.text()}`);
    throw new Error(`Telegram non disponibile (${res.status}).`);
  }
  const data = await res.json();
  if (!data.ok) {
    console.error(`Telegram ${method} [${res.status}]: ${data.description}`);
    throw new Error(`Telegram: ${data.description ?? "richiesta rifiutata"}`);
  }
  return data.result;
}

async function send(chatId: string, text: string) {
  for (const part of splitTelegramText(text)) await telegramCall("sendMessage", { chat_id: chatId, text: part });
}

export async function handleTelegram(request: Request) {
  const key = process.env["TELEGRAM_API_KEY"];
  if (!key) return new Response("Unavailable", { status: 503 });
  const actual = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  // Compare fixed-length hashes, never expose either secret.
  const expected = await webhookSecret(key);
  const hashed = await hashPairingCode(actual);
  const expectedHash = await hashPairingCode(expected);
  let diff = hashed.length ^ expectedHash.length;
  for (let i = 0; i < hashed.length; i++) diff |= hashed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  if (diff !== 0) return new Response("Unauthorized", { status: 401 });
  const raw = await request.text();
  if (raw.length > 65536) return new Response("Too large", { status: 413 });
  let parsed;
  try { parsed = telegramUpdate.safeParse(JSON.parse(raw)); } catch { return new Response("Invalid", { status: 400 }); }
  if (!parsed.success) return new Response("Invalid", { status: 400 });
  const update = parsed.data;
  const message = update.message;
  const allowed = process.env["TELEGRAM_CHAT_ID"] ?? "";
  if (!isAllowedTelegramChat(message, allowed) || !message) return Response.json({ ok: true });
  const secret = process.env["GOOGLE_TOKEN_ENCRYPTION_SECRET"];
  if (!secret) return new Response("Unavailable", { status: 503 });
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const text = message.text?.trim();
  const code = text?.match(/^\/start\s+([a-f0-9]{48})$/)?.[1];
  if (code) {
    const { data: linked, error } = await db.from("telegram_links").update({
      chat_id: allowed, connected_at: new Date().toISOString(), pairing_hash: null, pairing_expires_at: null,
    }).eq("pairing_hash", await hashPairingCode(code)).gt("pairing_expires_at", new Date().toISOString()).select("user_id").maybeSingle();
    if (error) return new Response("Unavailable", { status: 503 });
    await send(allowed, linked ? "Collegamento V.E.G.A. attivo, signore. Attendo i suoi comandi." : "Collegamento scaduto o già usato. Generi un nuovo invito da Rete & Connessione.");
    return Response.json({ ok: true });
  }
  const { data: link, error: linkError } = await db.from("telegram_links").select("*").eq("chat_id", allowed).maybeSingle();
  if (linkError) return new Response("Unavailable", { status: 503 });
  if (!link) { await send(allowed, "Colleghi il suo profilo da Rete & Connessione in V.E.G.A."); return Response.json({ ok: true }); }
  if (!text || text === "/start") { await send(allowed, "Sono pronto, signore. Mi invii un comando di testo."); return Response.json({ ok: true }); }
  const { error: claim } = await db.from("telegram_updates").insert({ update_id: update.update_id, user_id: link.user_id, chat_id: allowed });
  if (claim) {
    if (claim.code !== "23505") return new Response("Unavailable", { status: 503 });
    const { data: old } = await db.from("telegram_updates").select("status,reply").eq("update_id", update.update_id).single();
    if (old?.status === "reply_ready" && old.reply) {
      await send(allowed, old.reply);
      await db.from("telegram_updates").update({ status: "completed" }).eq("update_id", update.update_id);
    }
    return Response.json({ ok: true });
  }
  let reply: string;
  try {
    const session = JSON.parse(await decryptToken(link.session_ciphertext, secret));
    const url = process.env["SUPABASE_URL"];
    const publicKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !publicKey) throw new Error("Configurazione mancante");
    const userDb = createClient<Database>(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (publicKey.startsWith("sb_") && headers.get("Authorization") === `Bearer ${publicKey}`) headers.delete("Authorization");
        headers.set("apikey", publicKey);
        return fetch(input, { ...init, headers });
      } },
    });
    const { data, error } = await userDb.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
    if (error || !data.session || data.user?.id !== link.user_id) throw new Error("Ricolleghi Telegram da Rete & Connessione: autorizzazione scaduta.");
    const { error: saveSession } = await db.from("telegram_links").update({ session_ciphertext: await encryptToken(JSON.stringify({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }), secret) }).eq("user_id", link.user_id);
    if (saveSession) throw saveSession;
    const { error: saveMessage } = await userDb.from("messages").insert({ user_id: link.user_id, role: "user", content: text, source: "telegram" });
    if (saveMessage) throw saveMessage;
    const { data: messages, error: historyError } = await userDb.from("messages").select("role,content").order("created_at", { ascending: false }).limit(20);
    if (historyError) throw historyError;
    const history = (messages ?? []).reverse().map((m) => ({ role: m.role === "assistant" ? "assistant" as const : "user" as const, content: m.content }));
    const { runGemini } = await import("./gemini.server");
    const result = await runGemini({ model: "gemini-3.5-flash", history }, { supabase: userDb, userId: link.user_id });
    if (!result.ok) throw new Error(result.error);
    reply = result.text;
    const { error: saveAnswer } = await userDb.from("messages").insert({ user_id: link.user_id, role: "assistant", content: reply, source: "telegram" });
    if (saveAnswer) throw saveAnswer;
  } catch (error) {
    console.error("Telegram bridge failed:", error instanceof Error ? error.message : "Unknown");
    reply = "Non ho completato il comando, signore. Verifichi i collegamenti in V.E.G.A.; se la sessione è scaduta, ricolleghi Telegram. Prima di ripetere un'azione, ne controlli l'esito.";
  }
  const { error: checkpoint } = await db.from("telegram_updates").update({ status: "reply_ready", reply }).eq("update_id", update.update_id);
  if (checkpoint) return new Response("Unavailable", { status: 503 });
  await send(allowed, reply);
  await db.from("telegram_updates").update({ status: "completed" }).eq("update_id", update.update_id);
  return Response.json({ ok: true });
}
