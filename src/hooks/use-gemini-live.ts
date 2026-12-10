import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createGeminiLiveSession, runGeminiLiveTool } from "@/lib/gemini-live.functions";
import { pcm16FromFloat32 } from "@/lib/voice-audio";
import type { GeminiLiveSetup } from "@/lib/gemini-live";

export type GeminiLiveStatus = "idle" | "connecting" | "connected" | "closed";
export type GeminiLiveTurn = { user: string; assistant: string };
type LiveMessage = {
  setupComplete?: unknown;
  serverContent?: {
    modelTurn?: { parts?: Array<{ inlineData?: { data?: string }; text?: string }> };
    inputTranscription?: { text?: string; finished?: boolean };
    outputTranscription?: { text?: string; finished?: boolean };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> };
  error?: { message?: string };
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function useGeminiLive(options: { onTurn: (turn: GeminiLiveTurn) => void | Promise<void>; outputMuted?: boolean; location?: { lat: number; lon: number } | null }) {
  const createSession = useServerFn(createGeminiLiveSession);
  const executeTool = useServerFn(runGeminiLiveTool);
  const [status, setStatus] = useState<GeminiLiveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [toolActive, setToolActive] = useState(false);
  const [transcripts, setTranscripts] = useState({ user: "", assistant: "" });
  const latest = useRef(options);
  latest.current = options;
  const sequence = useRef(0);
  const socket = useRef<WebSocket | null>(null);
  const microphone = useRef<MediaStream | null>(null);
  const captureContext = useRef<AudioContext | null>(null);
  const playbackContext = useRef<AudioContext | null>(null);
  const captureNode = useRef<AudioWorkletNode | null>(null);
  const captureSource = useRef<MediaStreamAudioSourceNode | null>(null);
  const silentGain = useRef<GainNode | null>(null);
  const playbackSources = useRef(new Set<AudioBufferSourceNode>());
  const nextPlayback = useRef(0);
  const userTranscript = useRef("");
  const assistantTranscript = useRef("");
  const toolCalls = useRef(new Map<string, Promise<unknown>>());
  const stopping = useRef(false);
  const stopRef = useRef<() => void>(() => undefined);

  const clearPlayback = useCallback(() => {
    for (const source of playbackSources.current) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    playbackSources.current.clear();
    nextPlayback.current = 0;
  }, []);

  const release = useCallback(() => {
    window.removeEventListener("pagehide", stopRef.current);
    microphone.current?.getTracks().forEach((track) => track.stop());
    microphone.current = null;
    try { captureSource.current?.disconnect(); } catch { /* already disconnected */ }
    try { captureNode.current?.disconnect(); } catch { /* already disconnected */ }
    try { silentGain.current?.disconnect(); } catch { /* already disconnected */ }
    captureSource.current = null;
    captureNode.current = null;
    silentGain.current = null;
    clearPlayback();
    if (captureContext.current && captureContext.current.state !== "closed") void captureContext.current.close();
    if (playbackContext.current && playbackContext.current.state !== "closed") void playbackContext.current.close();
    captureContext.current = null;
    playbackContext.current = null;
  }, [clearPlayback]);

  const stop = useCallback(() => {
    sequence.current++;
    stopping.current = true;
    const ws = socket.current;
    socket.current = null;
    if (ws && ws.readyState < WebSocket.CLOSING) ws.close(1000, "Conversazione terminata");
    release();
    setMuted(false);
    setToolActive(false);
    setStatus("closed");
  }, [release]);
  stopRef.current = stop;

  useEffect(() => () => stop(), [stop]);

  const playAudio = useCallback((encoded: string) => {
    const context = playbackContext.current;
    if (!context || stopping.current || latest.current.outputMuted) return;
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const samples = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const floats = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) floats[i] = (samples[i] ?? 0) / 32768;
    if (!floats.length) return;
    const buffer = context.createBuffer(1, floats.length, 24000);
    buffer.copyToChannel(floats, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const startAt = Math.max(context.currentTime, nextPlayback.current);
    source.start(startAt);
    nextPlayback.current = startAt + buffer.duration;
    playbackSources.current.add(source);
    source.onended = () => {
      playbackSources.current.delete(source);
      source.disconnect();
    };
  }, []);

  useEffect(() => { if (options.outputMuted) clearPlayback(); }, [options.outputMuted, clearPlayback]);

  const completeTurn = useCallback(() => {
    const turn = { user: userTranscript.current.trim(), assistant: assistantTranscript.current.trim() };
    userTranscript.current = "";
    assistantTranscript.current = "";
    if (turn.user || turn.assistant) void Promise.resolve(latest.current.onTurn(turn)).catch(() => undefined);
  }, []);

  const start = useCallback(async () => {
    if (status === "connecting" || status === "connected") return;
    const id = ++sequence.current;
    stopping.current = false;
    setError(null);
    setStatus("connecting");
    setTranscripts({ user: "", assistant: "" });
    userTranscript.current = "";
    assistantTranscript.current = "";
    toolCalls.current.clear();
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) throw new Error("Questo browser non supporta l’audio necessario per Gemini Live.");
      const playback = new AudioContext({ sampleRate: 24000 });
      const capture = new AudioContext({ sampleRate: 16000 });
      playbackContext.current = playback;
      captureContext.current = capture;
      await Promise.all([playback.resume(), capture.resume(), capture.audioWorklet.addModule("/audio/vega-capture-worklet.js")]);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (id !== sequence.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      microphone.current = stream;
      stream.getAudioTracks().forEach((track) => track.addEventListener("ended", stop));
      const session = await createSession();
      if (id !== sequence.current) return;
      const setup: GeminiLiveSetup = session.setup;
      const endpoint = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(session.token)}`;
      const ws = new WebSocket(endpoint);
      socket.current = ws;
      window.addEventListener("pagehide", stop);

      ws.onopen = () => {
        if (id !== sequence.current) return;
        ws.send(JSON.stringify({ setup }));
      };
      ws.onmessage = (event) => {
        if (id !== sequence.current) return;
        void (async () => {
          const raw = typeof event.data === "string" ? event.data : event.data instanceof Blob ? await event.data.text() : new TextDecoder().decode(event.data);
          const message = JSON.parse(raw) as LiveMessage;
          if (message.error?.message) {
            stop();
            setError(message.error.message);
            return;
          }
          if (message.setupComplete && !captureNode.current) {
            const source = capture.createMediaStreamSource(stream);
            const node = new AudioWorkletNode(capture, "vega-capture");
            const gain = capture.createGain();
            gain.gain.value = 0;
            source.connect(node);
            node.connect(gain);
            gain.connect(capture.destination);
            captureSource.current = source;
            captureNode.current = node;
            silentGain.current = gain;
            node.port.onmessage = ({ data }) => {
              if (id !== sequence.current || stopping.current || ws.readyState !== WebSocket.OPEN) return;
              const pcm = pcm16FromFloat32(new Float32Array(data as ArrayBuffer), capture.sampleRate);
              ws.send(JSON.stringify({ realtimeInput: { audio: { data: bytesToBase64(pcm), mimeType: "audio/pcm;rate=16000" } } }));
            };
            setStatus("connected");
            ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: "Avvia la conversazione: saluta brevemente come V.E.G.A. e chiedi come puoi aiutare." }] }], turnComplete: true } }));
            return;
          }
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            userTranscript.current += content.inputTranscription.text;
            setTranscripts((previous) => ({ ...previous, user: userTranscript.current }));
          }
          if (content?.outputTranscription?.text) {
            assistantTranscript.current += content.outputTranscription.text;
            setTranscripts((previous) => ({ ...previous, assistant: assistantTranscript.current }));
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) playAudio(part.inlineData.data);
          }
          if (content?.interrupted) clearPlayback();
          if (message.toolCall?.functionCalls?.length) {
            setToolActive(true);
            const calls = message.toolCall.functionCalls;
            const responses = await Promise.all(calls.map(async (call) => {
              const name = call.name ?? "";
              let operation: Promise<unknown>;
              const existing = call.id ? toolCalls.current.get(call.id) : undefined;
              if (existing) operation = existing;
              else {
                operation = executeTool({ data: { name, args: call.args ?? {}, location: latest.current.location ?? null } }).then((result) => result.response).catch((e) => ({ error: e instanceof Error ? e.message : "Strumento non disponibile" }));
                if (call.id) toolCalls.current.set(call.id, operation);
              }
              const result = await operation;
              return { ...(call.id ? { id: call.id } : {}), name, response: result && typeof result === "object" ? result : { result } };
            }));
            if (id === sequence.current && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
            if (id === sequence.current) setToolActive(false);
          }
          if (content?.turnComplete) completeTurn();
        })().catch(() => {
          if (id === sequence.current) setError("Messaggio Live non valido o connessione interrotta.");
        });
      };
      ws.onerror = () => {
        if (id === sequence.current) setError("Connessione a Gemini Live non riuscita. Riprova.");
      };
      ws.onclose = (event) => {
        if (id !== sequence.current) return;
        const unexpected = !stopping.current && event.code !== 1000;
        stopping.current = true;
        socket.current = null;
        release();
        setToolActive(false);
        setStatus("closed");
        if (unexpected) setError(event.reason ? `Gemini Live: ${event.reason.slice(0, 240)}` : "La sessione Gemini Live si è chiusa. Avviane una nuova per continuare.");
      };
    } catch (e) {
      if (id !== sequence.current) return;
      stopping.current = true;
      socket.current?.close();
      socket.current = null;
      release();
      setStatus("closed");
      setError(e instanceof Error ? e.message : "Impossibile avviare Gemini Live.");
    }
  }, [status, createSession, executeTool, stop, release, playAudio, clearPlayback, completeTurn]);

  const toggleMuted = useCallback(() => {
    setMuted((previous) => {
      const next = !previous;
      microphone.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
      return next;
    });
  }, []);

  return { status, error, muted, toolActive, transcripts, start, stop, toggleMuted };
}
