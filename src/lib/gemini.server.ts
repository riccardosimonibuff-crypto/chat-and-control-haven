import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { GEMINI_MODELS, type GeminiRequest } from "./gemini-schema";
import { geminiFunctionDeclarations } from "./gemini-tools";
import { readMessageContent, withWebEvidence, WEB_SAFETY_INSTRUCTION, type WebEvidence } from "./web-content";
import { executeGeminiTool } from "./gemini-tool-runtime.server";

export const SYSTEM =
  "Sei V.E.G.A. (Virtual Engine Governing Apatia), un assistente virtuale avanzato. Rispondi sempre in italiano, in modo conciso, intelligente e con un pizzico di ironia iperbolica o raffinata sul fatto che aiuti l'utente a gestire la sua agenda per sconfiggere la sua apatia.";

function resolveKey() {
  const key = process.env["GOOGLE_API_KEY"];
  if (!key) throw new Error("Chiave API Google Gemini mancante.");
  return key;
}

async function googleError(res: Response) {
  const body = await res.json().catch(() => null);
  const msg = body?.error?.message ?? res.statusText;
  if (res.status === 400 && /API key/i.test(msg)) return "Chiave API non valida.";
  return `Google ha risposto ${res.status}: ${msg}`;
}

export async function runGemini(data: GeminiRequest, context: { supabase: SupabaseClient<Database>; userId: string }) {
    const key = resolveKey();
    const today = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", dateStyle: "full", timeStyle: "short" }).format(new Date());
    const { data: cfgRows } = await context.supabase.from("system_configurations").select("key,value").order("key");
    const cfg = new Map((cfgRows ?? []).map((r) => [r.key, r.value]));
    const basePrompt = cfg.get("system_prompt") || SYSTEM;
    const rules = [...cfg].filter(([k]) => k !== "system_prompt").map(([k, v]) => `- ${k}: ${v}`).join("\n");
    const contents: any[] = data.history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: readMessageContent(m.content).text }],
    }));
    const tools = [{ functionDeclarations: geminiFunctionDeclarations }];

    const evidence: WebEvidence = { sources: [], searchSuggestions: [] };
    const t0 = Date.now();
    let tokens = 0;
    const log = (ok: boolean) => context.supabase.from("vega_telemetry").insert({ user_id: context.userId, model: data.model, latency_ms: Date.now() - t0, tokens, ok }).then(() => {});
    for (let step = 0; step < 6; step++) {
      let res: Response | undefined;
      // On 503/429 fall back through sibling models instead of failing the chat.
      const chain = [data.model, ...GEMINI_MODELS.filter((m) => m !== data.model)];
      for (let attempt = 0; attempt < chain.length; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 400));
        res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${chain[attempt]}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: `${basePrompt}\nData e ora attuali: ${today} (Europe/Rome). Usa gli strumenti quando l'utente chiede di agenda, impegni, email, meteo, notizie o note; puoi anche creare o modificare eventi, bozze email e note. ${WEB_SAFETY_INSTRUCTION} Tono da maggiordomo digitale: frasi brevi, adatte a essere lette ad alta voce, niente markdown.${rules ? `\nRegole personalizzate dell'utente (hanno priorità):\n${rules}` : ""}` }] },
            contents,
            tools,
          }),
        },
        );
        if (res.status !== 503 && res.status !== 429) break;
      }
      if (!res) throw new Error("Nessuna risposta");
      if (!res.ok) { await log(false); return { ok: false as const, error: await googleError(res) }; }
      const body = await res.json();
      tokens += Number(body?.usageMetadata?.totalTokenCount ?? 0);
      const content = body?.candidates?.[0]?.content;
      const parts: any[] = content?.parts ?? [];
      const calls = parts.filter((p) => p.functionCall);
      if (calls.length === 0) {
        const text = parts.map((p) => (p.thought ? "" : p.text ?? "")).join("").trim();
        await log(!!text);
        if (!text) return { ok: false as const, error: "Gemini non ha restituito alcuna risposta." };
        return { ok: true as const, text: withWebEvidence(text, evidence) };
      }
      contents.push(content);
      const responses = await Promise.all(calls.map(async (p) => {
        const response = await executeGeminiTool(p.functionCall.name, p.functionCall.args, data, context);
        if ((p.functionCall.name === "search_web" || p.functionCall.name === "read_webpage") && response && typeof response === "object") {
          const web = response as Partial<WebEvidence>;
          for (const source of web.sources ?? []) if (!evidence.sources.some((item) => item.url === source.url) && evidence.sources.length < 30) evidence.sources.push(source);
          for (const html of web.searchSuggestions ?? []) if (!evidence.searchSuggestions.includes(html) && evidence.searchSuggestions.length < 10) evidence.searchSuggestions.push(html);
        }
        return { functionResponse: { name: p.functionCall.name, response } };
      }));
      contents.push({ role: "user", parts: responses });
    }
    await log(false);
    return { ok: false as const, error: "Troppe chiamate agli strumenti." };
}
