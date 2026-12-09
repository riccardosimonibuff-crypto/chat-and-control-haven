import { createFileRoute } from "@tanstack/react-router";
import { spotifyReturnPath } from "@/lib/spotify-schema";

export const Route = createFileRoute("/api/public/spotify/return")({
  server: { handlers: { GET: ({ request }) => {
    // Relay only. The authenticated app verifies the one-time state before token exchange.
    const url = new URL(request.url);
    const path = spotifyReturnPath({
      code: url.searchParams.get("code"),
      state: url.searchParams.get("state"),
      error: url.searchParams.get("error"),
    });
    // Keep the authorization code in the fragment, out of request URLs and referrer headers.
    return new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  } } },
});
