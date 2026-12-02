import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { webhookSecret } from "@/lib/telegram-security";

const mocks = vi.hoisted(() => ({
  from: vi.fn(), userFrom: vi.fn(), setSession: vi.fn(), runGemini: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: mocks.userFrom, auth: { setSession: mocks.setSession } }) }));
vi.mock("@/lib/token-crypto.server", () => ({
  decryptToken: async () => JSON.stringify({ access_token: "test-access", refresh_token: "test-refresh" }),
  encryptToken: async () => "encrypted-session",
}));
vi.mock("@/lib/gemini.server", () => ({ runGemini: mocks.runGemini }));
import { handleTelegram } from "@/lib/telegram.server";

function query(result: unknown) {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "insert", "eq", "gt", "order", "limit", "single", "maybeSingle"]) chain[name] = vi.fn(() => chain);
  chain['then'] = (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve);
  return chain;
}
async function request(text = "Rispondi: collaudo Telegram riuscito") {
  return new Request("https://vega.test/api/public/telegram/webhook", {
    method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": await webhookSecret("test-key") },
    body: JSON.stringify({ update_id: 42, message: { message_id: 12, from: { id: 12345 }, chat: { id: 12345, type: "private" }, text } }),
  });
}

describe("Telegram bridge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("crypto", webcrypto);
    vi.stubEnv("TELEGRAM_API_KEY", "test-key"); vi.stubEnv("LOVABLE_API_KEY", "test-gateway");
    vi.stubEnv("TELEGRAM_CHAT_ID", "12345"); vi.stubEnv("GOOGLE_TOKEN_ENCRYPTION_SECRET", "test-encryption");
    vi.stubEnv("SUPABASE_URL", "https://backend.test"); vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }))));
  });
  it("rejects an unsigned webhook before any data access", async () => {
    const response = await handleTelegram(new Request("https://vega.test", { method: "POST", body: "{}" }));
    expect(response.status).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("uses the verified user's RLS client, persists both messages, and delivers a reply", async () => {
    const link = { user_id: "user-a", session_ciphertext: "encrypted" };
    mocks.from.mockImplementation((table: string) => query(table === "telegram_links" ? { data: link, error: null } : { error: null }));
    mocks.setSession.mockResolvedValue({ data: { user: { id: "user-a" }, session: { access_token: "test", refresh_token: "refresh" } }, error: null });
    const inserts: unknown[] = [];
    mocks.userFrom.mockImplementation(() => {
      const chain = query({ data: [{ role: "user", content: "Rispondi: collaudo Telegram riuscito" }], error: null });
      chain['insert'] = vi.fn((row: unknown) => { inserts.push(row); return chain; });
      return chain;
    });
    mocks.runGemini.mockResolvedValue({ ok: true, text: "Collaudo Telegram riuscito, signore." });
    expect((await handleTelegram(await request())).status).toBe(200);
    expect(inserts).toEqual([
      { user_id: "user-a", role: "user", content: "Rispondi: collaudo Telegram riuscito", source: "telegram" },
      { user_id: "user-a", role: "assistant", content: "Collaudo Telegram riuscito, signore.", source: "telegram" },
    ]);
    expect(mocks.runGemini).toHaveBeenCalledWith(expect.objectContaining({ model: "gemini-3.5-flash" }), expect.objectContaining({ userId: "user-a", supabase: expect.objectContaining({ from: mocks.userFrom }) }));
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/sendMessage"), expect.objectContaining({ body: JSON.stringify({ chat_id: "12345", text: "Collaudo Telegram riuscito, signore." }) }));
  });
  it("does not run tools again when Telegram retries an already claimed update", async () => {
    let updateQueries = 0;
    mocks.from.mockImplementation((table: string) => {
      if (table === "telegram_links") return query({ data: { user_id: "user-a" } });
      updateQueries++;
      return query(updateQueries === 1 ? { error: { code: "23505" } } : { data: { status: "processing", reply: null } });
    });
    expect((await handleTelegram(await request())).status).toBe(200);
    expect(mocks.runGemini).not.toHaveBeenCalled();
    expect(mocks.userFrom).not.toHaveBeenCalled();
  });
  it("fails closed if the delegated session belongs to another user", async () => {
    mocks.from.mockImplementation((table: string) => query(table === "telegram_links" ? { data: { user_id: "user-a" } } : { error: null }));
    mocks.setSession.mockResolvedValue({ data: { user: { id: "user-b" }, session: { access_token: "test", refresh_token: "refresh" } }, error: null });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await handleTelegram(await request())).status).toBe(200);
    expect(mocks.userFrom).not.toHaveBeenCalled();
    expect(mocks.runGemini).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
