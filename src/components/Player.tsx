import { ChevronLeft, ChevronRight, Film, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

export interface Clip { key: string; url: string; title: string; note?: string; to?: string }

/** A cab tablet playing the given clips in order. Sound stays off until asked for. */
export function Player({ clips }: { clips: Clip[] }) {
  const video = useRef<HTMLVideoElement>(null), [at, setAt] = useState(0), [on, setOn] = useState(true), [sound, setSound] = useState(false), [bad, setBad] = useState<string[]>([]);
  const i = Math.min(at, clips.length - 1), clip = clips[i], broken = bad.includes(clip.key);
  const step = (by: number) => setAt((i + by + clips.length) % clips.length);
  useEffect(() => { if (matchMedia("(prefers-reduced-motion:reduce)").matches) setOn(false); }, []);
  useEffect(() => { const v = video.current; if (!v) return; if (on) v.play().catch(() => {}); else v.pause(); }, [on, clip.key]);
  const ended = () => { if (clips.length > 1) step(1); else if (video.current) { video.current.currentTime = 0; void video.current.play().catch(() => {}); } };
  return <div className="player no-print">
    <div className="device">{!clip.url || broken ? <div className="screen"><Film aria-hidden /><span>This video cannot be played</span></div>
      : <video key={clip.key} ref={video} className="screen" src={clip.url} muted={!sound} playsInline preload="auto" aria-label={clip.title} onEnded={ended} onError={() => setBad((b) => [...b, clip.key])} />}</div>
    <div className="player-bar"><div>{clip.to ? <Link to={clip.to}>{clip.title}</Link> : <b>{clip.title}</b>}{clip.note && <small>{clip.note}</small>}</div>
      <span className="ctl">{clips.length > 1 && <button className="icon-btn" aria-label="Previous video" onClick={() => step(-1)}><ChevronLeft /></button>}
      <button className="icon-btn" aria-label={sound ? "Turn sound off" : "Turn sound on"} onClick={() => setSound(!sound)}>{sound ? <Volume2 /> : <VolumeX />}</button>
      <button className="icon-btn" aria-label={on ? "Pause video" : "Play video"} onClick={() => setOn(!on)}>{on ? <Pause /> : <Play />}</button>
      {clips.length > 1 && <button className="icon-btn" aria-label="Next video" onClick={() => step(1)}><ChevronRight /></button>}</span></div>
  </div>;
}
