/** The Stock library. Files stay in this browser (IndexedDB) and are never uploaded. */
import { useSyncExternalStore } from 'react';
import { MediaInfo, PEAK_RATE, registry, uid } from './model';
import { commit, clock, forgetMedia, getState, select } from './store';

export type Asset = MediaInfo & { blob: Blob; thumb: string; url: string };

let assets: Asset[] = [];
const listeners = new Set<() => void>();
const publish = (next: Asset[]) => {
  assets = next;
  next.forEach((a) => registry.set(a.id, a));
  listeners.forEach((l) => l());
};
export const getAsset = (id: string) => assets.find((a) => a.id === id);
export const useAssets = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => assets,
  );

const db = new Promise<IDBDatabase>((resolve, reject) => {
  const open = indexedDB.open('splice', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('media', { keyPath: 'id' });
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) {
  const store = (await db).transaction('media', mode).objectStore('media');
  return new Promise<T>((resolve, reject) => {
    const request = op(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadAssets() {
  const saved = await run('readonly', (s) => s.getAll() as IDBRequest<Omit<Asset, 'url'>[]>);
  publish(saved.map((a) => ({ ...a, url: URL.createObjectURL(a.blob) })));
}

const once = (target: EventTarget, name: string) =>
  new Promise<void>((resolve, reject) => {
    target.addEventListener(name, () => resolve(), { once: true });
    target.addEventListener('error', () => reject(new Error('unreadable')), { once: true });
  });

function thumbnail(source: CanvasImageSource, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = Math.round((240 * h) / w) || 135;
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

/** Loudness over time, normalised. Empty when there is no usable audio. */
async function peaksOf(blob: Blob) {
  const ctx = new OfflineAudioContext(1, 1, 44100);
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const data = audio.getChannelData(0);
    const size = Math.floor(audio.sampleRate / PEAK_RATE);
    const peaks: number[] = [];
    let max = 0;
    for (let i = 0; i < data.length; i += size) {
      let p = 0;
      for (let j = i; j < Math.min(i + size, data.length); j++) p = Math.max(p, Math.abs(data[j]));
      peaks.push(p);
      max = Math.max(max, p);
    }
    return { duration: audio.duration, peaks: max > 0.01 ? peaks.map((p) => p / max) : [] };
  } catch {
    return { duration: 0, peaks: [] as number[] };
  }
}

async function read(file: File): Promise<Asset> {
  const kind = (['video', 'image', 'audio'] as const).find((k) => file.type.startsWith(`${k}/`));
  if (!kind) throw new Error('unsupported');
  const url = URL.createObjectURL(file);
  let duration = 4;
  let thumb = '';
  let peaks: number[] = [];
  if (kind === 'image') {
    const img = new Image();
    img.src = url;
    await img.decode();
    thumb = thumbnail(img, img.naturalWidth, img.naturalHeight);
  } else if (kind === 'video') {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.src = url;
    await once(video, 'loadeddata');
    duration = Number.isFinite(video.duration) ? video.duration : 10;
    const seeked = once(video, 'seeked');
    video.currentTime = Math.min(0.5, duration / 2);
    await seeked;
    thumb = thumbnail(video, video.videoWidth, video.videoHeight);
    peaks = (await peaksOf(file)).peaks;
  } else {
    const audio = await peaksOf(file);
    if (!audio.duration) throw new Error('unreadable');
    ({ duration, peaks } = audio);
  }
  const id = `m${Date.now().toString(36)}${uid()}`;
  return { id, name: file.name, kind, duration, peaks, blob: file, thumb, url };
}

/** Imports files and returns the names of those the browser could not read. */
export async function addFiles(files: Iterable<File>) {
  const failed: string[] = [];
  for (const file of Array.from(files)) {
    try {
      const asset = await read(file);
      const { url: _url, ...stored } = asset;
      await run('readwrite', (s) => s.put(stored));
      publish([...assets, asset]);
    } catch {
      failed.push(file.name);
    }
  }
  return failed;
}

export async function removeAsset(id: string) {
  await run('readwrite', (s) => s.delete(id));
  forgetMedia(id);
  registry.delete(id);
  publish(assets.filter((a) => a.id !== id));
}

/** Video and images go to the end of the edit. Audio starts at the playhead. */
export function addToTimeline(asset: Asset) {
  const id = uid();
  const { clips, sounds } = getState();
  if (asset.kind === 'audio') {
    commit({ sounds: [...sounds, { id, start: clock.time, dur: asset.duration, media: asset.id }] });
  } else {
    const dur = asset.kind === 'image' ? 4 : asset.duration;
    commit({ clips: [...clips, { id, scene: 0, media: asset.id, in: 0, dur }] });
  }
  select(id);
}
