import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const telegramStatus = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from("telegram_links").select("connected_at").eq("user_id", context.userId).maybeSingle();
  if (error) throw new Error("Stato Telegram non disponibile.");
  return { connected: !!data?.connected_at };
});
export const disconnectTelegram = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { error } = await context.supabase.from("telegram_links").delete().eq("user_id", context.userId);
  if (error) throw new Error("Impossibile scollegare Telegram.");
  return { ok: true };
});
export const pairTelegram = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ accessToken: z.string().min(20).max(8192), refreshToken: z.string().min(5).max(4096) }).parse(d))
  .handler(async ({ context, data }) => {
    const { data: verified, error } = await context.supabase.auth.getUser(data.accessToken);
    if (error || verified.user?.id !== context.userId) throw new Error("Accesso non valido. Acceda di nuovo.");
    const key = process.env["GOOGLE_TOKEN_ENCRYPTION_SECRET"];
    if (!key || !process.env["TELEGRAM_CHAT_ID"]) throw new Error("Configurazione Telegram mancante.");
    const { telegramCall } = await import("./telegram.server");
    const { hashPairingCode, webhookSecret } = await import("./telegram-security");
    const { encryptToken } = await import("./token-crypto.server");
    const bot = await telegramCall("getMe");
    if (typeof bot.username !== "string") throw new Error("Bot Telegram non disponibile.");
    const code = Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) => v.toString(16).padStart(2, "0")).join("");
    // Renew authorization without destroying a completed pairing.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing, error: lookupError } = await context.supabase.from("telegram_links").select("connected_at,chat_id").eq("user_id", context.userId).maybeSingle();
    if (lookupError) throw new Error("Impossibile verificare il collegamento Telegram.");
    const sessionCiphertext = await encryptToken(JSON.stringify({ access_token: data.accessToken, refresh_token: data.refreshToken }), key);
    if (existing?.connected_at && existing.chat_id === process.env["TELEGRAM_CHAT_ID"]) {
      const { error: renewed } = await supabaseAdmin.from("telegram_links").update({ session_ciphertext: sessionCiphertext }).eq("user_id", context.userId);
      if (renewed) throw new Error("Impossibile rinnovare l’accesso Telegram.");
      return { connected: true, url: null, needsPublish: false };
    }
    // An unpaired user still needs an expiring, one-time invitation.
    const { error: saved } = await supabaseAdmin.from("telegram_links").upsert({
      user_id: context.userId, chat_id: null, connected_at: null,
      pairing_hash: await hashPairingCode(code), pairing_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      session_ciphertext: sessionCiphertext,
    });
    if (saved) throw new Error("Impossibile preparare il collegamento Telegram.");
    const webhookUrl = "https://chat-and-control-haven.lovable.app/api/public/telegram/webhook";
    const probe = await fetch(webhookUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", redirect: "manual" });
    const connectorKey = process.env["TELEGRAM_API_KEY"];
    const needsPublish = probe.status !== 401;
    if (!needsPublish && connectorKey) await telegramCall("setWebhook", {
      url: webhookUrl, secret_token: await webhookSecret(connectorKey),
      allowed_updates: ["message"], max_connections: 1,
    });
    return { connected: false, url: `https://t.me/${bot.username}?start=${code}`, needsPublish };
  });
