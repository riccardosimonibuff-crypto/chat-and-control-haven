import { describe, expect, it } from "vitest";
import { buildGeminiLiveSetup, GEMINI_LIVE_MODEL, GEMINI_LIVE_VOICE } from "@/lib/gemini-live";

describe("Gemini Live setup", () => {
  it("uses the real Gemini Live model with the selected masculine Italian voice", () => {
    const setup = buildGeminiLiveSetup("Sei V.E.G.A.", "", [], new Date("2026-12-07T14:25:00Z"));
    expect(setup.model).toBe(`models/${GEMINI_LIVE_MODEL}`);
    expect(setup.generationConfig.responseModalities).toEqual(["AUDIO"]);
    expect(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe(GEMINI_LIVE_VOICE);
    expect(setup.generationConfig.speechConfig.languageCode).toBe("it-IT");
  });

  it("carries personal rules and recent per-user memory into the voice session", () => {
    const setup = buildGeminiLiveSetup("Sei V.E.G.A.", "- appellativo: Comandante", [
      { role: "user", content: "Ricorda il mio appuntamento" },
      { role: "assistant", content: "Lo terrò presente" },
    ]);
    const text = setup.systemInstruction.parts[0]?.text ?? "";
    expect(text).toContain("appellativo: Comandante");
    expect(text).toContain("Ricorda il mio appuntamento");
    expect(text).toContain("Lo terrò presente");
    expect(setup.tools[0]?.functionDeclarations.some((tool) => tool.name === "update_system_configuration")).toBe(true);
    expect(setup.tools[0]?.functionDeclarations.some((tool) => tool.name === "spotify_control")).toBe(true);
  });
});
