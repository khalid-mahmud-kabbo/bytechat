'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';

export type PollInput = { question: string; options: string[]; multiple: boolean };

export default function PollModal({ onSend, onClose }: { onSend: (p: PollInput) => void; onClose: () => void }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [multiple, setMultiple] = useState(false);
  const [error, setError] = useState('');

  function send() {
    const opts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim()) return setError('Type the question');
    if (opts.length < 2) return setError('Add at least 2 options');
    if (new Set(opts).size !== opts.length) return setError('Options must be different');
    onSend({ question: question.trim(), options: opts, multiple });
  }

  const input = 'h-11 w-full rounded-xl border border-line bg-app px-3 outline-none focus:border-brand';

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-3xl bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">New poll</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-soft"><X size={20} /></button>
        </div>
        <input autoFocus value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} placeholder="Question" className={input} />
        {options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={o}
              onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
              maxLength={100}
              placeholder={`Option ${i + 1}`}
              className={input}
            />
            {options.length > 2 && (
              <button onClick={() => setOptions(options.filter((_, j) => j !== i))} aria-label="Remove option" className="text-muted hover:text-red-500">
                <X size={18} />
              </button>
            )}
          </div>
        ))}
        {options.length < 12 && (
          <button onClick={() => setOptions([...options, ''])} className="flex items-center gap-1 text-sm font-medium text-brand">
            <Plus size={16} /> Add option
          </button>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} /> Allow multiple answers
        </label>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button onClick={send} className="h-11 rounded-xl bg-brand font-semibold text-white">Send poll</button>
      </div>
    </div>
  );
}
