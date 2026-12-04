import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Music2, Pause, Play, RefreshCw, SkipBack, SkipForward, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignInGate } from "./SignInGate";
import { completeSpotifyOAuth, controlSpotify, getSpotifyStatus, removeSpotify, startSpotifyOAuth } from "@/lib/spotify.functions";
import type { SpotifyCommand } from "@/lib/spotify-schema";
import { useVega } from "@/lib/vega-context";

export function SpotifyPlayer({ compact = false }: { compact?: boolean }) {
  const { user } = useVega();
  return <SignInGate>{user && <SpotifyPanel key={user.id} userId={user.id} compact={compact} />}</SignInGate>;
}
function SpotifyPanel({ compact, userId }: { compact: boolean; userId: string }) {
  const status = useServerFn(getSpotifyStatus);
  const start = useServerFn(startSpotifyOAuth);
  const complete = useServerFn(completeSpotifyOAuth);
  const remove = useServerFn(removeSpotify);
  const control = useServerFn(controlSpotify);
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["spotify", userId], queryFn: () => status(), refetchInterval: 15000 });
  const data = query.data;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [volume, setVolume] = useState(50);
  const cleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanupRef.current?.(), []);
  useEffect(() => { if (data?.playback?.volume != null) setVolume(data.playback.volume); }, [data?.playback?.volume]);
  const refresh = () => client.invalidateQueries({ queryKey: ["spotify", userId] });
  async function connect() {
    cleanupRef.current?.();
    const popup = window.open("", "vega-spotify", "width=600,height=760");
    if (!popup) { setNotice("Consenti l’apertura di una nuova finestra per collegare Spotify."); return; }
    setBusy(true); setNotice(null);
    try {
      const result = await start();
      const listener = async (event: MessageEvent) => {
        if (event.source !== popup || event.origin !== new URL(data?.callbackUrl ?? "https://chat-and-control-haven.lovable.app").origin || event.data?.type !== "vega-spotify-oauth" || event.data?.state !== result.state) return;
        cleanupRef.current?.();
        try {
          if (event.data.error || !event.data.code) throw new Error("Autorizzazione Spotify annullata.");
          const saved = await complete({ data: { code: event.data.code, state: result.state } });
          setNotice(`Spotify collegato: ${saved.name}.`);
          await refresh();
        } catch (e) { setNotice(e instanceof Error ? e.message : "Collegamento non riuscito."); }
        finally { setBusy(false); }
      };
      window.addEventListener("message", listener);
      const timeout = window.setTimeout(() => { cleanupRef.current?.(); popup.close(); setBusy(false); setNotice("Invito scaduto: riprova il collegamento."); }, 600000);
      const poll = window.setInterval(() => { if (popup.closed) { cleanupRef.current?.(); setBusy(false); setNotice("Finestra chiusa: riprova se il collegamento non è completo."); } }, 1000);
      cleanupRef.current = () => { window.removeEventListener("message", listener); window.clearTimeout(timeout); window.clearInterval(poll); cleanupRef.current = null; };
      popup.location.href = result.authorizationUrl;
    } catch (e) { popup.close(); setBusy(false); setNotice(e instanceof Error ? e.message : "Errore Spotify."); }
  }
  async function command(input: SpotifyCommand) {
    setBusy(true); setNotice(null);
    try { await control({ data: input }); await refresh(); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Comando non riuscito."); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    if (!window.confirm("Rimuovere il collegamento Spotify da V.E.G.A?")) return;
    setBusy(true);
    try { await remove(); setNotice("Spotify scollegato da V.E.G.A."); await refresh(); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Errore Spotify."); }
    finally { setBusy(false); }
  }
  const player = data?.playback;
  const disabled = busy || !data?.premium || data.reconnectRequired;
  return <section className={compact ? "hud-panel" : "mt-8 border-t border-primary/20 pt-6"} aria-label="Spotify">
    <div className="flex items-center justify-between gap-2 border-b border-primary/20 px-4 py-3 text-primary">
      <h2 className="flex items-center gap-2 font-display text-sm"><Music2 className="h-5 w-5" />SPOTIFY</h2>
      <Button variant="ghost" size="icon" title="Aggiorna Spotify" aria-label="Aggiorna Spotify" onClick={() => void refresh()} disabled={busy}><RefreshCw /></Button>
    </div>
    <div className="space-y-3 p-4">
      {query.isPending && <p className="text-xs text-muted-foreground">Connessione in corso…</p>}
      {query.error && <p role="alert" className="break-words text-xs text-destructive">{query.error.message}</p>}
      {data && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-words text-sm">{data.name ?? "Account non collegato"}</span>
          {data.connected && !data.reconnectRequired ? <Button variant="ghost" size="icon" title="Scollega Spotify" aria-label="Scollega Spotify" disabled={busy} onClick={() => void disconnect()}><Unplug /></Button> : <Button size="sm" disabled={busy} onClick={() => void connect()}><Music2 />{busy ? "Autorizzazione…" : data.reconnectRequired ? "Ricollega Spotify" : "Collega Spotify"}</Button>}
        </div>
        {!compact && <div className="flex items-start gap-2 border-l-2 border-primary/40 pl-3">
          <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">Indirizzo di ritorno · Spotify Developer Dashboard</p><p className="mt-1 break-all font-mono text-xs">{data.callbackUrl}</p></div>
          <Button variant="ghost" size="icon" title="Copia indirizzo di ritorno" aria-label="Copia indirizzo di ritorno" onClick={() => { void navigator.clipboard.writeText(data.callbackUrl).then(() => setNotice("Indirizzo copiato.")).catch(() => setNotice("Copia manualmente l’indirizzo visualizzato.")); }}><Copy /></Button>
        </div>}
        {data.connected && !data.reconnectRequired && <>
          <div className="min-h-12"><p className="break-words font-medium">{player?.track?.name ?? "Nessun brano in riproduzione"}</p><p className="break-words text-xs text-muted-foreground">{player?.track?.artists ?? "Apri Spotify su un dispositivo."}</p></div>
          <div className="flex items-center justify-center gap-3">
            <Button variant="ghost" size="icon" title="Brano precedente" aria-label="Brano precedente" disabled={disabled} onClick={() => void command({ action: "previous" })}><SkipBack /></Button>
            <Button size="icon" title={player?.playing ? "Pausa" : "Riproduci"} aria-label={player?.playing ? "Pausa Spotify" : "Riproduci Spotify"} disabled={disabled} onClick={() => void command({ action: player?.playing ? "pause" : "play" })}>{player?.playing ? <Pause /> : <Play />}</Button>
            <Button variant="ghost" size="icon" title="Brano successivo" aria-label="Brano successivo" disabled={disabled} onClick={() => void command({ action: "next" })}><SkipForward /></Button>
            <Button asChild variant="ghost" size="icon" title="Apri Spotify"><a href={player?.track?.url ?? "https://open.spotify.com"} target="_blank" rel="noopener noreferrer" aria-label="Apri Spotify"><ExternalLink /></a></Button>
          </div>
          <label className="block text-xs text-muted-foreground">Dispositivo<select aria-label="Dispositivo Spotify" value={player?.device_id ?? ""} disabled={disabled} onChange={e => { if (e.target.value) void command({ action: "transfer", device_id: e.target.value }); }} className="mt-1 w-full rounded border border-input bg-background p-2 text-foreground"><option value="">Nessun dispositivo attivo</option>{data.devices.map((d: { id: string; name: string; restricted: boolean }) => <option key={d.id} value={d.id} disabled={!d.id || d.restricted}>{d.name}</option>)}</select></label>
          <label className="flex items-center gap-3 text-xs text-muted-foreground">Volume {volume}%<input aria-label="Volume Spotify" type="range" min="0" max="100" value={volume} disabled={disabled} className="min-w-0 flex-1 accent-primary" onChange={e => setVolume(Number(e.target.value))} onPointerUp={() => void command({ action: "volume", volume })} onKeyUp={e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) void command({ action: "volume", volume }); }} /></label>
          {!data.premium && <p className="text-xs text-muted-foreground">Riproduzione e controlli richiedono Spotify Premium.</p>}
        </>}
        {data.error && <p role="alert" className="break-words text-xs text-destructive">{data.error}</p>}
      </>}
      {notice && <p role="status" className="break-words text-xs text-primary">{notice}</p>}
    </div>
  </section>;
}