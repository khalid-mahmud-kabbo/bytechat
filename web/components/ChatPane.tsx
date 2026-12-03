'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from './Avatar';
import { Bubble } from './Bubble';
import { GifPicker } from './GifPicker';
import { PollModal } from './PollModal';
import { dayLabel, lastSeen, sameDay } from '@/lib/format';
import { loadOlder, markRead, sendFile, sendGif, sendPoll, sendText, typing, useStore } from '@/lib/store';
import { canPost, isBroadcast, type Message } from '@/lib/types';

const EMOJIS = ['😀','😂','🤣','😊','😍','😘','😎','🤔','😢','😭','😡','🥳','👍','👎','👏','🙏','💪','🔥','❤️','💔','🎉','✨','💯','😴','🤗','😉','🙄','😅','😇','🤝','👀','🌹'];

export function ChatPane({ onBack }: { onBack: () => void }) {
  const s = useStore();
  const chat = s.chats.find((c) => c.id === s.activeId);
  const list = useMemo(() => (chat ? s.messages[chat.id] ?? [] : []), [chat, s.messages]);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<Message | null>(null);
  const [panel, setPanel] = useState<'emoji' | 'gif' | null>(null);
  const [poll, setPoll] = useState(false);
  const [note, setNote] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => { setText(''); setReply(null); setPanel(null); stick.current = true; }, [s.activeId]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [list.length, s.activeId]);

  // keep the unread badge at zero while this chat is open and visible
  useEffect(() => {
    if (chat && chat.unread > 0 && document.visibilityState === 'visible') markRead(chat.id);
  }, [chat]);

  if (!chat) return <div className="empty-pane"><div><h2>Hey Now BD Web</h2><p>Select a chat to start messaging.</p></div></div>;

  const writers = Object.entries(s.typing[chat.id] ?? {}).filter(([, until]) => until > Date.now());
  const subtitle = writers.length
    ? 'typing…'
    : chat.type === 'DIRECT'
      ? chat.peer?.isOnline ? 'online' : lastSeen(chat.peer?.lastSeenAt)
      : chat.type === 'CHANNEL' ? `${chat.memberCount} followers` : `${chat.memberCount} members`;

  const onScroll = () => {
    const el = scroller.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  function submit() {
    const t = text.trim();
    if (!t) return;
    sendText(chat!.id, t, reply);
    setText('');
    setReply(null);
    setPanel(null);
    stick.current = true;
  }

  async function pickFiles(files: FileList | null) {
    if (!files) return;
    for (const f of Array.from(files)) {
      const err = await sendFile(chat!.id, f, reply);
      if (err) setNote(err);
    }
    setReply(null);
    stick.current = true;
    if (fileInput.current) fileInput.current.value = '';
  }

  return (
    <section className="chat">
      <header className="chat-head">
        <button className="back" onClick={onBack} aria-label="Back">←</button>
        <Avatar url={chat.avatarUrl} size={40} group={chat.type === 'GROUP'} broadcast={chat.type === 'CHANNEL'} />
        <div className="who"><b>{chat.title}</b><small>{subtitle}</small></div>
      </header>

      {chat.pinnedMessage && <div className="pinned">📌 {chat.pinnedMessage.text ?? 'Pinned message'}</div>}
      {chat.disappearAfterSec && <div className="notice">⏱ New messages disappear after {chat.disappearAfterSec >= 86400 * 60 ? '90 days' : chat.disappearAfterSec >= 86400 * 5 ? '7 days' : '24 hours'}</div>}

      <div className="messages" ref={scroller} onScroll={onScroll}>
        {s.hasMore[chat.id] && <button className="older" onClick={() => void loadOlder(chat.id)}>Load older messages</button>}
        {list.map((m, i) => (
          <div key={m.id}>
            {(i === 0 || !sameDay(list[i - 1].createdAt, m.createdAt)) && <div className="day"><span>{dayLabel(m.createdAt)}</span></div>}
            <Bubble m={m} chat={chat} meId={s.me!.id} onReply={setReply} />
          </div>
        ))}
      </div>

      {panel === 'emoji' && (
        <div className="panel emojis">{EMOJIS.map((e) => <button key={e} onClick={() => setText((t) => t + e)}>{e}</button>)}</div>
      )}
      {panel === 'gif' && <GifPicker onClose={() => setPanel(null)} onPick={(g) => { sendGif(chat.id, g); setPanel(null); stick.current = true; }} />}
      {note && <div className="notice err" onClick={() => setNote('')}>{note}</div>}

      {canPost(chat) ? (
        <footer className="composer">
          {reply && (
            <div className="replybar">
              <span><b>{reply.senderId === s.me!.id ? 'You' : 'Replying'}</b> {reply.text ?? 'Attachment'}</span>
              <button onClick={() => setReply(null)}>✕</button>
            </div>
          )}
          <div className="bar">
            <button title="Emoji" onClick={() => setPanel(panel === 'emoji' ? null : 'emoji')}>😊</button>
            <button title="Attach a file" onClick={() => fileInput.current?.click()}>📎</button>
            <button title="GIF" onClick={() => setPanel(panel === 'gif' ? null : 'gif')}>GIF</button>
            <button title="Poll" onClick={() => setPoll(true)}>📊</button>
            <input ref={fileInput} type="file" hidden multiple onChange={(e) => void pickFiles(e.target.files)} />
            <textarea
              rows={1}
              value={text}
              placeholder="Type a message"
              onChange={(e) => { setText(e.target.value); typing(chat.id); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
              }}
            />
            <button className="send" onClick={submit} disabled={!text.trim()} aria-label="Send">➤</button>
          </div>
        </footer>
      ) : (
        <footer className="composer readonly">{isBroadcast(chat) && (chat.type === 'CHANNEL' ? 'Only channel admins can post here' : 'Only community admins can post here')}</footer>
      )}
      {poll && <PollModal onClose={() => setPoll(false)} onSend={(p) => { sendPoll(chat.id, p); setPoll(false); stick.current = true; }} />}
    </section>
  );
}
