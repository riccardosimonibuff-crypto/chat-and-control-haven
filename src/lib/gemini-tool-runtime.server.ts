import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { GeminiRequest } from "./gemini-schema";
import { z } from "zod";

export type GeminiToolContext = { supabase: SupabaseClient<Database>; userId: string };

// Web, Telegram and Gemini Live share this exact authorization and tool boundary.
export async function executeGeminiTool(name: string, rawArgs: unknown, data: GeminiRequest, context: GeminiToolContext): Promise<unknown> {
  try {
    const a: any = rawArgs ?? {};
    const db = context.supabase;
    if (name === "search_web" || name === "read_webpage") {
      const key = process.env["GOOGLE_API_KEY"];
      if (!key) return { error: "Chiave Gemini non disponibile per la navigazione web." };
      return await (await import("./web.server")).retrieveWeb(name, rawArgs, data.model, key);
    }
    if (name === "spotify_status") return await (await import("./spotify.server")).spotifyStatus(context);
    if (name === "spotify_playlists") return await (await import("./spotify.server")).spotifyPlaylists(context);
    if (name === "spotify_search") return await (await import("./spotify.server")).spotifySearch(context, z.string().trim().min(1).max(300).parse(a.query));
    if (name === "spotify_control") return await (await import("./spotify.server")).spotifyControl(context, a);
    const g = await import("./google.server");
    if (name === "get_calendar_events") return await g.getTodayEvents(context.userId);
    if (name === "get_recent_emails") return await g.getRecentEmails(context.userId, true);
    const info = await import("./info.server");
    if (name === "get_weather") return data.location ? await info.getWeather(data.location.lat, data.location.lon) : { error: "Posizione non disponibile: consenti la geolocalizzazione nel browser." };
    if (name === "get_news") return { items: await info.getNews(8) };
    if (name === "list_notes") {
      const { data: n, error } = await db.from("vega_notes").select("id,title,content,updated_at").order("updated_at", { ascending: false }).limit(50);
      return error ? { error: error.message } : { notes: n };
    }
    if (name === "save_note") {
      const row = { title: String(a.title ?? "").slice(0, 200), content: String(a.content ?? "").slice(0, 20000), updated_at: new Date().toISOString() };
      const q = a.note_id ? db.from("vega_notes").update(row).eq("id", String(a.note_id)) : db.from("vega_notes").insert({ ...row, user_id: context.userId });
      const { data: n, error } = await q.select("id").maybeSingle();
      return error ? { error: error.message } : n ? { ok: true, note_id: n.id } : { error: "Nota non trovata" };
    }
    if (name === "delete_note") {
      const { error } = await db.from("vega_notes").delete().eq("id", String(a.note_id));
      return error ? { error: error.message } : { ok: true };
    }
    if (name === "create_calendar_event") return await g.createCalendarEvent(context.userId, a);
    if (name === "update_calendar_event") return await g.updateCalendarEvent(context.userId, a);
    if (name === "create_email_draft") return await g.createEmailDraft(context.userId, a);
    if (name === "update_system_configuration") {
      const k = String(a.key ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 64);
      const v = String(a.new_value ?? "").trim().slice(0, 4000);
      if (!k || !v) return { error: "Chiave o valore mancante" };
      const { error } = await db.from("system_configurations")
        .upsert({ user_id: context.userId, key: k, value: v, updated_at: new Date().toISOString() }, { onConflict: "user_id,key" });
      return error ? { error: error.message } : { ok: true, key: k, value: v };
    }
    return { error: "Funzione sconosciuta" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Errore" };
  }
}
