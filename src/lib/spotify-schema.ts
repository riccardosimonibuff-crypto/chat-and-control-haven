import { z } from "zod";

export const SPOTIFY_CALLBACK = "https://chat-and-control-haven.lovable.app/api/public/spotify/return";
export const SPOTIFY_PENDING_KEY = "vega.spotify.pending";

export function spotifyReturnPath(input: { code?: string | null; state?: string | null; error?: string | null }) {
  const hash = new URLSearchParams();
  if (input.code) hash.set("spotify_code", input.code);
  if (input.state) hash.set("spotify_state", input.state);
  if (input.error) hash.set("spotify_error", input.error.slice(0, 200));
  return `/rete#${hash.toString()}`;
}

export const SPOTIFY_SCOPES = ["user-read-private", "user-read-playback-state", "user-modify-playback-state", "playlist-read-private", "playlist-read-collaborative"];
export const spotifyCommandSchema = z.object({
  action: z.enum(["play", "pause", "next", "previous", "transfer", "volume"]),
  uri: z.string().regex(/^spotify:(track|album|playlist):[A-Za-z0-9]{22}$/).optional(),
  device_id: z.string().min(1).max(128).optional(),
  volume: z.number().int().min(0).max(100).optional(),
}).superRefine((v, ctx) => {
  if (v.action === "transfer" && !v.device_id) ctx.addIssue({ code: "custom", message: "Seleziona un dispositivo Spotify." });
  if (v.action === "volume" && v.volume === undefined) ctx.addIssue({ code: "custom", message: "Indica il volume da 0 a 100." });
});
export type SpotifyCommand = z.infer<typeof spotifyCommandSchema>;

export function playbackRequest(command: SpotifyCommand) {
  const v = spotifyCommandSchema.parse(command);
  const query = new URLSearchParams();
  if (v.device_id && v.action !== "transfer") query.set("device_id", v.device_id);
  if (v.action === "volume") query.set("volume_percent", String(v.volume));
  const paths = { play: "play", pause: "pause", next: "next", previous: "previous", volume: "volume", transfer: "" };
  const body = v.action === "transfer" ? { device_ids: [v.device_id], play: false }
    : v.action === "play" && v.uri ? v.uri.startsWith("spotify:track:") ? { uris: [v.uri] } : { context_uri: v.uri } : undefined;
  return { path: `/me/player${paths[v.action] ? `/${paths[v.action]}` : ""}${query.size ? `?${query}` : ""}`, method: v.action === "next" || v.action === "previous" ? "POST" : "PUT", body };
}