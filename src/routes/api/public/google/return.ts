import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/google/return")({
  server: { handlers: { GET: ({ request }) => {
    // Same-tab return avoids popup blockers. The authenticated app verifies one-time state and ownership.
    const url = new URL(request.url);
    const query = new URLSearchParams();
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const error = url.searchParams.get("error");
    if (code) query.set("gcode", code);
    if (state) query.set("gstate", state);
    if (error) query.set("gerror", error.slice(0, 200));
    return new Response(null, { status: 303, headers: { Location: `/produttivita?${query.toString()}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  } } },
});
