import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Music2, Pause, Play, RefreshCw, SkipBack, SkipForward, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignInGate } from "./SignInGate";
import { completeSpotifyOAuth, controlSpotify, getSpotifyStatus, removeSpotify, startSpotifyOAuth } from "@/lib/spotify.functions";
import { SPOTIFY_PENDING_KEY, type SpotifyCommand } from "@/lib/spotify-schema";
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

  const refresh = useCallback(() => client.invalidateQueries({ queryKey: ["spotify", userId] }), [client, userId]);

  useEffect(() => { if (data?.playback?.volume != null) setVolume(data.playback.volume); }, [data?.playback?.volume]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const code = params.get("spotify_code");
    const state = params.get("spotify_state");
    const providerError = params.get("spotify_error");
    if (!code && !providerError) return;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    const expectedState = window.sessionStorage.getItem(SPOTIFY_PENDING_KEY);
    window.sessionStorage.removeItem(SPOTIFY_PENDING_KEY);
    if (providerError) {
      setNotice("Autorizzazione Spotify annullata. Il collegamento precedente resta invariato.");
      return;
    }
    // Preview and published app have different storage origins. Server-side
    // one-time PKCE state remains authoritative when local storage is absent.
    if (!code || !state || (expectedState !== null && state !== expectedState)) {
      setNotice("Collegamento scaduto o avviato da un’altra scheda. Premi nuovamente Collega Spotify.");
      return;
    }
    setBusy(true);
    setNotice("Salvataggio sicuro del collegamento…");
    void complete({ data: { code, state } }).then(async (saved) => {
      setNotice(`Spotify collegato: ${saved.name}. Rinnovo automatico attivo.`);
      await refresh();
    }).catch((error) => {
      setNotice(error instanceof Error ? error.message : "Collegamento non riuscito.");
    }).finally(() => setBusy(false));
  }, [complete, refresh]);

  async function connect() {
    setBusy(true);
    setNotice(null);
    try {
      const result = await start();
      window.sessionStorage.setItem(SPOTIFY_PENDING_KEY, result.state);
      // Same-tab OAuth works even when Safari, iPadOS or the preview blocks popups.
      (window.top ?? window).location.href = result.authorizationUrl;
    } catch (error) {
      window.sessionStorage.removeItem(SPOTIFY_PENDING_KEY);
      setBusy(false);
      setNotice(error instanceof Error ? error.message : "Errore Spotify.");
    }
  }

  async function command(input: SpotifyCommand) {
    setBusy(true);
    setNotice(null);
    try { await control({ data: input }); await refresh(); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Comando non riuscito."); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm("Rimuovere il collegamento Spotify da V.E.G.A?")) return;
    setBusy(true);
    try { await remove(); setNotice("Spotify scollegato da V.E.G.A."); await refresh(); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Errore Spotify."); }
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
        <p className="text-[10px] text-muted-foreground">Dopo il primo consenso, il collegamento resta salvato e si rinnova automaticamente.</p>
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
          <label className="block text-xs text-muted-foreground">Dispositivo<select aria-label="Dispositivo Spotify" value={player?.device_id ?? ""} disabled={disabled} onChange={(event) => { if (event.target.value) void command({ action: "transfer", device_id: event.target.value }); }} className="mt-1 w-full rounded border border-input bg-background p-2 text-foreground"><option value="">Nessun dispositivo attivo</option>{data.devices.map((device: { id: string; name: string; restricted: boolean }) => <option key={device.id} value={device.id} disabled={!device.id || device.restricted}>{device.name}</option>)}</select></label>
          <label className="flex items-center gap-3 text-xs text-muted-foreground">Volume {volume}%<input aria-label="Volume Spotify" type="range" min="0" max="100" value={volume} disabled={disabled} className="min-w-0 flex-1 accent-primary" onChange={(event) => setVolume(Number(event.target.value))} onPointerUp={() => void command({ action: "volume", volume })} onKeyUp={(event) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) void command({ action: "volume", volume }); }} /></label>
          {!data.premium && <p className="text-xs text-muted-foreground">Riproduzione e controlli richiedono Spotify Premium.</p>}
        </>}
        {data.error && <p role="alert" className="break-words text-xs text-destructive">{data.error}</p>}
      </>}
      {notice && <p role="status" className="break-words text-xs text-primary">{notice}</p>}
    </div>
  </section>;
}
