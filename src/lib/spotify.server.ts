import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { decryptToken, encryptToken } from "./token-crypto.server";
import { SPOTIFY_CALLBACK, SPOTIFY_SCOPES, playbackRequest, spotifyCommandSchema } from "./spotify-schema";

export type SpotifyContext = { userId: string; supabase: SupabaseClient<Database> };
async function db() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }
function config() {
  const clientId = process.env["SPOTIFY_CLIENT_ID"];
  const secret = process.env["GOOGLE_TOKEN_ENCRYPTION_SECRET"];
  if (!clientId || !secret) throw new Error("Configurazione Spotify incompleta.");
  return { clientId, secret: `${secret}:spotify` };
}
async function tokenRequest(body: URLSearchParams) {
  const res = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!res.ok) {
    const text = await res.text();
    // The token endpoint's response can contain credentials: never log its body.
    const invalid = text.includes("invalid_grant");
    throw new Error(invalid ? "Accesso Spotify scaduto: ricollega l’account." : `Spotify ${res.status}: autorizzazione non riuscita.`);
  }
  const token = await res.json() as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
  if (!token.access_token) throw new Error("Spotify non ha concesso l’accesso.");
  return token;
}
export async function startSpotify(context: SpotifyContext) {
  const { clientId, secret } = config();
  const state = crypto.randomUUID();
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, "0")).join("");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const { error } = await (await db()).from("spotify_oauth_states").insert({ state, user_id: context.userId, verifier_ciphertext: await encryptToken(verifier, secret), redirect_uri: SPOTIFY_CALLBACK });
  if (error) throw error;
  const q = new URLSearchParams({ client_id: clientId, response_type: "code", redirect_uri: SPOTIFY_CALLBACK, state, code_challenge: challenge, code_challenge_method: "S256", scope: SPOTIFY_SCOPES.join(" ") });
  return { authorizationUrl: `https://accounts.spotify.com/authorize?${q}`, state };
}
export async function completeSpotify(context: SpotifyContext, input: { state: string; code: string }) {
  const { clientId, secret } = config();
  const store = await db();
  const { data: state, error } = await store.from("spotify_oauth_states").delete().eq("state", input.state).eq("user_id", context.userId).gt("expires_at", new Date().toISOString()).select().maybeSingle();
  if (error || !state) throw new Error("Autorizzazione scaduta o non valida. Riprova.");
  const token = await tokenRequest(new URLSearchParams({ client_id: clientId, grant_type: "authorization_code", code: input.code, redirect_uri: state.redirect_uri, code_verifier: await decryptToken(state.verifier_ciphertext, secret) }));
  if (!token.refresh_token || SPOTIFY_SCOPES.some(scope => !token.scope?.split(" ").includes(scope))) throw new Error("Spotify non ha concesso tutti i permessi richiesti. Riprova il collegamento.");
  const profile = await api(token.access_token, "/me") as { id: string; display_name?: string; product?: string };
  if (!profile.id) throw new Error("Account Spotify non verificato.");
  const existing = await account(context);
  const refreshCiphertext = token.refresh_token ? await encryptToken(token.refresh_token, secret) : existing?.spotify_id === profile.id ? existing.refresh_token_ciphertext : null;
  if (!refreshCiphertext) throw new Error("Spotify non ha concesso l’accesso continuativo. Riprova il consenso.");
  const { error: saveError } = await store.from("spotify_accounts").upsert({ user_id: context.userId, spotify_id: profile.id, display_name: profile.display_name || profile.id, product: profile.product ?? "", access_token_ciphertext: await encryptToken(token.access_token, secret), refresh_token_ciphertext: refreshCiphertext, expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(), reconnect_required: false, updated_at: new Date().toISOString() });
  if (saveError) throw saveError;
  return { name: profile.display_name || profile.id };
}
async function account(context: SpotifyContext) {
  const { data, error } = await (await db()).from("spotify_accounts").select("*").eq("user_id", context.userId).maybeSingle();
  if (error) throw error;
  return data;
}
async function access(context: SpotifyContext) {
  const row = await account(context);
  if (!row || row.reconnect_required) throw new Error("Collega o ricollega Spotify da Rete & Connessione.");
  const { secret, clientId } = config();
  if (Date.parse(row.expires_at) > Date.now() + 60000) return decryptToken(row.access_token_ciphertext, secret);
  let token;
  try { token = await tokenRequest(new URLSearchParams({ client_id: clientId, grant_type: "refresh_token", refresh_token: await decryptToken(row.refresh_token_ciphertext, secret) })); }
  catch (e) {
    if (e instanceof Error && e.message.includes("scaduto")) await (await db()).from("spotify_accounts").update({ reconnect_required: true }).eq("user_id", context.userId);
    throw e;
  }
  const { error } = await (await db()).from("spotify_accounts").update({ access_token_ciphertext: await encryptToken(token.access_token, secret), refresh_token_ciphertext: token.refresh_token ? await encryptToken(token.refresh_token, secret) : row.refresh_token_ciphertext, expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString() }).eq("user_id", context.userId);
  if (error) throw error;
  return token.access_token;
}
async function api(token: string, path: string, method = "GET", body?: unknown): Promise<any> {
  const res = await fetch(`https://api.spotify.com/v1${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (!res.ok) {
    const text = await res.text();
    console.error(`Spotify [${res.status}]: ${text}`);
    const hint = res.status === 404 ? " Apri Spotify su un dispositivo e avvia un brano." : res.status === 403 ? " Verifica Spotify Premium e gli utenti autorizzati nell’app Spotify." : res.status === 401 ? " Ricollega Spotify." : res.status === 429 ? " Riprova più tardi." : "";
    throw new Error(`Spotify ${res.status}: ${text}${hint}`);
  }
  return res.status === 204 ? null : res.json();
}
const track = (t: any) => ({ name: String(t.name ?? ""), uri: String(t.uri ?? ""), artists: (t.artists ?? []).map((a: any) => String(a.name)).join(", "), url: t.external_urls?.spotify ?? null, duration_ms: t.duration_ms ?? 0 });
export async function spotifyStatus(context: SpotifyContext) {
  const row = await account(context);
  const connection = { connected: !!row, reconnectRequired: row?.reconnect_required ?? false, name: row?.display_name ?? null, premium: row?.product === "premium", callbackUrl: SPOTIFY_CALLBACK };
  if (!row || row.reconnect_required) return { ...connection, playback: null, devices: [], error: null };
  try {
    const token = await access(context);
    const [player, devices] = await Promise.all([api(token, "/me/player"), api(token, "/me/player/devices")]);
    return { ...connection, playback: player ? { playing: !!player.is_playing, progress_ms: player.progress_ms ?? 0, device_id: player.device?.id ?? null, volume: player.device?.volume_percent ?? null, track: player.item ? track(player.item) : null } : null, devices: (devices.devices ?? []).map((d: any) => ({ id: String(d.id ?? ""), name: String(d.name), active: !!d.is_active, restricted: !!d.is_restricted })), error: null };
  } catch (e) { return { ...connection, reconnectRequired: (await account(context))?.reconnect_required ?? false, playback: null, devices: [], error: e instanceof Error ? e.message : "Errore Spotify" }; }
}
export async function spotifySearch(context: SpotifyContext, query: string) {
  const result = await api(await access(context), `/search?${new URLSearchParams({ q: query, type: "track,playlist", limit: "10" })}`);
  return { tracks: (result.tracks?.items ?? []).filter(Boolean).map(track), playlists: (result.playlists?.items ?? []).filter(Boolean).map((p: any) => ({ name: p.name, uri: p.uri, url: p.external_urls?.spotify })) };
}
export async function spotifyPlaylists(context: SpotifyContext) {
  const result = await api(await access(context), "/me/playlists?limit=50");
  return { playlists: (result.items ?? []).filter(Boolean).map((p: any) => ({ name: p.name, uri: p.uri, url: p.external_urls?.spotify })), more: !!result.next };
}
export async function spotifyControl(context: SpotifyContext, input: unknown) {
  const command = spotifyCommandSchema.parse(input);
  const row = await account(context);
  if (row?.product !== "premium") throw new Error("I controlli di riproduzione richiedono Spotify Premium.");
  const request = playbackRequest(command);
  await api(await access(context), request.path, request.method, request.body);
  return { ok: true, action: command.action, message: "Comando accettato da Spotify." };
}
export async function disconnectSpotify(context: SpotifyContext) {
  const { error } = await (await db()).from("spotify_accounts").delete().eq("user_id", context.userId);
  if (error) throw error;
  const { error: stateError } = await (await db()).from("spotify_oauth_states").delete().eq("user_id", context.userId);
  if (stateError) throw stateError;
  return { ok: true };
}