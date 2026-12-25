import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

export function Dictation({ disabled, append, onBusy }: {
  disabled: boolean;
  append: (text: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [phase, setPhase] = useState<"ready" | "starting" | "recording" | "sending">("ready");
  const [message, setMessage] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      recorder.current?.stream.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function start() {
    setMessage("");
    setPhase("starting");
    onBusy(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const mic = new MediaRecorder(stream, { audioBitsPerSecond: 64000 });
      recorder.current = mic;
      const chunks: Blob[] = [];
      mic.ondataavailable = event => chunks.push(event.data);
      const timer = setTimeout(() => { if (mic.state === "recording") mic.stop(); }, 90000);
      mic.onstop = async () => {
        clearTimeout(timer);
        mic.stream.getTracks().forEach(track => track.stop());
        if (!alive.current) return;
        setPhase("sending");
        try {
          const audio = new Blob(chunks, {type:mic.mimeType});
          if (audio.size > 3 * 1024 * 1024) throw new Error("Try a shorter recording.");
          const response = await fetch("/api/voice", {method:"POST", body:audio});
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          append(data.text);
          setMessage("Transcript added. Review it before generating.");
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Transcription failed. Please retry.");
        } finally {
          setPhase("ready");
          onBusy(false);
        }
      };
      mic.start();
      setPhase("recording");
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      setMessage("Microphone unavailable. Allow microphone access or paste the description.");
      setPhase("ready");
      onBusy(false);
    }
  }

  return <div className="dictation">
    <button type="button" className="mini-button" disabled={disabled || phase === "starting" || phase === "sending"}
      onClick={() => phase === "recording" ? recorder.current?.stop() : start()}>
      {phase === "recording" ? <><Square size={15}/>Stop and transcribe</> : <><Mic size={16}/>{phase === "sending" ? "Transcribing…" : phase === "starting" ? "Connecting…" : "Dictate role"}</>}
    </button>
    <span role="status">{message || "Up to 90 seconds. Deepgram transcribes your audio."}</span>
  </div>;
}
