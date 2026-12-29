import { useCallback, useEffect, useRef, useState } from 'react';
import Preview from './Preview';
import Timeline from './Timeline';
import Stock from './Stock';
import { Inspector, Library, Tab } from './Panels';
import { startAudio } from './audio';
import { loadAssets } from './media';
import { split, total } from './model';
import { Icon, startGlow, toast } from './ui';
import { clock, commit, getState, play, redo, seek, removeSelected, toggle, pause, undo, useStore } from './store';

const glide = { duration: 0.35, ease: 'power3.out' };

const splitHere = () => {
  const before = getState().clips;
  commit(split(before, clock.time));
  toast(getState().clips === before ? 'Move the playhead inside a clip to split' : 'Clip split');
};
const remove = () => {
  if (!getState().selected) return;
  removeSelected();
  toast(getState().selected ? 'The last clip cannot be deleted' : 'Deleted');
};
const stepBack = () => getState().past.length && (undo(), toast('Undone'));
const stepForward = () => getState().future.length && (redo(), toast('Redone'));
export default function App() {
  const { playing, past, future, selected, clips } = useStore();
  const [pps, setRawPps] = useState(44);
  const setPps = useCallback((v: number) => setRawPps(Math.max(16, Math.min(240, v))), []);
  const input = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<Tab>('Media');
  const [stock, setStock] = useState(false);

  /** Zoom so the whole edit fills the timeline. */
  const fit = useCallback(() => {
    const view = document.querySelector('.timeline')!.clientWidth;
    setPps((view - 96) / total(getState().clips));
  }, [setPps]);

  useEffect(() => {
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [fit]);
  useEffect(() => startAudio(), []);
  useEffect(() => startGlow(), []);
  useEffect(() => void loadAssets().catch(() => {}), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        setStock(false);
        setTab('Commands');
        setTimeout(() => input.current?.focus());
        return;
      }
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        if (key === 'escape') target.blur();
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        if (key === 'z') (e.preventDefault(), e.shiftKey ? stepForward() : stepBack());
        if (key === 'y') (e.preventDefault(), stepForward());
        return;
      }
      // Let Space and Enter keep working on a focused button.
      if (key === ' ' && target.tagName === 'BUTTON') return;
      const step = e.shiftKey ? 1 : 1 / 30;
      const { playing } = getState();
      if (document.querySelector('.stock')) return;
      const actions: Record<string, () => void> = {
        ' ': toggle,
        k: pause,
        l: () => play(playing && clock.rate > 0 ? Math.min(4, clock.rate * 2) : 1),
        j: () => play(playing && clock.rate < 0 ? Math.max(-4, clock.rate * 2) : -1),
        arrowleft: () => (pause(), seek(clock.time - step)),
        arrowright: () => (pause(), seek(clock.time + step)),
        home: () => seek(0, glide),
        end: () => seek(total(getState().clips), glide),
        s: splitHere,
        delete: remove,
        backspace: remove,
        '+': () => setRawPps((v) => Math.min(240, v * 1.25)),
        '=': () => setRawPps((v) => Math.min(240, v * 1.25)),
        '-': () => setRawPps((v) => Math.max(16, v / 1.25)),
      };
      if (actions[key]) (e.preventDefault(), actions[key]());
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <main>
      <header>
        <h1><Icon name="film" />Splice</h1>
        <p>A timeline study by Deepak Singh</p>
        <nav aria-label="Pages">
          <button aria-pressed={!stock} onClick={() => setStock(false)}><Icon name="film" />Editor</button>
          <button aria-pressed={stock} onClick={() => (pause(), setStock(true))}><Icon name="folder" />Stock</button>
        </nav>
        <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
          <Icon name="full" />Full screen
        </button>
      </header>

      <Library tab={tab} setTab={setTab} inputRef={input} openStock={() => (pause(), setStock(true))} />
      <Preview />
      <Inspector />

      <div className="transport">
        <button className="primary play" onClick={toggle} data-tip="Space">
          <Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : 'Play'}
        </button>
        <button onClick={splitHere} data-tip="Split at playhead (S)"><Icon name="split" />Split</button>
        <button onClick={remove} disabled={!selected} data-tip="Delete selected (Del)"><Icon name="trash" />Delete</button>
        <button className="square" onClick={stepBack} disabled={!past.length} data-tip="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
        <button className="square" onClick={stepForward} disabled={!future.length} data-tip="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" /></button>
        <span className="length">{total(clips).toFixed(1)}s total</span>
        <label>
          Zoom
          <input type="range" min={16} max={240} value={pps} onChange={(e) => setPps(Number(e.target.value))} />
        </label>
        <button onClick={fit} data-tip="Fit edit to width"><Icon name="fit" />Fit</button>
      </div>

      <Timeline pps={pps} setPps={setPps} />

      {stock && <Stock back={() => setStock(false)} />}
    </main>
  );
}
