import { describe, expect, it } from "vitest";
import { pcm16FromFloat32, splitSpeech, VOICE_PLAYBACK_RATE } from "@/lib/voice-audio";
import { extractWakeCommand, localRecognitionReady } from "@/lib/voice-command";

describe("Voice plan", () => {
  it("plays standard voice at 1.2 times normal speed", () => {
    expect(VOICE_PLAYBACK_RATE).toBe(1.2);
  });
  it("segments long speech without losing words", () => {
    const text = Array.from({ length: 100 }, (_, i) => `parola${i}`).join(" ");
    const parts = splitSpeech(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.length <= 240)).toBe(true);
    expect(parts.join(" ")).toBe(text);
  });
  it("sends only the command after Vega", () => {
    expect(extractWakeCommand("Ehi Vega controlla l’agenda")).toBe("controlla l’agenda");
    expect(extractWakeCommand("controlla l’agenda")).toBeNull();
  });
  it("keeps local Italian recognition fail-closed", () => {
    expect(localRecognitionReady("available")).toBe(true);
    expect(localRecognitionReady("unavailable")).toBe(false);
    expect(localRecognitionReady("downloadable")).toBe(false);
  });
  it("encodes signed little-endian PCM and resamples to 16 kHz", () => {
    const bytes = pcm16FromFloat32(new Float32Array([-1, -1, -1, 1, 1, 1]), 48000);
    const data = new DataView(bytes.buffer);
    expect(bytes.length).toBe(4);
    expect(data.getInt16(0, true)).toBe(-32768);
    expect(data.getInt16(2, true)).toBe(32767);
  });
});
