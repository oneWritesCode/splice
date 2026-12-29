import { useSyncExternalStore } from 'react';
import gsap from 'gsap';
import { Clip, Doc, Proposal, initialClips, total, uid } from './model';

type State = Doc & {
  past: Doc[];
  future: Doc[];
  selected: string | null;
  proposal: Proposal | null;
  playing: boolean;
};

let state: State = {
  clips: initialClips(),
  texts: [{
    id: uid(), start: 0.5, dur: 3, text: 'The last evening', x: 50, y: 80,
    size: 5, color: '#ffffff', anim: 'rise',
  }],
  sounds: [{ id: uid(), start: 6.1, dur: 0.6, sfx: 'whoosh' }],
  past: [],
  future: [],
  selected: null,
  proposal: null,
  playing: false,
};
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const getState = () => state;
export const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const useStore = () => useSyncExternalStore(subscribe, getState);

/**
 * The clock lives outside React. It changes 60 times a second, so subscribers
 * write straight to the DOM and the GPU and nothing re-renders.
 */
export const clock = { time: 0, rate: 1 };
type Tick = (time: number) => void;
const ticks = new Set<Tick>();
export const onTick = (fn: Tick) => {
  ticks.add(fn);
  fn(clock.time);
  return () => void ticks.delete(fn);
};
const emit = () => ticks.forEach((fn) => fn(clock.time));
const clamp = (t: number) => Math.max(0, Math.min(total(state.clips), t));

gsap.ticker.add((_t, delta) => {
  if (!state.playing) return;
  // Cap delta so a background tab does not jump ahead.
  clock.time = clamp(clock.time + (Math.min(delta, 100) / 1000) * clock.rate);
  emit();
  if ((clock.rate > 0 && clock.time >= total(state.clips)) || (clock.rate < 0 && clock.time <= 0)) {
    set({ playing: false });
    emit();
  }
});

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function seek(time: number, ease?: { duration: number; ease: string }) {
  gsap.killTweensOf(clock);
  const target = clamp(time);
  if (!ease || reducedMotion()) {
    clock.time = target;
    emit();
    return;
  }
  gsap.to(clock, { time: target, ...ease, onUpdate: emit });
}

export function play(rate = 1) {
  gsap.killTweensOf(clock);
  if (rate > 0 && clock.time >= total(state.clips) - 0.01) clock.time = 0;
  clock.rate = rate;
  set({ playing: true });
}
export const pause = () => {
  if (!state.playing) return;
  set({ playing: false });
  emit();
};
export const toggle = () => (state.playing ? pause() : play());

export const select = (selected: string | null) => set({ selected });

const snapshot = (): Doc => ({ clips: state.clips, texts: state.texts, sounds: state.sounds });

/** Saves the current cut so the next change can be undone. */
export function checkpoint() {
  set({ past: [...state.past.slice(-99), snapshot()], future: [] });
}

/** Changes the document without adding history (used during a drag). */
export function preview(patch: Partial<Doc> | Clip[]) {
  set({ ...(Array.isArray(patch) ? { clips: patch } : patch), proposal: null });
  seek(clock.time);
}

export function commit(patch: Partial<Doc> | Clip[]) {
  if (patch === state.clips) return;
  checkpoint();
  preview(patch);
}

let lastEdit = { key: '', at: 0 };
/** Like commit, but typing and slider drags collapse into one undo step. */
export function edit(key: string, patch: Partial<Doc>) {
  const now = performance.now();
  if (key !== lastEdit.key || now - lastEdit.at > 800) checkpoint();
  lastEdit = { key, at: now };
  preview(patch);
}

export function removeSelected() {
  const { selected: id, clips, texts, sounds } = state;
  if (!id || (clips.length === 1 && clips[0].id === id)) return;
  commit({
    clips: clips.filter((c) => c.id !== id),
    texts: texts.filter((t) => t.id !== id),
    sounds: sounds.filter((s) => s.id !== id),
  });
  select(null);
}

/** A deleted file leaves the timeline too, and history must not bring it back. */
export function forgetMedia(id: string) {
  const clips = state.clips.filter((c) => c.media !== id);
  set({ past: [], future: [] });
  preview({
    clips: clips.length ? clips : initialClips(),
    sounds: state.sounds.filter((s) => s.media !== id),
  });
}

export function undo() {
  const doc = state.past.at(-1);
  if (!doc) return;
  set({ past: state.past.slice(0, -1), future: [snapshot(), ...state.future] });
  preview(doc);
}

export function redo() {
  const [doc, ...future] = state.future;
  if (!doc) return;
  set({ past: [...state.past, snapshot()], future });
  preview(doc);
}

export const propose = (proposal: Proposal | null) => set({ proposal });
