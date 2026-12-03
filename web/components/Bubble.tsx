'use client';
import { useState } from 'react';
import { mediaUrl } from '@/lib/api';
import { fileSize, timeOf } from '@/lib/format';
import { react, retry, vote, deleteForEveryone } from '@/lib/store';
import { preview, type Chat, type Message } from '@/lib/types';

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function Ticks({ m }: { m: Message }) {
  if (m.pending) return <span className="tick">🕓</span>;
  if (m.failed) return <span className="tick err">!</span>;
  if (m.status === 'read') return <span className="tick read">✓✓</span>;
  if (m.status === 'delivered') return <span className="tick">✓✓</span>;
  return <span className="tick">✓</span>;
}

const urlRe = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
function Linkified({ text }: { text: string }) {
  const parts = text.split(urlRe);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p.startsWith('www.') ? `https://${p}` : p} target="_blank" rel="noreferrer noopener">{p}</a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function Poll({ m, meId }: { m: Message; meId: string }) {
  const poll = m.poll;
  if (!poll) return <>{m.text}</>;
  const mine = new Set(poll.options.filter((o) => o.votes.includes(meId)).map((o) => o.id));
  const total = new Set(poll.options.flatMap((o) => o.votes)).size;
  const locked = !!m.pending || m.id === m.clientId;
  const click = (id: string) => {
    const next = new Set(mine);
    if (poll.multiple) next.has(id) ? next.delete(id) : next.add(id);
    else next.has(id) ? next.clear() : (next.clear(), next.add(id));
    void vote(m.id, [...next]);
  };
  return (
    <div className="poll">
      <b>📊 {poll.question}</b>
      <div className="muted small">{poll.multiple ? 'Select one or more' : 'Select one'}</div>
      {poll.options.map((o) => (
        <button key={o.id} disabled={locked} className="poll-opt" onClick={() => click(o.id)}>
          <span>{mine.has(o.id) ? (poll.multiple ? '☑' : '◉') : poll.multiple ? '☐' : '○'} {o.text}</span>
          <span className="muted">{o.votes.length}</span>
          <i style={{ width: `${total ? (o.votes.length / total) * 100 : 0}%` }} />
        </button>
      ))}
      <div className="muted small">{total} {total === 1 ? 'vote' : 'votes'}</div>
    </div>
  );
}

function Body({ m, meId }: { m: Message; meId: string }) {
  if (m.deletedAt) return <i className="muted">🚫 This message was deleted</i>;
  const url = mediaUrl(m.media?.url);
  switch (m.type) {
    case 'IMAGE':
      return <a href={url} target="_blank" rel="noreferrer"><img className="media" src={mediaUrl(m.media?.thumbnailUrl) || url} alt="" /></a>;
    case 'VIDEO':
      return <video className="media" src={url} controls preload="metadata" />;
    case 'VOICE':
    case 'AUDIO':
      return <audio src={url} controls preload="none" />;
    case 'DOCUMENT':
      return (
        <a className="file" href={url} target="_blank" rel="noreferrer" download={m.media?.fileName ?? undefined}>
          📄 <span>{m.media?.fileName ?? 'Document'}<small>{m.media ? fileSize(m.media.size) : ''}</small></span>
        </a>
      );
    case 'GIF': {
      try {
        const g = JSON.parse(m.text ?? '') as { url: string; w?: number; h?: number };
        return <img className="media gif" src={g.url} width={g.w} height={g.h} alt="GIF" />;
      } catch { return <>GIF</>; }
    }
    case 'LOCATION': {
      try {
        const g = JSON.parse(m.text ?? '') as { lat: number; lng: number };
        return (
          <a className="file" href={`https://www.google.com/maps/search/?api=1&query=${g.lat},${g.lng}`} target="_blank" rel="noreferrer">
            📍 <span>Location<small>{g.lat.toFixed(5)}, {g.lng.toFixed(5)}</small></span>
          </a>
        );
      } catch { return <>Location</>; }
    }
    case 'CONTACT': {
      try {
        const c = JSON.parse(m.text ?? '') as { name: string; phone: string };
        return <div className="file">👤 <span>{c.name}<small>{c.phone}</small></span></div>;
      } catch { return <>Contact</>; }
    }
    case 'POLL':
      return <Poll m={m} meId={meId} />;
    default:
      return <Linkified text={m.text ?? ''} />;
  }
}

export function Bubble({ m, chat, meId, onReply }: { m: Message; chat: Chat; meId: string; onReply: (m: Message) => void }) {
  const mine = m.senderId === meId;
  const [menu, setMenu] = useState(false);
  const sender = !mine && chat.type !== 'DIRECT' ? chat.members.find((x) => x.id === m.senderId) : null;
  const grouped = Object.entries(
    m.reactions.reduce<Record<string, number>>((acc, r) => ((acc[r.emoji] = (acc[r.emoji] ?? 0) + 1), acc), {}),
  );

  return (
    <div className={`row ${mine ? 'mine' : 'theirs'}`} onMouseLeave={() => setMenu(false)}>
      <div className={`bubble ${mine ? 'out' : 'in'}`}>
        {!m.deletedAt && (
          <button className="chev" aria-label="Message options" onClick={() => setMenu((v) => !v)}>⌄</button>
        )}
        {menu && (
          <div className="menu">
            <div className="quick">{QUICK.map((e) => <button key={e} onClick={() => { react(m.id, e); setMenu(false); }}>{e}</button>)}</div>
            <button onClick={() => { onReply(m); setMenu(false); }}>Reply</button>
            {m.text && m.type === 'TEXT' && <button onClick={() => { void navigator.clipboard.writeText(m.text ?? ''); setMenu(false); }}>Copy</button>}
            {mine && !m.pending && <button className="danger" onClick={() => { deleteForEveryone(m.id); setMenu(false); }}>Delete for everyone</button>}
          </div>
        )}
        {sender && <div className="sender">{sender.name ?? sender.email ?? sender.phone}</div>}
        {m.replyTo && !m.deletedAt && (
          <div className="quote">
            <b>{m.replyTo.senderId === meId ? 'You' : (chat.members.find((x) => x.id === m.replyTo!.senderId)?.name ?? chat.peer?.name ?? '')}</b>
            <span>{preview({ ...m, ...m.replyTo, deletedAt: null, media: null, poll: null } as Message)}</span>
          </div>
        )}
        <div className="content"><Body m={m} meId={meId} /></div>
        <span className="meta">
          {m.editedAt && !m.deletedAt && 'edited '}
          {timeOf(m.createdAt)}
          {mine && !m.deletedAt && <Ticks m={m} />}
        </span>
        {m.failed && <button className="retry" onClick={() => retry(m)}>Tap to retry</button>}
        {grouped.length > 0 && (
          <div className="reactions">{grouped.map(([e, n]) => <span key={e}>{e}{n > 1 ? ` ${n}` : ''}</span>)}</div>
        )}
      </div>
    </div>
  );
}
