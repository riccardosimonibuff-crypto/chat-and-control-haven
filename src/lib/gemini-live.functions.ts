import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildGeminiLiveSetup } from "./gemini-live";

export const createGeminiLiveSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const key = process.env["GOOGLE_API_KEY"];
    if (!key) throw new Error("Chiave API Google Gemini mancante nei Secrets del progetto.");
    const [{ data: cfgRows, error: cfgError }, { data: history, error: historyError }] = await Promise.all([
      context.supabase.from("system_configurations").select("key,value").order("key"),
      context.supabase.from("messages").select("role,content").order("created_at", { ascending: false }).limit(12),
    ]);
    if (cfgError || historyError) throw new Error("Impossibile caricare la memoria di V.E.G.A.");
    const cfg = new Map((cfgRows ?? []).map((r) => [r.key, r.value]));
    const { SYSTEM } = await import("./gemini.server");
    const setup = buildGeminiLiveSetup(
      cfg.get("system_prompt") || SYSTEM,
      [...cfg].filter(([k]) => k !== "system_prompt").map(([k, v]) => `- ${k}: ${v}`).join("\n"),
      (history ?? []).reverse(),
    );
    const now = Date.now();
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        bidiGenerateContentSetup: setup,
      }),
    });
    const body = await response.json().catch(() => null) as { name?: string; error?: { message?: string } } | null;
    if (!response.ok) throw new Error(`Google Live ha risposto ${response.status}: ${body?.error?.message ?? response.statusText}`);
    if (!body?.name) throw new Error("Google Live non ha restituito un token temporaneo valido.");
    return { token: body.name, setup };
  });

const liveToolInput = z.object({
  name: z.string().trim().min(1).max(80),
  args: z.record(z.unknown()).default({}),
  location: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable().optional(),
});

type LiveToolValue = null | boolean | number | string | LiveToolValue[] | { [key: string]: LiveToolValue };

export const runGeminiLiveTool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveToolInput.parse(d))
  .handler(async ({ data, context }) => {
    const { executeGeminiTool } = await import("./gemini-tool-runtime.server");
    const raw = await executeGeminiTool(data.name, data.args, { model: "gemini-3.5-flash", history: [], location: data.location }, context);
    const response = JSON.parse(JSON.stringify(raw ?? null)) as LiveToolValue;
    return { response };
  });
