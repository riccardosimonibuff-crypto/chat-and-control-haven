import { describe, expect, it } from "vitest";
import { geminiBase, geminiRequest } from "@/lib/gemini-schema";

describe("Gemini persistent server connection", () => {
  it("does not accept a browser API key in connection tests", () => {
    expect(geminiBase.parse({ model: "gemini-3.5-flash", apiKey: "legacy-browser-key" })).toEqual({ model: "gemini-3.5-flash" });
  });

  it("does not accept a browser API key in chat requests", () => {
    expect(geminiRequest.parse({ model: "gemini-3.5-flash", history: [], apiKey: "legacy-browser-key" })).toEqual({ model: "gemini-3.5-flash", history: [] });
  });
});
