import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { geminiBase, geminiRequest } from "./gemini-schema";
export { GEMINI_MODELS } from "./gemini-schema";

export const testGemini = createServerFn({ method: "POST" })
  .inputValidator((d) => geminiBase.parse(d))
  .handler(async ({ data }) => {
    const key = data.apiKey?.trim() || process.env["GOOGLE_API_KEY"];
    if (!key) throw new Error("Chiave API Google Gemini mancante.");
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${data.model}`, { headers: { "x-goog-api-key": key } });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const message = body?.error?.message ?? res.statusText;
      return { ok: false, message: res.status === 400 && /API key/i.test(message) ? "Chiave API non valida." : `Google ha risposto ${res.status}: ${message}` };
    }
    return { ok: true, message: `Connessione attiva: ${data.model} disponibile.` };
  });

export const askGemini = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => geminiRequest.parse(d))
  .handler(async ({ data, context }) => {
    const { runGemini } = await import("./gemini.server");
    return runGemini(data, context);
  });
