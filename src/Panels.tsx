import { motion } from 'motion/react';
import { SFX, audition } from './audio';
import CommandBar from './CommandBar';
import { addToTimeline, useAssets } from './media';
import { Anim, EFFECTS, TextItem, clipAt, look, uid } from './model';
import { clock, commit, edit, getState, removeSelected, select, useStore } from './store';
import { Icon, IconName, toast } from './ui';

const TAB_ICONS: IconName[] = ['image', 'spark', 'music', 'type', 'wand'];
const SFX_ICONS: Record<string, IconName> = {
  whoosh: 'wind', pop: 'bubble', click: 'cursor', impact: 'bolt', riser: 'rise', ding: 'bell',
};

export const TABS = ['Media', 'Effects', 'Sounds', 'Text', 'Commands'] as const;
export type Tab = (typeof TABS)[number];

const STYLES: { name: string; size: number; y: number; anim: Anim; color: string }[] = [
  { name: 'Title', size: 8, y: 45, anim: 'pop', color: '#ffffff' },
  { name: 'Subtitle', size: 4, y: 85, anim: 'rise', color: '#ffffff' },
  { name: 'Typewriter', size: 5, y: 60, anim: 'type', color: '#9cc0ff' },
];

/** The selected clip, or the one under the playhead. */
const targetClip = () => {
  const { clips, selected } = getState();
  return clips.find((c) => c.id === selected) ?? clipAt(clips, clock.time)?.clip;
};

function applyEffect(fx: (typeof EFFECTS)[number]) {
  const clip = targetClip();
  if (!clip) return;
  commit({ clips: getState().clips.map((c) => (c.id === clip.id ? { ...c, fx } : c)) });
  select(clip.id);
  toast(`Effect: ${fx}`);
}

function addSound(sfx: string) {
  audition(sfx);
  const id = uid();
  commit({ sounds: [...getState().sounds, { id, start: clock.time, dur: SFX[sfx].dur, sfx }] });
  select(id);
  toast(`${SFX[sfx].name} added`);
}

function addText({ name, size, y, anim, color }: (typeof STYLES)[number]) {
  const id = uid();
  const item: TextItem = { id, start: clock.time, dur: 3, text: name, x: 50, y, size, color, anim };
  commit({ texts: [...getState().texts, item] });
  select(id);
  toast(`${name} added`);
}

export function Library({ tab, setTab, inputRef, openStock }: {
  tab: Tab;
  setTab: (t: Tab) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  openStock: () => void;
}) {
  const assets = useAssets();
  return (
    <aside className="library">
      <nav aria-label="Tools">
        {TABS.map((t, i) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            <Icon name={TAB_ICONS[i]} />
            {t}
            {t === tab && <motion.i layoutId="tab-mark" />}
          </button>
        ))}
      </nav>
      <div className="panel">
        {tab === 'Media' && (
          <>
            <button className="primary" onClick={openStock}><Icon name="folder" />Open Stock</button>
            {!assets.length && <p className="hint">Your imported videos, images and audio appear here.</p>}
            <div className="tiles">
              {assets.map((a) => (
                <button key={a.id} className="tile" onClick={() => addToTimeline(a)} title={`Add ${a.name}`}>
                  {a.thumb ? <img src={a.thumb} alt="" /> : <b><Icon name="music" /></b>}
                  <span>{a.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'Effects' && (
          <>
            <p className="hint">Applies to the selected clip, or the one under the playhead.</p>
            <div className="tiles">
              {EFFECTS.map((fx) => (
                <button key={fx} className={`tile fx ${fx}`} onClick={() => applyEffect(fx)}>
                  <b /><span>{fx}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'Sounds' && (
          <>
            <p className="hint">Added at the playhead. Import your own audio in Stock.</p>
            <div className="tiles">
              {Object.entries(SFX).map(([key, s]) => (
                <button key={key} className="tile" onClick={() => addSound(key)}>
                  <b><Icon name={SFX_ICONS[key]} /></b><span>{s.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'Text' && (
          <>
            <p className="hint">Added at the playhead. Drag it on the preview to move it.</p>
            {STYLES.map((s) => (
              <button key={s.name} className="wide" onClick={() => addText(s)}><Icon name="plus" />Add {s.name.toLowerCase()}</button>
            ))}
          </>
        )}
        {tab === 'Commands' && <CommandBar inputRef={inputRef} />}
      </div>
    </aside>
  );
}

export function Inspector() {
  const { clips, texts, sounds, selected } = useStore();
  const clip = clips.find((c) => c.id === selected);
  const text = texts.find((t) => t.id === selected);
  const sound = sounds.find((s) => s.id === selected);
  const patch = (change: Partial<TextItem>) =>
    edit(`${selected}:${Object.keys(change)}`, {
      texts: texts.map((t) => (t.id === selected ? { ...t, ...change } : t)),
    });

  return (
    <aside className="inspector" aria-label="Selection settings">
      <h2>{clip ? look(clip).name : text ? 'Text' : sound ? 'Sound' : 'Nothing selected'}</h2>
      {!clip && !text && !sound && <p className="hint">Select a clip, text or sound to edit it.</p>}
      {clip && (
        <>
          <p className="hint">{clip.dur.toFixed(2)}s on the timeline. Drag its edges to trim.</p>
          <label>
            Effect
            <select value={clip.fx ?? 'none'} onChange={(e) => applyEffect(e.target.value as (typeof EFFECTS)[number])}>
              {EFFECTS.map((fx) => <option key={fx}>{fx}</option>)}
            </select>
          </label>
        </>
      )}
      {text && (
        <>
          <label>
            Words
            <textarea rows={3} value={text.text} onChange={(e) => patch({ text: e.target.value })} />
          </label>
          <label>
            Size
            <input type="range" min={2} max={14} step={0.5} value={text.size} onChange={(e) => patch({ size: Number(e.target.value) })} />
          </label>
          <label>
            Colour
            <input type="color" value={text.color} onChange={(e) => patch({ color: e.target.value })} />
          </label>
          <label>
            Animation
            <select value={text.anim} onChange={(e) => patch({ anim: e.target.value as Anim })}>
              {['pop', 'rise', 'type', 'fade'].map((a) => <option key={a}>{a}</option>)}
            </select>
          </label>
          <label>
            Seconds on screen
            <input type="number" min={0.3} step={0.1} value={Number(text.dur.toFixed(1))} onChange={(e) => patch({ dur: Math.max(0.3, Number(e.target.value)) })} />
          </label>
        </>
      )}
      {sound && <p className="hint">Starts at {sound.start.toFixed(2)}s. Drag it on the sound track to move it.</p>}
      {(clip || text || sound) && <button className="danger" onClick={removeSelected}><Icon name="trash" />Delete</button>}
    </aside>
  );
}
