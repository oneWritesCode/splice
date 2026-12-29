import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import gsap from 'gsap';
import { BEAT, Clip, SoundItem, TextItem, layout, levelAt, look, total, trim } from './model';
import { SFX } from './audio';
import { useAssets } from './media';
import { Icon } from './ui';
import {
  checkpoint, commit, getState, onTick, pause, preview, reducedMotion, seek, select, useStore,
} from './store';

const PAD = 16;
const ROW = 28;

/** Items that overlap in time get their own row. */
function rows(items: (TextItem | SoundItem)[]) {
  const ends: number[] = [];
  const row = new Map<string, number>();
  for (const item of [...items].sort((a, b) => a.start - b.start)) {
    let i = ends.findIndex((end) => end <= item.start);
    if (i === -1) i = ends.length;
    ends[i] = item.start + item.dur;
    row.set(item.id, i);
  }
  return { row, height: Math.max(1, ends.length) * ROW };
}
const SNAP_PX = 9;

function Waveform({ clip, width }: { clip: Clip; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const w = Math.max(1, Math.min(4096, Math.round(width)));
    canvas.width = w;
    canvas.height = 36;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = look(clip).color;
    for (let x = 0; x < w; x += 3) {
      const h = levelAt(clip, clip.in + (x / w) * clip.dur) * 34;
      ctx.fillRect(x, (36 - h) / 2, 2, h);
    }
  }, [clip.scene, clip.media, clip.in, clip.dur, width]);
  return <canvas ref={ref} className="wave" />;
}

export default function Timeline({ pps, setPps }: { pps: number; setPps: (v: number) => void }) {
  const { clips, texts, sounds, selected, proposal } = useStore();
  const assets = useAssets();
  const [view, setView] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const snapLine = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false); // true while the pointer drives layout
  const [drag, setDrag] = useState<{ id: string; x: number } | null>(null);
  const zoomAnchor = useRef<{ time: number; x: number } | null>(null);
  const items = layout(clips);
  const length = total(clips);
  const width = length * pps + PAD * 2;
  const span = Math.max(length, (view - PAD * 2) / pps); // the ruler fills the screen

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setView(e.contentRect.width));
    observer.observe(scroller.current!);
    return () => observer.disconnect();
  }, []);

  const timeFrom = (clientX: number) =>
    (clientX - content.current!.getBoundingClientRect().left - PAD) / pps;

  // Playhead: written straight to the DOM, and it follows the view during playback.
  useEffect(() => {
    return onTick((time) => {
      const x = PAD + time * pps;
      head.current!.style.transform = `translateX(${x}px)`;
      content.current!.setAttribute('aria-valuenow', time.toFixed(1));
      const view = scroller.current!;
      if (getState().playing && (x > view.scrollLeft + view.clientWidth - 60 || x < view.scrollLeft)) {
        view.scrollLeft = x - 80;
      }
    });
  }, [pps]);

  // Zoom around the cursor: keep the time under the pointer in place.
  useLayoutEffect(() => {
    const a = zoomAnchor.current;
    if (a) scroller.current!.scrollLeft = PAD + a.time * pps - a.x;
    zoomAnchor.current = null;
  }, [pps]);

  useEffect(() => {
    const view = scroller.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const x = e.clientX - view.getBoundingClientRect().left;
      zoomAnchor.current = { x, time: (view.scrollLeft + x - PAD) / pps };
      setPps(pps * Math.exp(-e.deltaY * 0.0025));
    };
    view.addEventListener('wheel', wheel, { passive: false });
    return () => view.removeEventListener('wheel', wheel);
  }, [pps, setPps]);

  /** Returns the snapped time and flashes a guide when a magnet takes hold. */
  function snap(time: number, free: boolean) {
    const marks = items.flatMap((i) => [i.start, i.end]);
    marks.push(Math.round(time / BEAT) * BEAT);
    let best: number | null = null;
    for (const m of marks) {
      if (Math.abs(m - time) * pps < (best === null ? SNAP_PX : Math.abs(best - time) * pps)) best = m;
    }
    if (free) best = null;
    const line = snapLine.current!;
    line.style.opacity = best === null ? '0' : '1';
    if (best !== null) line.style.transform = `translateX(${PAD + best * pps}px)`;
    return best ?? time;
  }

  /** Scrub with a little weight while dragging, then glide on release. */
  function scrub(e: React.PointerEvent) {
    if (e.button !== 0) return;
    pause();
    select(null);
    let last = { x: e.clientX, at: performance.now() };
    let velocity = 0;
    let target = timeFrom(e.clientX);
    const squash = gsap.quickTo(knob.current, 'scaleX', { duration: 0.18, ease: 'power2.out' });
    seek(snap(target, e.altKey), { duration: 0.22, ease: 'power3.out' });

    const move = (ev: PointerEvent) => {
      const now = performance.now();
      velocity = (ev.clientX - last.x) / Math.max(1, now - last.at); // px per ms
      last = { x: ev.clientX, at: now };
      target = timeFrom(ev.clientX);
      seek(snap(target, ev.altKey), { duration: 0.1, ease: 'power2.out' });
      if (!reducedMotion()) squash(1 + Math.min(1.4, Math.abs(velocity) * 0.6));
    };
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      const flicked = performance.now() - last.at < 60 && Math.abs(velocity) > 0.5;
      if (flicked && !reducedMotion()) {
        seek(snap(target + (velocity * 220) / pps, ev.altKey), { duration: 0.8, ease: 'expo.out' });
      }
      gsap.to(knob.current, { scaleX: 1, duration: 0.6, ease: 'elastic.out(1, 0.35)' });
      gsap.to(snapLine.current, { opacity: 0, duration: 0.4 });
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  /** Shared pointer drag for trimming and reordering. One undo step per drag. */
  function track(e: React.PointerEvent, onMove: (dx: number, ev: PointerEvent) => void, onEnd?: () => void) {
    e.stopPropagation();
    pause();
    const x0 = e.clientX;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (!moved) {
        if (Math.abs(dx) < 4) return;
        moved = true;
        checkpoint();
        setLive(true);
      }
      onMove(dx, ev);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      setLive(false);
      onEnd?.();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  function startTrim(e: React.PointerEvent, clip: Clip, edge: 'left' | 'right') {
    if (e.button !== 0) return;
    select(clip.id);
    const before = getState().clips;
    track(e, (dx) => preview(before.map((c) => (c.id === clip.id ? trim(c, edge, dx / pps) : c))));
  }

  function startMove(e: React.PointerEvent, clip: Clip, start: number) {
    if (e.button !== 0) return;
    select(clip.id);
    track(
      e,
      (dx) => {
        const x = PAD + start * pps + dx;
        const centre = (x - PAD + (clip.dur * pps) / 2) / pps;
        const others = getState().clips.filter((c) => c.id !== clip.id);
        let index = layout(others).findIndex((i) => centre < i.start + i.clip.dur / 2);
        if (index === -1) index = others.length;
        const next = [...others.slice(0, index), clip, ...others.slice(index)];
        if (next.some((c, i) => c.id !== getState().clips[i].id)) preview(next);
        setDrag({ id: clip.id, x });
      },
      () => setDrag(null),
    );
  }

  /** Drag a title or sound along its track, or drag its end to change the length. */
  function startItem(e: React.PointerEvent, item: TextItem | SoundItem, key: 'texts' | 'sounds', resize = false) {
    if (e.button !== 0) return;
    select(item.id);
    track(e, (dx) => {
      const change = resize
        ? { dur: Math.max(0.3, item.dur + dx / pps) }
        : { start: Math.max(0, Math.min(length - 0.1, item.start + dx / pps)) };
      preview({ [key]: getState()[key].map((i) => (i.id === item.id ? { ...i, ...change } : i)) });
    });
  }

  const textRows = rows(texts);
  const soundRows = rows(sounds);

  const itemProps = (item: TextItem | SoundItem, row: number) => ({
    className: `item${selected === item.id ? ' selected' : ''}`,
    style: { top: row * ROW, left: PAD + item.start * pps, width: Math.max(14, item.dur * pps) },
  });

  const tickEvery = pps > 90 ? 1 : pps > 40 ? 2 : 5;
  const beats = Array.from({ length: Math.floor(length / BEAT) + 1 }, (_, i) => i * BEAT);

  return (
    <div className="timeline" ref={scroller}>
      <div
        className="content"
        ref={content}
        style={{ width }}
        onPointerDown={scrub}
        role="slider"
        tabIndex={0}
        aria-label="Timeline position in seconds"
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
      >
        <div className="ruler">
          {Array.from({ length: Math.floor(span / tickEvery) + 1 }, (_, i) => (
            <span key={i} style={{ left: PAD + i * tickEvery * pps }}>{i * tickEvery}s</span>
          ))}
        </div>

        <div className="track texts" style={{ height: textRows.height }}>
          {texts.map((t) => (
            <div key={t.id} {...itemProps(t, textRows.row.get(t.id)!)} onPointerDown={(e) => startItem(e, t, 'texts')}>
              {t.text || 'Empty text'}
              <span className="handle right" onPointerDown={(e) => startItem(e, t, 'texts', true)} />
            </div>
          ))}
        </div>

        <div className="lane">
          <AnimatePresence initial={false}>
            {items.map(({ clip, start }) => {
              const w = Math.max(2, clip.dur * pps - 2);
              const dragging = drag?.id === clip.id;
              return (
                <motion.div
                  key={clip.id}
                  className={`clip${selected === clip.id ? ' selected' : ''}${dragging ? ' dragging' : ''}`}
                  style={{ '--hue': look(clip).color } as React.CSSProperties}
                  initial={{ opacity: 0, scaleY: 0.6, x: PAD + start * pps, width: w }}
                  animate={{
                    opacity: 1,
                    scaleY: dragging ? 1.06 : 1,
                    x: dragging ? drag.x : PAD + start * pps,
                    width: w,
                  }}
                  exit={{ opacity: 0, y: 36, rotate: 3, transition: { duration: 0.22 } }}
                  transition={
                    live
                      ? dragging
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 700, damping: 45 }
                      : { type: 'spring', stiffness: 420, damping: 34 }
                  }
                  onPointerDown={(e) => startMove(e, clip, start)}
                >
                  <span className="handle left" onPointerDown={(e) => startTrim(e, clip, 'left')} />
                  <strong>{look(clip).name}</strong>
                  <em>{clip.dur.toFixed(1)}s{clip.fx && clip.fx !== 'none' ? ` · ${clip.fx}` : ''}</em>
                  <Waveform clip={clip} width={w} />
                  <span className="handle right" onPointerDown={(e) => startTrim(e, clip, 'right')} />
                </motion.div>
              );
            })}
          </AnimatePresence>

          {proposal?.cuts.map(([a, b], i) => (
            <motion.div
              key={`${proposal.title}-${i}`}
              className="ghost"
              initial={{ opacity: 0, scaleY: 0 }}
              animate={{ opacity: 1, scaleY: 1 }}
              transition={{ delay: i * 0.05 }}
              style={{ left: PAD + a * pps, width: Math.max(2, (b - a) * pps) }}
            />
          ))}
        </div>

        <div className="track sounds" style={{ height: soundRows.height }}>
          {sounds.map((s) => (
            <div key={s.id} {...itemProps(s, soundRows.row.get(s.id)!)} onPointerDown={(e) => startItem(e, s, 'sounds')}>
              <Icon name="music" /> {s.media ? assets.find((a) => a.id === s.media)?.name : SFX[s.sfx!].name}
            </div>
          ))}
        </div>

        <div className="beats" aria-hidden>
          {beats.map((b, i) => (
            <i key={b} className={i % 4 === 0 ? 'bar' : ''} style={{ left: PAD + b * pps }} />
          ))}
        </div>

        <div className="snap" ref={snapLine} />
        <div className="playhead" ref={head}>
          <div className="knob" ref={knob} />
        </div>
      </div>
    </div>
  );
}
