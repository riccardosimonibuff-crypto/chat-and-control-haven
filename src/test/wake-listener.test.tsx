import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWakeListener } from "@/hooks/use-wake-listener";

class Recognition {
  static available = vi.fn(async () => "available");
  static instance: Recognition | undefined;
  start = vi.fn(); abort = vi.fn();
  onresult?: (event: unknown) => void;
  constructor() { Recognition.instance = this; }
}

afterEach(() => { vi.unstubAllGlobals(); Recognition.available.mockResolvedValue("available"); });

describe("Local wakeword microphone", () => {
  it("sends a spoken Vega command, ignores ordinary speech and pauses during playback", async () => {
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition, configurable: true });
    const command = vi.fn();
    const { result, rerender, unmount } = renderHook(({ paused }) => useWakeListener(command, paused), { initialProps: { paused: false } });
    await act(async () => { await result.current.start(); });
    await waitFor(() => expect(result.current.state).toBe("listening"));
    const emit = (text: string) => Recognition.instance?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
    act(() => { emit("controlla l’agenda"); emit("Vega controlla l’agenda"); });
    expect(command).toHaveBeenCalledExactlyOnceWith("controlla l’agenda");
    rerender({ paused: true });
    act(() => emit("Vega seconda richiesta"));
    expect(command).toHaveBeenCalledTimes(1);
    expect(Recognition.instance?.abort).toHaveBeenCalled();
    unmount();
    delete (window as unknown as Record<string, unknown>)["SpeechRecognition"];
  });
  it("never starts recognition when Italian on-device availability is denied", async () => {
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition, configurable: true });
    Recognition.available.mockResolvedValue("unavailable");
    Recognition.instance = undefined;
    const { result, unmount } = renderHook(() => useWakeListener(vi.fn(), false));
    await act(async () => { await result.current.start(); });
    expect(result.current.state).toBe("unsupported");
    expect(Recognition.instance).toBeUndefined();
    unmount();
    delete (window as unknown as Record<string, unknown>)["SpeechRecognition"];
  });
});
