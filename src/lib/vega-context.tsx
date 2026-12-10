import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { splitSpeech, VOICE_PLAYBACK_RATE } from "@/lib/voice-audio";
import { synthesizeVoice } from "@/lib/tts.functions";

type Ctx = {
  user: User | null | undefined;
  voiceEnabled: boolean;
  setVoiceEnabled: (v: boolean) => void;
  speak: (text: string) => void;
  speaking: boolean;
  stopSpeaking: () => void;
};
const VegaCtx = createContext<Ctx | null>(null);

export function useVega() {
  const c = useContext(VegaCtx);
  if (!c) throw new Error("VegaProvider mancante");
  return c;
}

export function VegaProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [voiceEnabled, setVoice] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const voiceRef = useRef(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      setUser(session?.user ?? null);
      router.invalidate();
      if (event !== "SIGNED_OUT") qc.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, qc]);

  useEffect(() => {
    if (!user) return;
    supabase.from("profiles").select("voice_enabled").eq("id", user.id).maybeSingle().then(({ data }) => {
      if (data) { setVoice(data.voice_enabled); voiceRef.current = data.voice_enabled; }
    });
  }, [user]);

  const stopSpeaking = useCallback(() => {
    seqRef.current++;
    window.speechSynthesis?.cancel();
    audioRef.current?.pause();
    audioRef.current?.dispatchEvent(new Event("ended"));
    audioRef.current = null;
    setSpeaking(false);
  }, []);

  useEffect(() => () => stopSpeaking(), [stopSpeaking]);

  const setVoiceEnabled = useCallback((v: boolean) => {
    setVoice(v);
    voiceRef.current = v;
    if (!v) stopSpeaking();
    if (user) void supabase.from("profiles").update({ voice_enabled: v }).eq("id", user.id);
  }, [user, stopSpeaking]);

  const speakLocal = useCallback((clean: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) { setSpeaking(false); return; }
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = "it-IT";
    const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("it"));
    u.voice = voices.find((v) => /google|natural|enhanced|premium/i.test(v.name)) ?? voices[0] ?? null;
    u.rate = VOICE_PLAYBACK_RATE;
    u.onstart = () => setSpeaking(true);
    u.onend = u.onerror = () => setSpeaking(false);
    synth.speak(u);
  }, []);

  const speak = useCallback((text: string) => {
    if (!voiceRef.current || typeof window === "undefined") return;
    const chunks = splitSpeech(text.slice(0, 1500));
    if (!chunks.length) return;
    stopSpeaking();
    const seq = seqRef.current;
    setSpeaking(true);
    const generate = (part: string) => synthesizeVoice({ data: { text: part } })
      .then((value) => ({ value }), () => ({ value: null }));
    let completed = 0;
    void (async () => {
      let pending = generate(chunks[0] ?? "");
      for (let i = 0; i < chunks.length; i++) {
        const { value } = await pending;
        if (seq !== seqRef.current || !voiceRef.current) return;
        if (!value) { speakLocal(chunks.slice(i).join(" ")); return; }
        const next = chunks[i + 1];
        if (next) pending = generate(next);
        const el = new Audio(`data:${value.type};base64,${value.audio}`);
        el.playbackRate = VOICE_PLAYBACK_RATE;
        el.preservesPitch = true;
        audioRef.current = el;
        await new Promise<void>((resolve, reject) => {
          el.onended = () => resolve();
          el.onerror = () => reject(new Error("Audio non riproducibile"));
          void el.play().catch(reject);
        });
        completed = i + 1;
      }
      if (seq === seqRef.current) setSpeaking(false);
    })().catch(() => { if (seq === seqRef.current && voiceRef.current) speakLocal(chunks.slice(completed).join(" ")); });
  }, [speakLocal, stopSpeaking]);

  return <VegaCtx.Provider value={{ user, voiceEnabled, setVoiceEnabled, speak, speaking, stopSpeaking }}>{children}</VegaCtx.Provider>;
}
