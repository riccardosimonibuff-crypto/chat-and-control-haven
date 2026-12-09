import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Link2, RefreshCw, Send, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVega } from "@/lib/vega-context";
import { supabase } from "@/integrations/supabase/client";
import { disconnectTelegram, pairTelegram, telegramStatus } from "@/lib/telegram.functions";

export function TelegramConnection() {
  const { user } = useVega();
  const status = useServerFn(telegramStatus);
  const pair = useServerFn(pairTelegram);
  const disconnect = useServerFn(disconnectTelegram);
  const [connected, setConnected] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsPublish, setNeedsPublish] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function refresh() {
    setError(null);
    try {
      const current = await status();
      setConnected(current.connected);
      if (current.connected) {
        const { data } = await supabase.auth.getSession();
        if (data.session) await pair({ data: { accessToken: data.session.access_token, refreshToken: data.session.refresh_token } });
      }
    }
    catch { setError("Impossibile verificare il collegamento Telegram."); }
  }
  useEffect(() => {
    if (!user) { setConnected(false); setUrl(null); setNeedsPublish(false); return; }
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user?.id]);
  async function connect() {
    setBusy(true); setError(null); setUrl(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Acceda a V.E.G.A. prima di collegare Telegram.");
      const result = await pair({ data: { accessToken: data.session.access_token, refreshToken: data.session.refresh_token } });
      setUrl(result.url); setConnected(result.connected); setNeedsPublish(result.needsPublish);
    } catch (e) { setError(e instanceof Error ? e.message : "Collegamento non riuscito."); }
    finally { setBusy(false); }
  }
  async function unlink() {
    if (!window.confirm("Scollegare Telegram da questo profilo?")) return;
    setBusy(true); setError(null);
    try { await disconnect(); setConnected(false); setUrl(null); setNeedsPublish(false); }
    catch { setError("Impossibile scollegare Telegram."); }
    finally { setBusy(false); }
  }
  return <section className="mt-8 border-t border-border pt-6 font-mono">
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm text-primary"><Send className="size-4" /> TELEGRAM</h2>
      <span className="text-xs text-muted-foreground">{connected ? "COLLEGATO" : "NON COLLEGATO"}</span>
    </div>
    {!user ? <p className="text-xs text-muted-foreground">Acceda dalla Chat Principale per collegare il suo profilo.</p> : <div className="flex flex-wrap gap-2">
      {!connected && <Button disabled={busy} onClick={connect} size="sm"><Link2 />{busy ? "Attendere…" : "Collega Telegram"}</Button>}
      <Button disabled={busy} variant="outline" size="sm" onClick={refresh}><RefreshCw />Verifica</Button>
      {(connected || url) && <Button disabled={busy} variant="ghost" size="sm" onClick={unlink}><Unlink />{connected ? "Scollega" : "Annulla invito"}</Button>}
    </div>}
    {connected && <p className="mt-3 text-xs text-muted-foreground">Abbinamento salvato · accesso rinnovato automaticamente.</p>}
    {needsPublish && <p role="status" className="mt-4 text-xs text-muted-foreground">Pubblichi questa versione di V.E.G.A., poi prema nuovamente Collega Telegram per attivare la ricezione.</p>}
    {url && !connected && !needsPublish && <div className="mt-4 space-y-3">
      <Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink />Apri bot Telegram</a></Button>
      <p className="text-xs text-muted-foreground">Invito valido 10 minuti · conferma con Avvia in Telegram.</p>
    </div>}
    {error && <p role="alert" className="mt-3 break-words text-xs text-destructive">{error}</p>}
  </section>;
}
