import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/spotify/return")({
  server: { handlers: { GET: ({ request }) => {
    // Relay only; the authenticated opener atomically verifies owner and one-time state.
    const url = new URL(request.url);
    const message = JSON.stringify({ type: "vega-spotify-oauth", code: url.searchParams.get("code"), state: url.searchParams.get("state"), error: url.searchParams.get("error") }).replace(/</g, "\\u003c");
    return new Response(`<!doctype html><html lang="it"><head><title>Spotify · V.E.G.A</title><meta name="referrer" content="no-referrer"></head><body><p>Autorizzazione Spotify completata. Torna a V.E.G.A per confermare il collegamento.</p><script>history.replaceState(null,'',location.pathname);var m=${message};if(window.opener){['https://chat-and-control-haven.lovable.app','https://id-preview--31ea4d2c-1f14-5aa4-973d-692173241919.lovable.app','http://localhost:8080'].forEach(function(o){window.opener.postMessage(m,o)});window.close()}</script></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'" } });
  } } },
});