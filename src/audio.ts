/** Sound effects are computed in code, so there is nothing to license or download. */
import { getAsset } from './media';
import { SoundItem } from './model';
import { clock, getState, onTick, subscribe } from './store';

type Sfx = { name: string; dur: number; wave: (t: number, p: number) => number };
const noise = () => Math.random() * 2 - 1;
const tone = (f: number, t: number) => Math.sin(2 * Math.PI * f * t);

export const SFX: Record<string, Sfx> = {
  whoosh: { name: 'Whoosh', dur: 0.6, wave: (_t, p) => noise() * Math.sin(Math.PI * p) ** 3 * 0.5 },
  pop: { name: 'Pop', dur: 0.15, wave: (t, p) => tone(600 - 1500 * t, t) * (1 - p) ** 2 },
  click: { name: 'Click', dur: 0.05, wave: (t, p) => tone(2200, t) * (1 - p) ** 4 },
  impact: { name: 'Impact', dur: 0.8, wave: (t, p) => (tone(90 - 30 * t, t) + noise() * (1 - p) ** 8) * (1 - p) ** 3 * 0.7 },
  riser: { name: 'Riser', dur: 1.5, wave: (t, p) => (tone(200 + 300 * t, t) * 0.5 + noise() * 0.2) * p ** 2 * 0.7 },
  ding: { name: 'Ding', dur: 1, wave: (t, p) => (tone(1320, t) + tone(1980, t) * 0.4) * (1 - p) ** 3 * 0.4 },
};

let ctx: AudioContext | null = null;
const context = () => {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

const buffers = new Map<string, AudioBuffer>();
function synth(key: string) {
  let buffer = buffers.get(key);
  if (!buffer) {
    const { dur, wave } = SFX[key];
    const rate = context().sampleRate;
    buffer = context().createBuffer(1, Math.ceil(dur * rate), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = wave(i / rate, i / data.length);
    buffers.set(key, buffer);
  }
  return buffer;
}

async function load(id: string) {
  const asset = getAsset(id);
  if (!asset || buffers.has(id)) return;
  buffers.set(id, await context().decodeAudioData(await asset.blob.arrayBuffer()));
}

function start(buffer: AudioBuffer, offset = 0, length?: number) {
  const source = context().createBufferSource();
  source.buffer = buffer;
  source.connect(context().destination);
  source.start(0, offset, length);
  return source;
}

export const audition = (key: string) => void start(synth(key));

const active = new Map<string, AudioBufferSourceNode>();
let last = 0;

function stop(id: string) {
  active.get(id)?.stop();
  active.delete(id);
}

/** Keeps what you hear matched to the clock: starts, stops and restarts after jumps. */
function sync(time: number) {
  const { playing, sounds } = getState();
  if (Math.abs(time - last) > 0.3 || !playing || clock.rate !== 1) [...active.keys()].forEach(stop);
  last = time;
  if (!playing || clock.rate !== 1) return;
  const live = new Set<string>();
  for (const item of sounds as SoundItem[]) {
    if (time < item.start || time >= item.start + item.dur) continue;
    live.add(item.id);
    if (active.has(item.id)) continue;
    if (item.media && !buffers.has(item.media)) {
      void load(item.media);
      continue;
    }
    const buffer = item.media ? buffers.get(item.media)! : synth(item.sfx!);
    const offset = time - item.start;
    if (offset < buffer.duration) active.set(item.id, start(buffer, offset, item.dur - offset));
  }
  [...active.keys()].filter((id) => !live.has(id)).forEach(stop);
}

export function startAudio() {
  const offTick = onTick(sync);
  const offStore = subscribe(() => sync(clock.time));
  return () => (offTick(), offStore(), [...active.keys()].forEach(stop));
}
