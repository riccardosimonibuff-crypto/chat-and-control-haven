import { z } from "zod";
export const GEMINI_MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash"] as const;
export const geminiBase = z.object({ apiKey: z.string().max(200).optional(), model: z.enum(GEMINI_MODELS) });
export const geminiRequest = geminiBase.extend({
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).max(200),
  location: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable().optional(),
});
export type GeminiRequest = z.infer<typeof geminiRequest>;
