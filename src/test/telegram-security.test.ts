import { describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
vi.stubGlobal("crypto", webcrypto);
import { hashPairingCode, isAllowedTelegramChat, splitTelegramText, telegramUpdate, webhookSecret } from "@/lib/telegram-security";

describe("Telegram access boundary", () => {
  const message = { message_id: 1, chat: { id: 12345, type: "private" }, from: { id: 12345 }, text: "ciao" };
  it("accepts only the configured private sender and chat", () => {
    expect(isAllowedTelegramChat(message, "12345")).toBe(true);
    expect(isAllowedTelegramChat(message, "99999")).toBe(false);
    expect(isAllowedTelegramChat({ ...message, from: { id: 99999 } }, "12345")).toBe(false);
    expect(isAllowedTelegramChat({ ...message, chat: { id: 12345, type: "group" } }, "12345")).toBe(false);
    expect(isAllowedTelegramChat({ ...message, from: { id: 12345, is_bot: true } }, "12345")).toBe(false);
  });
  it("rejects malformed or oversized commands", () => {
    expect(telegramUpdate.safeParse({ update_id: -1, message }).success).toBe(false);
    expect(telegramUpdate.safeParse({ update_id: 1, message: { ...message, text: "a".repeat(4097) } }).success).toBe(false);
    expect(telegramUpdate.safeParse({ update_id: 1, message }).success).toBe(true);
  });
  it("derives secrets deterministically without returning the credential", async () => {
    expect(await hashPairingCode("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await webhookSecret("test-key")).toBe(await hashPairingCode("telegram-webhook:test-key"));
    expect(await webhookSecret("other-key")).not.toBe(await webhookSecret("test-key"));
  });
  it("splits long replies without breaking emoji or dropping content", () => {
    const text = "😀".repeat(4096);
    const parts = splitTelegramText(text);
    expect(parts).toHaveLength(3);
    expect(parts.join("")).toBe(text);
    expect(parts.every((part) => part.length <= 4000)).toBe(true);
  });
});
