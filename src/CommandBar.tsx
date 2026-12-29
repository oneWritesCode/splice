import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { plan } from './model';
import { commit, getState, propose, useStore } from './store';
import { Icon, toast } from './ui';

const IDEAS = ['Remove silences', 'Cut to the beat', 'Make it 15 seconds'];

export default function CommandBar({ inputRef }: { inputRef: React.RefObject<HTMLInputElement | null> }) {
  const { proposal } = useStore();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');

  function run(command: string) {
    if (!command.trim()) return;
    const result = plan(command, getState().clips);
    if (typeof result === 'string') {
      propose(null);
      setNote(result);
      return;
    }
    setNote('');
    setText('');
    propose(result);
  }

  return (
    <section className="command" aria-label="Edit by command">
      <form onSubmit={(e) => (e.preventDefault(), run(text))}>
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => (setText(e.target.value), setNote(''))}
          placeholder="Tell the editor what to change  (Ctrl+K)"
          aria-label="Editing command"
        />
        <button type="submit" className="primary"><Icon name="wand" />Preview change</button>
      </form>
      <div className="chips">
        {IDEAS.map((idea) => (
          <button key={idea} onClick={() => run(idea)}><Icon name="spark" />{idea}</button>
        ))}
      </div>
      <p className="note" role="status">{note}</p>
      <AnimatePresence>
        {proposal && (
          <motion.div
            className="proposal"
            onAnimationComplete={() => document.querySelector('.proposal')?.scrollIntoView({ block: 'nearest' })}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          >
            <div>
              <strong>{proposal.title}</strong>
              <span>{proposal.summary}. Striped areas will be cut.</span>
            </div>
            <button className="primary" onClick={() => (commit(proposal.next), toast(`${proposal.title} applied`))}><Icon name="check" />Apply</button>
            <button onClick={() => propose(null)}><Icon name="x" />Discard</button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
