import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";

const mocks = vi.hoisted(() => ({ adminFrom: vi.fn(), userFrom: vi.fn(), getUser: vi.fn(), telegramCall: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return chain;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.adminFrom } }));
vi.mock("@/lib/telegram.server", () => ({ telegramCall: mocks.telegramCall }));
vi.mock("@/lib/token-crypto.server", () => ({ encryptToken: async () => "renewed-ciphertext" }));
import { pairTelegram } from "@/lib/telegram.functions";

function query(result: unknown) {
  const chain: Record<string, any> = {};
  for (const name of ["select", "eq", "maybeSingle", "update", "upsert"]) chain[name] = vi.fn(() => chain);
  chain["then"] = (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve);
  return chain;
}
const invoke = pairTelegram as unknown as (input: unknown) => Promise<{ connected: boolean; url: string | null }>;
const input = { context: { userId: "user-a", supabase: { from: mocks.userFrom, auth: { getUser: mocks.getUser } } }, data: { accessToken: "test-access", refreshToken: "test-refresh" } };
describe("Persistent Telegram pairing", () => {
  beforeEach(() => {
    vi.clearAllMocks(); vi.stubGlobal("crypto", webcrypto);
    vi.stubEnv("GOOGLE_TOKEN_ENCRYPTION_SECRET", "test-key"); vi.stubEnv("TELEGRAM_CHAT_ID", "12345");
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-a" } }, error: null });
    mocks.telegramCall.mockResolvedValue({ username: "test_bot" });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it("preserves the private pairing when its verified owner renews authorization", async () => {
    const owner = query({ data: { connected_at: "2026-12-04T08:27:43Z", chat_id: "12345" }, error: null });
    const store = query({ error: null });
    mocks.userFrom.mockReturnValue(owner); mocks.adminFrom.mockReturnValue(store);
    expect(await invoke(input)).toEqual({ connected: true, url: null, needsPublish: false });
    expect(store["update"]).toHaveBeenCalledWith({ session_ciphertext: "renewed-ciphertext" });
    expect(store["upsert"]).not.toHaveBeenCalled();
    expect(store["eq"]).toHaveBeenCalledWith("user_id", "user-a");
    expect(owner["eq"]).toHaveBeenCalledWith("user_id", "user-a");
  });
  it("refuses a foreign session before changing any pairing", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-b" } }, error: null });
    await expect(invoke(input)).rejects.toThrow("Accesso non valido");
    expect(mocks.adminFrom).not.toHaveBeenCalled();
    expect(mocks.userFrom).not.toHaveBeenCalled();
  });
});