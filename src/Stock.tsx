import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Asset, addFiles, addToTimeline, removeAsset, useAssets } from './media';
import { Icon, IconName } from './ui';

const KINDS = ['all', 'video', 'image', 'audio'] as const;
const KIND_ICONS: IconName[] = ['grid', 'video', 'image', 'music'];

export default function Stock({ back }: { back: () => void }) {
  const assets = useAssets();
  const [kind, setKind] = useState<(typeof KINDS)[number]>('all');
  const [note, setNote] = useState('');
  const [over, setOver] = useState(false);
  const shown = assets.filter((a) => kind === 'all' || a.kind === kind);

  async function take(files: FileList | null) {
    if (!files?.length) return;
    setNote(`Importing ${files.length} file(s)…`);
    const failed = await addFiles(files);
    setNote(failed.length ? `Could not import: ${failed.join(', ')}` : '');
  }

  function remove(asset: Asset) {
    if (window.confirm(`Delete "${asset.name}" from Stock? It also leaves the timeline, and undo history is cleared.`)) {
      removeAsset(asset.id).catch(() => setNote('Could not delete the file.'));
    }
  }

  return (
    <section
      className={`stock${over ? ' over' : ''}`}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => (e.preventDefault(), setOver(false), void take(e.dataTransfer.files))}
    >
      <div className="stock-bar">
        <h2>Stock</h2>
        <label className="upload">
          <Icon name="upload" />Import files
          <input type="file" multiple accept="video/*,image/*,audio/*" onChange={(e) => (void take(e.target.files), (e.target.value = ''))} />
        </label>
        {KINDS.map((k, i) => (
          <button key={k} aria-pressed={k === kind} onClick={() => setKind(k)}><Icon name={KIND_ICONS[i]} />{k}</button>
        ))}
      </div>
      <p className="hint" role="status">{note || 'Drop files anywhere here. They are saved in this browser only.'}</p>
      {!shown.length && <p className="empty">Nothing here yet. Import a clip, photo or track to start your library.</p>}
      <div className="cards">
        <AnimatePresence>
          {shown.map((a) => (
            <motion.article key={a.id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }}>
              {a.kind === 'audio' ? <audio controls src={a.url} /> : <img src={a.thumb} alt="" />}
              <h3 title={a.name}>{a.name}</h3>
              <p className="hint">{a.kind}{a.kind === 'image' ? '' : ` · ${a.duration.toFixed(1)}s`}</p>
              <div>
                <button className="primary" onClick={() => (addToTimeline(a), back())}><Icon name="plus" />Add to edit</button>
                <button className="danger" onClick={() => remove(a)}><Icon name="trash" />Delete</button>
              </div>
            </motion.article>
          ))}
        </AnimatePresence>
      </div>
    </section>
  );
}
