import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import type { SpotifyContext } from "@/lib/spotify.server";
import { playbackRequest, spotifyCommandSchema, spotifyReturnPath } from "@/lib/spotify-schema";

const mocks = vi.hoisted(() => ({ from: vi.fn(), encrypt: vi.fn(async () => "ciphertext"), decrypt: vi.fn(async () => "test-token") }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@/lib/token-crypto.server", () => ({ encryptToken: mocks.encrypt, decryptToken: mocks.decrypt }));
import { completeSpotify, spotifyControl, spotifyStatus, startSpotify } from "@/lib/spotify.server";
const context = { userId: "user-a" } as SpotifyContext;
function query(result: unknown) {
  const chain: Record<string, any> = {};
  for (const name of ["select", "insert", "update", "upsert", "delete", "eq", "gt", "maybeSingle"]) chain[name] = vi.fn(() => chain);
  chain["then"] = (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve);
  return chain;
}
describe("Spotify private OAuth and playback", () => {
  it("returns to the same tab with the authorization code only in the URL fragment", () => {
    const path = spotifyReturnPath({ code: "one-time-code", state: "one-time-state", error: null });
    expect(path.startsWith("/rete#")).toBe(true);
    expect(path).toContain("spotify_code=one-time-code");
    expect(path).toContain("spotify_state=one-time-state");
    expect(path.split("?")).toHaveLength(1);
  });
  beforeEach(() => {
    vi.clearAllMocks(); vi.stubGlobal("crypto", webcrypto);
    vi.stubEnv("SPOTIFY_CLIENT_ID", "test-client"); vi.stubEnv("GOOGLE_TOKEN_ENCRYPTION_SECRET", "test-secret");
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it("strips no validation: volume is an integer between 0 and 100", () => {
    expect(spotifyCommandSchema.safeParse({ action: "volume", volume: 0 }).success).toBe(true);
    expect(spotifyCommandSchema.safeParse({ action: "volume", volume: 100 }).success).toBe(true);
    for (const volume of [-1, 101, 1.5]) expect(spotifyCommandSchema.safeParse({ action: "volume", volume }).success).toBe(false);
    expect(spotifyCommandSchema.safeParse({ action: "volume" }).success).toBe(false);
  });
  it("plays a track as URIs and a playlist as context, never an arbitrary URL", () => {
    const id = "a".repeat(22);
    expect(playbackRequest({ action: "play", uri: `spotify:track:${id}` }).body).toEqual({ uris: [`spotify:track:${id}`] });
    expect(playbackRequest({ action: "play", uri: `spotify:playlist:${id}` }).body).toEqual({ context_uri: `spotify:playlist:${id}` });
    expect(spotifyCommandSchema.safeParse({ action: "play", uri: "https://evil.test" }).success).toBe(false);
    expect(spotifyCommandSchema.safeParse({ action: "transfer" }).success).toBe(false);
  });
  it("persists PKCE state for the verified user and uses S256", async () => {
    const chain = query({ error: null }); mocks.from.mockReturnValue(chain);
    const result = await startSpotify(context);
    const url = new URL(result.authorizationUrl);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("https://chat-and-control-haven.lovable.app/api/public/spotify/return");
    expect(chain["insert"]).toHaveBeenCalledWith(expect.objectContaining({ user_id: "user-a", verifier_ciphertext: "ciphertext" }));
  });
  it("rejects expired, replayed or foreign state before exchanging a token", async () => {
    const chain = query({ data: null, error: null }); mocks.from.mockReturnValue(chain);
    await expect(completeSpotify(context, { code: "code", state: "foreign-state" })).rejects.toThrow("scaduta");
    expect(chain["delete"]).toHaveBeenCalled();
    expect(chain["eq"]).toHaveBeenCalledWith("user_id", "user-a");
    expect(chain["gt"]).toHaveBeenCalledWith("expires_at", expect.any(String));
    expect(fetch).not.toHaveBeenCalled();
  });
  it("saves only encrypted tokens after successful personal consent", async () => {
    const state = query({ data: { redirect_uri: "https://vega.test/return", verifier_ciphertext: "cipher" } });
    const save = query({ error: null });
    mocks.from.mockImplementation((table: string) => table === "spotify_oauth_states" ? state : save);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "access-test", refresh_token: "refresh-test", expires_in: 3600, scope: "user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative" })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "spotify-a", display_name: "Riccardo", product: "premium" })));
    expect(await completeSpotify(context, { code: "code", state: "state" })).toEqual({ name: "Riccardo" });
    expect(save["upsert"]).toHaveBeenCalledWith(expect.objectContaining({ user_id: "user-a", access_token_ciphertext: "ciphertext", refresh_token_ciphertext: "ciphertext" }));
  });
  it("returns only this user's safe disconnected state", async () => {
    const chain = query({ data: null }); mocks.from.mockReturnValue(chain);
    const result = await spotifyStatus(context);
    expect(result.connected).toBe(false);
    expect(chain["eq"]).toHaveBeenCalledWith("user_id", "user-a");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("requires Premium for playback before calling Spotify", async () => {
    mocks.from.mockReturnValue(query({ data: { product: "free" } }));
    await expect(spotifyControl(context, { action: "play" })).rejects.toThrow("Premium");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("renews an expired Spotify token and persists it without repeating consent", async () => {
    const chain = query({ data: { product: "premium", expires_at: "2020-01-01T00:00:00Z", access_token_ciphertext: "old", refresh_token_ciphertext: "refresh", reconnect_required: false }, error: null });
    mocks.from.mockReturnValue(chain);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "renewed", expires_in: 3600 })))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ devices: [] })));
    const result = await spotifyStatus(context);
    expect(result.connected).toBe(true);
    expect(result.error).toBeNull();
    expect(chain["update"]).toHaveBeenCalledWith(expect.objectContaining({ access_token_ciphertext: "ciphertext", refresh_token_ciphertext: "refresh" }));
    expect(chain["eq"]).toHaveBeenCalledWith("user_id", "user-a");
    expect(fetch).toHaveBeenCalledWith("https://accounts.spotify.com/api/token", expect.objectContaining({ body: expect.any(URLSearchParams) }));
  });
  it("never retries an ambiguous playback command", async () => {
    mocks.from.mockReturnValue(query({ data: { product: "premium", expires_at: new Date(Date.now() + 3600000).toISOString(), access_token_ciphertext: "cipher" } }));
    vi.mocked(fetch).mockRejectedValue(new Error("network timeout"));
    await expect(spotifyControl(context, { action: "next" })).rejects.toThrow("network timeout");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("https://api.spotify.com/v1/me/player/next", expect.objectContaining({ method: "POST" }));
  });
});