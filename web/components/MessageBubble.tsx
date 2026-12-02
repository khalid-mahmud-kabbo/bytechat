'use client';

import { useRef, useState } from 'react';
import { AlertCircle, Check, CheckCheck, Clock, FileText, Forward, Info, MapPin, Pause, Pencil, Pin, PinOff, Play, Reply, SmilePlus, Star, Timer, Trash2, User } from 'lucide-react';
import LinkPreview, { firstUrl } from './LinkPreview';
import { formatDuration, formatSize, formatTime } from '@/lib/format';
import { deleteMessage, pinMessage, reactToMessage, retrySend, votePoll } from '@/lib/chat-actions';
import { useStarred } from '@/lib/starred-store';
import { canPost, displayName, isBroadcast, type Chat, type MediaInfo, type Message } from '@/lib/types';

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function Ticks({ m }: { m: Message }) {
  if (m.failed) return <AlertCircle size={14} className="text-red-500" />;
  if (m.pending) return <Clock size={13} className="text-muted" />;
  if (m.status === 'sent') return <Check size={14} className="text-muted" />;
  return <CheckCheck size={14} className={m.status === 'read' ? 'text-sky-500' : 'text-muted'} />;
}

const linkRe = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Message text: links are clickable and the people tagged with @ are highlighted. */
function RichText({ text, mentions }: { text: string; mentions: string[] }) {
  const names = [...mentions].sort((a, b) => b.length - a.length);
  const parts = names.length ? text.split(new RegExp(`(@(?:${names.map(escapeRe).join('|')}))`)) : [text];
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 1 && names.length) return <b key={i} className="text-brand">{part}</b>;
        return part.split(linkRe).map((p, j) =>
          j % 2 === 1 ? (
            <a key={`${i}-${j}`} href={p.toLowerCase().startsWith('www.') ? `https://${p}` : p} target="_blank" rel="noreferrer noopener" className="text-sky-600 underline dark:text-sky-400">
              {p}
            </a>
          ) : (
            <span key={`${i}-${j}`}>{p}</span>
          ),
        );
      })}
    </>
  );
}

function PollCard({ m, meId }: { m: Message; meId: string }) {
  const poll = m.poll;
  if (!poll) return <span>{m.text}</span>;
  const mine = new Set(poll.options.filter((o) => o.votes.includes(meId)).map((o) => o.id));
  const total = new Set(poll.options.flatMap((o) => o.votes)).size;
  const locked = !!m.pending || m.id === m.clientId; // not on the server yet

  function click(id: string) {
    const next = new Set(mine);
    if (poll!.multiple) {
      if (!next.delete(id)) next.add(id);
    } else if (next.has(id)) next.clear(); // tap again = take my vote back
    else {
      next.clear();
      next.add(id);
    }
    void votePoll(m.id, [...next]);
  }

  return (
    <div className="w-64 max-w-full">
      <div className="font-semibold">📊 {poll.question}</div>
      <div className="mb-1 text-xs text-muted">{poll.multiple ? 'Select one or more' : 'Select one'}</div>
      {poll.options.map((o) => (
        <button key={o.id} disabled={locked} onClick={() => click(o.id)} className="relative mt-1 flex w-full items-center justify-between gap-2 overflow-hidden rounded-lg bg-black/5 px-2.5 py-2 text-left text-sm dark:bg-white/5">
          <span className="absolute inset-y-0 left-0 bg-brand/20" style={{ width: `${total ? (o.votes.length / total) * 100 : 0}%` }} />
          <span className="relative">{mine.has(o.id) ? (poll.multiple ? '☑' : '◉') : poll.multiple ? '☐' : '○'} {o.text}</span>
          <span className="relative text-xs text-muted">{o.votes.length}</span>
        </button>
      ))}
      <div className="mt-1 text-xs text-muted">{total} {total === 1 ? 'vote' : 'votes'}</div>
    </div>
  );
}

function parseJson<T>(text: string | null): T | null {
  try {
    return JSON.parse(text ?? '') as T;
  } catch {
    return null;
  }
}

function VoicePlayer({ media }: { media: MediaInfo }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const bars = media.waveform.length ? media.waveform : Array<number>(40).fill(20);

  function toggle() {
    const el = ref.current;
    if (!el) return;
    if (playing) el.pause();
    else void el.play();
  }

  return (
    <div className="flex w-64 items-center gap-3">
      <button onClick={toggle} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-white" aria-label="Play voice message">
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
      <div className="flex h-8 flex-1 items-center gap-[2px]">
        {bars.map((v, i) => (
          <span
            key={i}
            className={`w-[3px] rounded-full ${i / bars.length < progress ? 'bg-brand' : 'bg-brand/35'}`}
            style={{ height: 4 + v * 0.24 }}
          />
        ))}
      </div>
      <span className="text-xs text-muted">{formatDuration(media.durationMs)}</span>
      <audio
        ref={ref}
        src={media.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onTimeUpdate={(e) => {
          const total = (media.durationMs ?? 0) / 1000 || e.currentTarget.duration;
          if (Number.isFinite(total) && total > 0) setProgress(Math.min(1, e.currentTarget.currentTime / total));
        }}
      />
    </div>
  );
}

type Props = {
  m: Message;
  chat: Chat;
  meId: string;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onForward: (m: Message) => void;
  onInfo: (m: Message) => void;
};

export default function MessageBubble({ m, chat, meId, onReply, onEdit, onForward, onInfo }: Props) {
  const mine = m.senderId === meId;
  const [picker, setPicker] = useState(false);
  const sender = chat.type === 'GROUP' && !mine ? chat.members.find((x) => x.id === m.senderId) : null;
  const canAct = !m.pending && !m.failed && !m.deletedAt;
  const starred = useStarred((st) => st.ids.has(m.id));
  const toggleStar = useStarred((st) => st.toggle);
  const isPinned = chat.pinnedMessage?.id === m.id;
  const mentionNames = chat.members.filter((x) => m.mentionIds?.includes(x.id)).map((x) => displayName(x));
  const link = m.type === 'TEXT' && !m.deletedAt ? firstUrl(m.text) : null;

  const grouped = Object.entries(
    m.reactions.reduce<Record<string, string[]>>((acc, r) => {
      (acc[r.emoji] ??= []).push(r.userId);
      return acc;
    }, {}),
  );

  return (
    <div id={`msg-${m.id}`} className={`group flex transition-colors ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`relative max-w-[78%] ${mine ? 'items-end' : 'items-start'}`}>
        {/* hover toolbar */}
        {canAct && (
          <div
            className={`absolute -top-4 z-10 hidden items-center gap-0.5 rounded-full border border-line bg-panel px-1 py-0.5 shadow group-hover:flex ${
              mine ? 'right-2' : 'left-2'
            }`}
          >
            <button title="Reply" onClick={() => onReply(m)} className="rounded-full p-1.5 hover:bg-soft"><Reply size={14} /></button>
            <button title="Forward" onClick={() => onForward(m)} className="rounded-full p-1.5 hover:bg-soft"><Forward size={14} /></button>
            <button title="React" onClick={() => setPicker((v) => !v)} className="rounded-full p-1.5 hover:bg-soft"><SmilePlus size={14} /></button>
            <button title={starred ? 'Remove star' : 'Star'} onClick={() => void toggleStar(m.id)} className="rounded-full p-1.5 hover:bg-soft">
              <Star size={14} className={starred ? 'fill-amber-400 text-amber-400' : ''} />
            </button>
            {canPost(chat) && (
              <button title={isPinned ? 'Unpin' : 'Pin'} onClick={() => void pinMessage(chat.id, isPinned ? null : m.id)} className="rounded-full p-1.5 hover:bg-soft">
                {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
              </button>
            )}
            {mine && !isBroadcast(chat) && (
              <button title="Message info" onClick={() => onInfo(m)} className="rounded-full p-1.5 hover:bg-soft"><Info size={14} /></button>
            )}
            {mine && m.type === 'TEXT' && (
              <button title="Edit" onClick={() => onEdit(m)} className="rounded-full p-1.5 hover:bg-soft"><Pencil size={14} /></button>
            )}
            {mine && (
              <button
                title="Delete for everyone"
                onClick={() => confirm('Delete this message for everyone?') && deleteMessage(m.id)}
                className="rounded-full p-1.5 text-red-500 hover:bg-soft"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
        {picker && canAct && (
          <div className={`absolute -top-12 z-20 flex gap-1 rounded-full border border-line bg-panel px-2 py-1 shadow-lg ${mine ? 'right-0' : 'left-0'}`}>
            {QUICK.map((e) => (
              <button
                key={e}
                onClick={() => {
                  reactToMessage(m.id, e);
                  setPicker(false);
                }}
                className="text-lg hover:scale-125"
              >
                {e}
              </button>
            ))}
          </div>
        )}

        <div className={`rounded-2xl px-3.5 py-2 shadow-sm ${mine ? 'rounded-br-md bg-bubble-out' : 'rounded-bl-md bg-bubble-in'}`}>
          {sender && <div className="mb-0.5 text-xs font-semibold text-brand">{displayName(sender)}</div>}

          {m.replyTo && !m.deletedAt && (
            <div className="mb-1.5 rounded-lg border-l-4 border-brand bg-black/5 px-2 py-1 text-xs dark:bg-white/5">
              <div className="font-semibold text-brand">
                {m.replyTo.senderId === meId ? 'You' : (chat.members.find((x) => x.id === m.replyTo!.senderId)?.name ?? 'Message')}
              </div>
              <div className="line-clamp-2 text-muted">
                {m.replyTo.text ?? (m.replyTo.type === 'TEXT' ? 'Deleted message' : `[${m.replyTo.type.toLowerCase()}]`)}
              </div>
            </div>
          )}

          {m.deletedAt ? (
            <span className="italic text-muted">🚫 This message was deleted</span>
          ) : (
            <>
              {link && <LinkPreview url={link} />}
              {m.type === 'TEXT' && (
                <span className="whitespace-pre-wrap break-words">
                  <RichText text={m.text ?? ''} mentions={mentionNames} />
                </span>
              )}

              {m.type === 'GIF' &&
                (() => {
                  const g = parseJson<{ url: string; w?: number; h?: number }>(m.text);
                  // eslint-disable-next-line @next/next/no-img-element
                  return g ? <img src={g.url} alt="GIF" className="max-h-60 max-w-full rounded-xl" /> : <span>GIF</span>;
                })()}

              {m.type === 'POLL' && <PollCard m={m} meId={meId} />}

              {m.type === 'LOCATION' &&
                (() => {
                  const g = parseJson<{ lat: number; lng: number }>(m.text);
                  return g ? (
                    <a href={`https://www.google.com/maps/search/?api=1&query=${g.lat},${g.lng}`} target="_blank" rel="noreferrer" className="flex w-56 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-soft text-red-500"><MapPin size={20} /></span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">Location</span>
                        <span className="text-xs text-muted">{g.lat.toFixed(5)}, {g.lng.toFixed(5)}</span>
                      </span>
                    </a>
                  ) : <span>Location</span>;
                })()}

              {m.type === 'CONTACT' &&
                (() => {
                  const c = parseJson<{ name: string; phone: string }>(m.text);
                  return c ? (
                    <a href={`tel:${c.phone}`} className="flex w-56 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft text-brand-dark dark:text-brand"><User size={20} /></span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{c.name}</span>
                        <span className="text-xs text-muted">{c.phone}</span>
                      </span>
                    </a>
                  ) : <span>Contact</span>;
                })()}

              {m.type === 'IMAGE' && m.media && (
                <a href={m.media.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={m.media.url}
                    alt={m.media.fileName ?? 'Photo'}
                    width={m.media.width ?? undefined}
                    height={m.media.height ?? undefined}
                    className="mb-1 max-h-80 max-w-full rounded-xl object-cover"
                  />
                </a>
              )}

              {m.type === 'VIDEO' && m.media && (
                <video src={m.media.url} controls preload="metadata" className="mb-1 max-h-80 max-w-full rounded-xl" />
              )}

              {m.type === 'VOICE' && m.media && <VoicePlayer media={m.media} />}

              {m.type === 'AUDIO' && m.media && <audio src={m.media.url} controls className="w-64 max-w-full" />}

              {m.type === 'DOCUMENT' && m.media && (
                <a href={m.media.url} target="_blank" rel="noreferrer" className="flex w-60 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-soft text-brand-dark dark:text-brand">
                    <FileText size={20} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{m.media.fileName ?? 'Document'}</span>
                    <span className="text-xs text-muted">{formatSize(m.media.size)}</span>
                  </span>
                </a>
              )}

              {!['TEXT', 'GIF', 'POLL', 'LOCATION', 'CONTACT'].includes(m.type) && m.text && <div className="mt-1 whitespace-pre-wrap break-words">{m.text}</div>}
            </>
          )}

          <span className="ml-3 inline-flex translate-y-1 items-center gap-1 align-bottom text-[11px] text-muted">
            {m.expiresAt && <Timer size={11} />}
            {starred && <Star size={11} className="fill-current" />}
            {m.editedAt && !m.deletedAt && <span>edited</span>}
            {formatTime(m.createdAt)}
            {mine && <Ticks m={m} />}
          </span>
        </div>

        {m.failed && m.clientId && (
          <button onClick={() => retrySend(m.clientId!)} className="mt-1 text-xs font-medium text-red-500">
            Failed to send · Tap to retry
          </button>
        )}

        {grouped.length > 0 && (
          <div className={`-mt-1 flex gap-1 ${mine ? 'justify-end' : 'justify-start'}`}>
            {grouped.map(([emoji, users]) => (
              <button
                key={emoji}
                onClick={() => reactToMessage(m.id, emoji)}
                className={`rounded-full border px-1.5 py-0.5 text-xs shadow-sm ${
                  users.includes(meId) ? 'border-brand bg-soft' : 'border-line bg-panel'
                }`}
              >
                {emoji} {users.length > 1 ? users.length : ''}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
