import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { CheckCircle2, Network } from "lucide-react";
import { TelegramConnection } from "@/components/TelegramConnection";
import { SpotifyPlayer } from "@/components/SpotifyPlayer";
import { SignInGate } from "@/components/SignInGate";
import { GEMINI_MODELS, getGeminiStatus, testGemini } from "@/lib/gemini.functions";
import { loadGemini, saveGemini, type GeminiModel } from "@/lib/gemini-settings";

export const Route = createFileRoute("/rete")({
  head: () => ({ meta: [
    { title: "Rete & Connessione · V.E.G.A" },
    { name: "description", content: "Gestisci i collegamenti persistenti di Gemini, Telegram e Spotify in V.E.G.A." },
    { property: "og:title", content: "Rete & Connessione · V.E.G.A" },
    { property: "og:description", content: "Gestisci i collegamenti persistenti di Gemini, Telegram e Spotify in V.E.G.A." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <SignInGate><RetePage /></SignInGate>,
});

function RetePage() {
  const [model, setModel] = useState<GeminiModel>("gemini-3.5-flash");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const test = useServerFn(testGemini);
  const connection = useServerFn(getGeminiStatus);

  useEffect(() => {
    setModel(loadGemini().model);
    void connection().then((result) => setConfigured(result.configured)).catch(() => setConfigured(false));
  }, [connection]);
  useEffect(() => { saveGemini({ model }); }, [model]);

  async function runTest() {
    setTesting(true);
    setStatus(null);
    try { setStatus(await test({ data: { model } })); }
    catch (error) { setStatus({ ok: false, message: error instanceof Error ? error.message : "Errore" }); }
    finally { setTesting(false); }
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <div className="mb-8 flex items-center gap-3">
        <Network className="h-6 w-6 text-primary" />
        <div>
          <h1 className="font-display text-sm tracking-[0.3em] text-primary">RETE & CONNESSIONE</h1>
          <p className="font-mono text-[10px] uppercase text-muted-foreground">MOD-02 · Collegamenti persistenti</p>
        </div>
      </div>
      <div className="panel space-y-6 rounded-lg p-6">
        <div className="flex items-start gap-3 rounded border border-primary/25 p-3">
          <CheckCircle2 className={`mt-0.5 h-5 w-5 shrink-0 ${configured ? "text-primary" : "text-muted-foreground"}`} />
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-primary">Gemini · salvataggio automatico</p>
            <p className="mt-1 text-xs text-muted-foreground">La chiave è custodita solo sul server: non devi inserirla né ripetere il collegamento sui tuoi dispositivi.</p>
            {configured === false && <p className="mt-2 font-mono text-xs text-destructive">Chiave server non disponibile.</p>}
          </div>
        </div>
        <label className="block">
          <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Modello</span>
          <select value={model} onChange={(event) => setModel(event.target.value as GeminiModel)} className="mt-2 w-full rounded border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-primary">
            {GEMINI_MODELS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <button onClick={runTest} disabled={testing || configured === false} className="rounded-md bg-primary px-4 py-2 font-mono text-xs uppercase tracking-widest text-primary-foreground disabled:opacity-50">
          {testing ? "Test in corso…" : "Test Connessione"}
        </button>
        {status && <p className={`font-mono text-xs ${status.ok ? "text-primary" : "text-destructive"}`}>{status.ok ? "✓" : "⚠"} {status.message}</p>}
      </div>
      <TelegramConnection />
      <SpotifyPlayer />
    </div>
  );
}
