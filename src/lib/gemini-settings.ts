import { GEMINI_MODELS } from "./gemini.functions";

export type GeminiModel = (typeof GEMINI_MODELS)[number];
const KEY = "vega.gemini";

export function loadGemini(): { model: GeminiModel } {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const model = GEMINI_MODELS.includes(stored.model) ? stored.model as GeminiModel : "gemini-3.5-flash";
    // Remove legacy browser-stored API keys: the server secret is the only credential source.
    localStorage.setItem(KEY, JSON.stringify({ model }));
    return { model };
  } catch {
    return { model: "gemini-3.5-flash" };
  }
}

export function saveGemini(value: { model: GeminiModel }) {
  localStorage.setItem(KEY, JSON.stringify(value));
}
