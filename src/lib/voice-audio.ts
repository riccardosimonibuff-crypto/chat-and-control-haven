export const VOICE_PLAYBACK_RATE = 1.2;

// Short first segment reduces the wait before the first spoken sentence.
export function splitSpeech(text: string, limit = 240): string[] {
  const words = text.replace(/[*#_`]/g, "").trim().split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let chunk = "";
  for (const word of words) {
    if (chunk && chunk.length + word.length + 1 > limit) { chunks.push(chunk); chunk = ""; }
    chunk = chunk ? `${chunk} ${word}` : word;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

export function pcm16FromFloat32(input: Float32Array, sampleRate = 16000): Uint8Array {
  const ratio = sampleRate / 16000;
  const output = new DataView(new ArrayBuffer(Math.floor(input.length / ratio) * 2));
  for (let i = 0; i < output.byteLength / 2; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j] ?? 0;
    const sample = Math.max(-1, Math.min(1, sum / (end - start)));
    output.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Uint8Array(output.buffer);
}
