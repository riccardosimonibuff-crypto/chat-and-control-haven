import { useEffect, useState } from "react";
import { AudioLines, Mic, MicOff, PhoneOff, Radio } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useGeminiLive, type GeminiLiveTurn } from "@/hooks/use-gemini-live";

export type LiveSavedMessage = { id: string; role: "user" | "assistant"; content: string; created_at: string };

export function GeminiLive({ onMessage }: { onMessage: (message: LiveSavedMessage) => void }) {
  const [saveError, setSaveError] = useState<string | null>(null);
  const live = useGeminiLive({
    onTurn: async (turn: GeminiLiveTurn) => {
      setSaveError(null);
      for (const item of [
        turn.user ? { role: "user" as const, content: turn.user } : null,
        turn.assistant ? { role: "assistant" as const, content: turn.assistant } : null,
      ]) {
        if (!item) continue;
        const { data, error } = await supabase.from("messages").insert({ ...item, source: "voice" }).select().single();
        if (error) {
          setSaveError("Trascrizione non salvata nella cronologia.");
          continue;
        }
        onMessage(data as LiveSavedMessage);
      }
    },
  });
  const active = live.status === "connected" || live.status === "connecting";

  return (
    <div className="mx-4 mb-3 border border-primary/25 bg-background/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Radio className={`h-4 w-4 text-primary ${active ? "animate-pulse" : "opacity-50"}`} />
          <div>
            <p className="font-display text-xs tracking-[0.18em] text-primary">GEMINI 4 LIVE</p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {live.status === "connecting" ? "Apro il canale vocale…" : live.status === "connected" ? live.toolActive ? "V.E.G.A. sta usando uno strumento…" : "Conversazione attiva · puoi interrompere" : "Voce in tempo reale, senza wakeword"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {active && (
            <button type="button" onClick={live.toggleMuted} aria-label={live.muted ? "Riattiva microfono Live" : "Disattiva microfono Live"} className="hud-chip flex h-8 w-8 items-center justify-center text-primary">
              {live.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={active ? live.stop : () => void live.start()}
            disabled={live.status === "connecting"}
            className="hud-chip flex items-center gap-2 px-3 py-2 font-display text-[10px] tracking-wider text-primary disabled:opacity-50"
          >
            {active ? <PhoneOff className="h-4 w-4" /> : <AudioLines className="h-4 w-4" />}
            {live.status === "connecting" ? "CONNESSIONE" : active ? "TERMINA LIVE" : "AVVIA LIVE"}
          </button>
        </div>
      </div>
      {(live.transcripts.user || live.transcripts.assistant) && (
        <div className="mt-3 max-h-28 space-y-2 overflow-y-auto border-t border-primary/15 pt-2 font-mono text-xs">
          {live.transcripts.user && <p><span className="text-primary">TU · </span><span className="text-muted-foreground">{live.transcripts.user}</span></p>}
          {live.transcripts.assistant && <p><span className="text-primary">V.E.G.A. · </span><span className="text-muted-foreground">{live.transcripts.assistant}</span></p>}
        </div>
      )}
      {(live.error || saveError) && <p role="alert" className="mt-2 font-mono text-[11px] text-destructive">⚠ {live.error ?? saveError}</p>}
    </div>
  );
}
