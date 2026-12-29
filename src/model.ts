/** Editing model. Pure functions only, so every edit is easy to test and undo. */

export type Effect = 'none' | 'mono' | 'warm' | 'dither' | 'glitch' | 'zoom' | 'fade';
export const EFFECTS: Effect[] = ['none', 'mono', 'warm', 'dither', 'glitch', 'zoom', 'fade'];
export type Clip = { id: string; scene: number; media?: string; in: number; dur: number; fx?: Effect };
export type Anim = 'pop' | 'rise' | 'type' | 'fade';
export type TextItem = {
  id: string; start: number; dur: number; text: string;
  x: number; y: number; size: number; color: string; anim: Anim;
};
export type SoundItem = { id: string; start: number; dur: number; sfx?: string; media?: string };
export type Doc = { clips: Clip[]; texts: TextItem[]; sounds: SoundItem[] };
export type MediaInfo = {
  id: string; name: string; kind: 'video' | 'image' | 'audio'; duration: number; peaks: number[];
};
export const PEAK_RATE = 20; // waveform samples per second
/** Metadata of imported files, filled by media.ts. */
export const registry = new Map<string, MediaInfo>();
export type Range = [number, number];

export const SOURCE_LENGTH = 12; // seconds of footage behind each scene
export const BEAT = 0.5; // 120 bpm
export const MIN_DUR = 0.25;

export const SCENES = [
  { name: 'Golden hour', color: '#d98c63' },
  { name: 'Tide', color: '#52a8a0' },
  { name: 'Night grid', color: '#8a86d8' },
  { name: 'Signal', color: '#c7a65a' },
];

export function look(clip: Clip) {
  if (!clip.media) return SCENES[clip.scene];
  return { name: registry.get(clip.media)?.name ?? 'Missing file', color: '#5f93d9' };
}

export function sourceLength(clip: Clip) {
  const info = clip.media ? registry.get(clip.media) : undefined;
  if (!info) return SOURCE_LENGTH;
  return info.kind === 'image' ? 60 : info.duration;
}

export function levelAt(clip: Clip, t: number) {
  if (!clip.media) return level(clip.scene, t);
  const peaks = registry.get(clip.media)?.peaks;
  return peaks?.length ? (peaks[Math.floor(t * PEAK_RATE)] ?? 0) : 1;
}

let serial = 0;
export const uid = () => `c${++serial}`;

export const initialClips = (): Clip[] => [
  { id: uid(), scene: 0, in: 0, dur: 6.3 },
  { id: uid(), scene: 1, in: 1, dur: 5.6 },
  { id: uid(), scene: 2, in: 0.5, dur: 6.8 },
  { id: uid(), scene: 3, in: 2, dur: 4.7 },
];

/** Sample audio level (0..1). Deterministic, with real pauses to detect. */
export function level(scene: number, t: number): number {
  const pause = (t + scene * 1.3) % 3.7;
  if (pause > 2.9) return 0.03;
  const a = Math.sin(t * 11 + scene * 5) * Math.sin(t * 3.1 + scene);
  const b = Math.sin(t * 27.7 + scene * 2);
  return Math.min(1, 0.22 + Math.abs(a) * 0.62 + Math.abs(b) * 0.2);
}

export const total = (clips: Clip[]) => clips.reduce((s, c) => s + c.dur, 0);

export function layout(clips: Clip[]) {
  let start = 0;
  return clips.map((clip) => {
    const item = { clip, start, end: start + clip.dur };
    start = item.end;
    return item;
  });
}

export function clipAt(clips: Clip[], time: number) {
  const items = layout(clips);
  const index = items.findIndex((i) => time < i.end);
  const at = index === -1 ? items.length - 1 : index;
  return at < 0 ? null : { ...items[at], index: at };
}

export function split(clips: Clip[], time: number): Clip[] {
  const hit = clipAt(clips, time);
  if (!hit) return clips;
  const offset = time - hit.start;
  if (offset < MIN_DUR || hit.clip.dur - offset < MIN_DUR) return clips;
  const left = { ...hit.clip, dur: offset };
  const right = { ...hit.clip, id: uid(), in: hit.clip.in + offset, dur: hit.clip.dur - offset };
  return clips.flatMap((c) => (c.id === hit.clip.id ? [left, right] : [c]));
}

export function trim(clip: Clip, edge: 'left' | 'right', delta: number): Clip {
  if (edge === 'right') {
    const dur = Math.max(MIN_DUR, Math.min(sourceLength(clip) - clip.in, clip.dur + delta));
    return { ...clip, dur };
  }
  const d = Math.max(-clip.in, Math.min(clip.dur - MIN_DUR, delta));
  return { ...clip, in: clip.in + d, dur: clip.dur - d };
}

export type Proposal = { title: string; summary: string; next: Clip[]; cuts: Range[] };

/** Removes quiet stretches of at least 0.35s, keeping a short breath on each side. */
function removeSilences(clips: Clip[]): Proposal {
  const step = 0.05;
  const next: Clip[] = [];
  const cuts: Range[] = [];
  for (const { clip, start } of layout(clips)) {
    const quiet: Range[] = [];
    let from: number | null = null;
    const steps = Math.ceil(clip.dur / step);
    for (let i = 0; i <= steps; i++) {
      const t = Math.min(clip.dur, i * step);
      const isQuiet = i < steps && levelAt(clip, clip.in + t) < 0.08;
      if (isQuiet && from === null) from = t;
      if (!isQuiet && from !== null) {
        if (t - from >= 0.35) quiet.push([from + 0.08, t - 0.08]);
        from = null;
      }
    }
    let cursor = 0;
    let first = true;
    const keep = (a: number, b: number) => {
      if (b - a < MIN_DUR) {
        if (b > a) cuts.push([start + a, start + b]);
        return;
      }
      next.push({ ...clip, id: first ? clip.id : uid(), in: clip.in + a, dur: b - a });
      first = false;
    };
    for (const [a, b] of quiet) {
      keep(cursor, a);
      cuts.push([start + a, start + b]);
      cursor = b;
    }
    keep(cursor, clip.dur);
  }
  const saved = total(clips) - total(next);
  return {
    title: 'Remove silences',
    summary: `${cuts.length} pauses, ${saved.toFixed(1)}s shorter`,
    next,
    cuts,
  };
}

/** Shortens every clip so that each cut lands on a beat. */
function cutToBeat(clips: Clip[]): Proposal {
  const cuts: Range[] = [];
  let at = 0;
  const next = clips.map((clip, i) => {
    const oldStart = layout(clips)[i].start;
    let dur = Math.floor((at + clip.dur) / BEAT + 1e-6) * BEAT - at;
    if (dur < MIN_DUR) dur = clip.dur;
    if (clip.dur - dur > 0.001) cuts.push([oldStart + dur, oldStart + clip.dur]);
    at += dur;
    return { ...clip, dur };
  });
  return {
    title: 'Cut to the beat',
    summary: `${cuts.length} cuts moved onto 120 bpm`,
    next,
    cuts,
  };
}

/** Trims all clips by the same ratio to reach a target length. */
function fitTo(clips: Clip[], seconds: number): Proposal | string {
  const length = total(clips);
  if (seconds >= length) return `The edit is already ${length.toFixed(1)}s.`;
  if (seconds < clips.length * MIN_DUR) return `${clips.length} clips cannot fit in ${seconds}s.`;
  const cuts: Range[] = [];
  const ratio = seconds / length;
  const next = layout(clips).map(({ clip, start, end }) => {
    const dur = Math.max(MIN_DUR, clip.dur * ratio);
    cuts.push([start + dur, end]);
    return { ...clip, dur };
  });
  return {
    title: `Fit to ${seconds}s`,
    summary: `Every clip trimmed to ${Math.round(ratio * 100)}%`,
    next,
    cuts,
  };
}

/** A small rule-based parser. No model call: it is honest and instant. */
export function plan(command: string, clips: Clip[]): Proposal | string {
  const text = command.toLowerCase();
  let result: Proposal | string;
  const seconds = text.match(/(\d+(?:\.\d+)?)\s*(s|sec|second)/);
  if (/silence|pause|quiet/.test(text)) result = removeSilences(clips);
  else if (/beat|music|rhythm/.test(text)) result = cutToBeat(clips);
  else if (seconds) result = fitTo(clips, Number(seconds[1]));
  else return 'Try "remove silences", "cut to the beat" or "make it 15 seconds".';
  if (typeof result !== 'string' && result.cuts.length === 0) return 'Nothing to change there.';
  return result;
}
