import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { spotifyCommandSchema } from "./spotify-schema";

export const getSpotifyStatus = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => (await import("./spotify.server")).spotifyStatus(context));
export const startSpotifyOAuth = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => (await import("./spotify.server")).startSpotify(context));
export const completeSpotifyOAuth = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(input => z.object({ code: z.string().min(1).max(4096), state: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => (await import("./spotify.server")).completeSpotify(context, data));
export const removeSpotify = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => (await import("./spotify.server")).disconnectSpotify(context));
export const controlSpotify = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(input => spotifyCommandSchema.parse(input)).handler(async ({ context, data }) => (await import("./spotify.server")).spotifyControl(context, data));