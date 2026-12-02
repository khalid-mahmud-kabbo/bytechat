'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BarChart3, Camera, Film, Info, MapPin, Mic, MoreVertical, Paperclip, Phone, Pin, Plus, Search, Send, Smile, Timer, Trash2, Video, X } from 'lucide-react';
import Avatar from './Avatar';
import EmojiPicker from './EmojiPicker';
import ForwardModal from './ForwardModal';
import GifPicker from './GifPicker';
import MessageBubble from './MessageBubble';
import MessageInfoModal from './MessageInfoModal';
import PollModal from './PollModal';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { startCall } from '@/lib/call-manager';
import { editMessage, imageSize, markChatRead, pinMessage, sendMedia, sendSpecial, sendText, sendTyping } from '@/lib/chat-actions';
import { useChatStore } from '@/lib/chat-store';
import { dayLabel, durationLabel, formatListTime, lastSeenText, messagePreview } from '@/lib/format';
import { useStarred } from '@/lib/starred-store';
import { useVoiceRecorder } from '@/lib/use-voice-recorder';
import { canPost, displayName, isBroadcast, type Chat, type Message } from '@/lib/types';

const EMPTY: string[] = [];
const MAX_BYTES = 25 * 1024 * 1024;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Hit = { id: string; senderId: string; text: string; createdAt: string };
type Props = { chat: Chat; onBack: () => void; onToggleInfo: () => void };

export default function ChatWindow({ chat, onBack, onToggleInfo }: Props) {
  const me = useAuth((s) => s.user)!;
  const messages = useChatStore((s) => s.messages[chat.id]);
  const hasMore = useChatStore((s) => !!s.hasMore[chat.id]);
  const typingIds = useChatStore((s) => s.typing[chat.id] ?? EMPTY);
  const jump = useChatStore((s) => s.jump);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [showPoll, setShowPoll] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [infoMsg, setInfoMsg] = useState<Message | null>(null);
  const [tagged, setTagged] = useState<Record<string, string>>({}); // people tagged with @ in this message: id -> name
  const [mentionQ, setMentionQ] = useState<string | null>(null);
  const loadStars = useStarred((st) => st.load);

  // search inside this chat
  const [searching, setSearching] = useState(false);
  const [sq, setSq] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [searchDone, setSearchDone] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const firstScroll = useRef(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const typingState = useRef<{ on: boolean; timer?: number }>({ on: false });
  const voice = useVoiceRecorder();

  useEffect(() => {
    void loadStars();
  }, [loadStars]);

  // the "Search" button in the info panel
  useEffect(() => {
    const open = () => setSearching(true);
    window.addEventListener('hn:chat-search', open);
    return () => window.removeEventListener('hn:chat-search', open);
  }, []);

  // load the latest messages the first time this chat is opened
  useEffect(() => {
    let cancelled = false;
    if (!useChatStore.getState().messages[chat.id]) {
      api<{ messages: Message[]; hasMore: boolean }>(`/chats/${chat.id}/messages?limit=40`)
        .then((r) => !cancelled && useChatStore.getState().setMessages(chat.id, r.messages, r.hasMore))
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [chat.id]);

  // opening a chat (or receiving while it is open) marks everything read
  useEffect(() => {
    if (chat.unread > 0 && document.visibilityState === 'visible') markChatRead(chat.id);
  }, [chat.id, chat.unread]);

  // keep the view pinned to the newest message unless the user scrolled up
  useEffect(() => {
    if (!stick.current) return;
    endRef.current?.scrollIntoView({ behavior: firstScroll.current ? 'auto' : 'smooth' });
    if (messages?.length) firstScroll.current = false;
  }, [messages?.length]);

  useEffect(() => () => stopTyping(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // debounce the in-chat search
  useEffect(() => {
    setSearchDone(false);
    if (sq.trim().length < 2) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      api<{ messages: Hit[] }>(`/chats/${chat.id}/search?q=${encodeURIComponent(sq.trim())}`)
        .then((r) => {
          setHits(r.messages);
          setSearchDone(true);
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [sq, chat.id]);

  // a search result in the chat list asked us to scroll to a message
  useEffect(() => {
    if (jump && jump.chatId === chat.id) {
      useChatStore.getState().setJump(null);
      void jumpTo(jump.messageId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump, chat.id]);

  function onScroll() {
    const box = boxRef.current;
    if (box) stick.current = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  }

  async function loadOlder(keepPosition = true) {
    const list = useChatStore.getState().messages[chat.id];
    const first = list?.find((m) => !m.pending && !m.failed);
    const box = boxRef.current;
    if (!first || !box) return;
    setLoadingOlder(true);
    stick.current = false;
    const prevHeight = box.scrollHeight;
    try {
      const r = await api<{ messages: Message[]; hasMore: boolean }>(
        `/chats/${chat.id}/messages?limit=40&before=${encodeURIComponent(first.createdAt)}`,
      );
      useChatStore.getState().prependMessages(chat.id, r.messages, r.hasMore);
      if (keepPosition) requestAnimationFrame(() => (box.scrollTop = box.scrollHeight - prevHeight));
    } finally {
      setLoadingOlder(false);
    }
  }

  /** Scroll to a message. If it is not loaded yet, load older pages until it shows up. */
  async function jumpTo(messageId: string) {
    for (let i = 0; i < 15; i++) {
      const st = useChatStore.getState();
      if (!st.messages[chat.id]) {
        await sleep(150); // chat is still loading
        continue;
      }
      const el = document.getElementById(`msg-${messageId}`);
      if (el) {
        stick.current = false;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('bg-soft', 'rounded-xl');
        setTimeout(() => el.classList.remove('bg-soft', 'rounded-xl'), 1800);
        return;
      }
      if (!st.hasMore[chat.id]) return;
      await loadOlder(false);
      await sleep(80);
    }
  }

  function stopTyping() {
    window.clearTimeout(typingState.current.timer);
    if (typingState.current.on) {
      typingState.current.on = false;
      sendTyping(chat.id, false);
    }
  }

  function onType(value: string) {
    setText(value);
    if (chat.type === 'GROUP') {
      const m = /(?:^|\s)@([^\s@]{0,25})$/.exec(value);
      setMentionQ(m ? m[1] : null);
    }
    if (!value.trim()) return stopTyping();
    if (!typingState.current.on) {
      typingState.current.on = true;
      sendTyping(chat.id, true);
    }
    window.clearTimeout(typingState.current.timer);
    typingState.current.timer = window.setTimeout(stopTyping, 2500);
  }

  function pickMention(id: string, name: string) {
    setTagged((t) => ({ ...t, [id]: name }));
    onType(text.replace(/@([^\s@]{0,25})$/, `@${name} `));
    setMentionQ(null);
  }

  async function shareLocation() {
    setShowMore(false);
    if (!navigator.geolocation) return alert('Your browser cannot share location');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        stick.current = true;
        sendSpecial(chat.id, 'LOCATION', { text: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude }) }, replyTo);
        setReplyTo(null);
      },
      () => alert('Allow location access to share where you are'),
    );
  }

  function submit() {
    const body = text.trim();
    if (!body) return;
    stick.current = true;
    // only the people whose "@Name" is still in the text are really tagged
    const mentionIds = Object.entries(tagged).filter(([, n]) => body.includes(`@${n}`)).map(([id]) => id);
    if (editing) editMessage(editing.id, body);
    else sendText(chat.id, body, replyTo, mentionIds);
    setTagged({});
    setMentionQ(null);
    setEditing(null);
    setReplyTo(null);
    setText('');
    setShowEmoji(false);
    stopTyping();
  }

  async function onFiles(files: FileList | null) {
    if (!files) return;
    stick.current = true;
    for (const file of Array.from(files)) {
      if (file.size > MAX_BYTES) {
        alert(`${file.name} is larger than 25 MB`);
        continue;
      }
      const size = await imageSize(file);
      sendMedia(chat.id, file, { fileName: file.name, width: size?.width, height: size?.height }, replyTo);
    }
    setReplyTo(null);
    if (fileRef.current) fileRef.current.value = '';
    if (cameraRef.current) cameraRef.current.value = '';
  }

  async function sendVoice() {
    const r = await voice.stop();
    if (!r) return;
    stick.current = true;
    sendMedia(chat.id, r.blob, { fileName: 'voice-message', voice: true, durationMs: r.durationMs, waveform: r.waveform }, replyTo);
    setReplyTo(null);
  }

  function startEdit(m: Message) {
    setEditing(m);
    setReplyTo(null);
    setText(m.text ?? '');
  }

  function closeSearch() {
    setSearching(false);
    setSq('');
    setHits([]);
  }

  const now = Date.now();
  const visible = messages?.filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > now);
  const typingNames = typingIds.map((id) => chat.members.find((m) => m.id === id)?.name ?? 'Someone');
  const subtitle = typingIds.length
    ? chat.type === 'GROUP'
      ? `${typingNames[0]} is typing...`
      : 'typing...'
    : chat.type === 'CHANNEL'
      ? `${chat.memberCount ?? 0} followers`
      : chat.type === 'COMMUNITY'
        ? `Announcements · ${chat.memberCount ?? 0} members`
    : chat.type === 'GROUP'
      ? `${chat.members.length} members`
      : chat.peer?.isOnline
        ? '● Online'
        : lastSeenText(chat.peer?.lastSeenAt ?? null);
  const subtitleLive = typingIds.length > 0 || chat.peer?.isOnline;

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-panel md:rounded-3xl md:shadow-sm">
      <header className="flex items-center gap-3 border-b border-line bg-panel px-5 py-3.5">
        <button onClick={onBack} className="rounded-lg p-1 md:hidden" aria-label="Back">
          <ArrowLeft size={20} />
        </button>
        <Avatar name={chat.title} src={chat.avatarUrl} size={44} group={chat.type === 'GROUP' && !chat.avatarUrl} broadcast={chat.type === 'CHANNEL'} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[17px] font-bold">{chat.title}</div>
          <div className={`truncate text-xs ${subtitleLive ? 'font-medium text-brand' : 'text-muted'}`}>{subtitle}</div>
        </div>
        <div className="flex items-center gap-1 text-ink/80">
          {chat.peer && (
            <>
              <button onClick={() => void startCall(chat.peer!, 'VIDEO')} className="rounded-full p-2.5 hover:bg-soft" aria-label="Video call">
                <Video size={20} />
              </button>
              <button onClick={() => void startCall(chat.peer!, 'AUDIO')} className="rounded-full p-2.5 hover:bg-soft" aria-label="Voice call">
                <Phone size={20} />
              </button>
            </>
          )}
          <button onClick={() => (searching ? closeSearch() : setSearching(true))} className="rounded-full p-2.5 hover:bg-soft" aria-label="Search in chat">
            <Search size={20} />
          </button>
          <button onClick={onToggleInfo} className="hidden rounded-full p-2.5 hover:bg-soft xl:block" aria-label="Chat info">
            <Info size={20} />
          </button>
          <button className="rounded-full p-2.5 hover:bg-soft">
            <MoreVertical size={20} />
          </button>
        </div>
      </header>

      {searching && (
        <div className="relative border-b border-line bg-panel px-4 py-2">
          <div className="flex items-center gap-2 rounded-xl bg-app px-3">
            <Search size={16} className="text-muted" />
            <input
              autoFocus
              value={sq}
              onChange={(e) => setSq(e.target.value)}
              placeholder="Search in this chat"
              className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
            />
            <button onClick={closeSearch} aria-label="Close search">
              <X size={16} />
            </button>
          </div>
          {(hits.length > 0 || (searchDone && sq.trim().length >= 2)) && (
            <div className="absolute left-4 right-4 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-line bg-panel shadow-xl">
              {hits.length === 0 && <p className="p-4 text-center text-sm text-muted">No messages found</p>}
              {hits.map((h) => (
                <button
                  key={h.id}
                  onClick={() => {
                    setHits([]);
                    void jumpTo(h.id);
                  }}
                  className="block w-full px-4 py-2.5 text-left hover:bg-soft"
                >
                  <span className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span>{h.senderId === me.id ? 'You' : (chat.members.find((m) => m.id === h.senderId)?.name ?? 'Member')}</span>
                    <span>{formatListTime(h.createdAt)}</span>
                  </span>
                  <span className="line-clamp-2 text-sm">{h.text}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {chat.disappearAfterSec && (
        <div className="flex items-center gap-2 border-b border-line bg-soft/60 px-4 py-1.5 text-xs">
          <Timer size={14} className="text-brand" /> New messages disappear after {durationLabel(chat.disappearAfterSec)}
        </div>
      )}
      {chat.pinnedMessage && (
        <div className="flex items-center gap-2 border-b border-line bg-panel px-4 py-1.5 text-sm">
          <Pin size={14} className="shrink-0 text-brand" />
          <button onClick={() => void jumpTo(chat.pinnedMessage!.id)} className="min-w-0 flex-1 truncate text-left">
            {messagePreview(chat.pinnedMessage)}
          </button>
          {canPost(chat) && (
            <button onClick={() => void pinMessage(chat.id, null)} aria-label="Unpin" className="rounded-full p-1 hover:bg-soft">
              <X size={14} />
            </button>
          )}
        </div>
      )}

      <div ref={boxRef} onScroll={onScroll} className="wallpaper flex-1 space-y-3 overflow-y-auto px-6 py-5">
        {hasMore && (
          <div className="text-center">
            <button onClick={() => void loadOlder()} disabled={loadingOlder} className="rounded-lg bg-panel px-3 py-1 text-xs font-medium text-brand shadow-sm">
              {loadingOlder ? 'Loading...' : 'Load older messages'}
            </button>
          </div>
        )}
        {!messages && <p className="text-center text-sm text-muted">Loading messages...</p>}
        {visible?.map((m, i) => {
          const prev = visible[i - 1];
          const newDay = !prev || dayLabel(prev.createdAt) !== dayLabel(m.createdAt);
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="text-center">
                  <span className="rounded-full bg-panel/90 px-4 py-1.5 text-xs font-semibold text-muted shadow-sm">{dayLabel(m.createdAt)}</span>
                </div>
              )}
              <MessageBubble m={m} chat={chat} meId={me.id} onReply={setReplyTo} onEdit={startEdit} onForward={setForwardMsg} onInfo={setInfoMsg} />
            </Fragment>
          );
        })}
        {visible && visible.length === 0 && <p className="pt-10 text-center text-sm text-muted">No messages yet. Say hi 👋</p>}
        <div ref={endRef} />
      </div>

      {(replyTo || editing) && (
        <div className="mx-4 flex items-center gap-3 rounded-t-2xl border-l-4 border-brand bg-panel px-4 py-2 text-sm">
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-brand">
              {editing
                ? 'Editing message'
                : `Replying to ${replyTo!.senderId === me.id ? 'yourself' : (chat.members.find((x) => x.id === replyTo!.senderId)?.name ?? 'message')}`}
            </div>
            <div className="truncate text-muted">{messagePreview(editing ?? replyTo)}</div>
          </div>
          <button
            onClick={() => {
              setReplyTo(null);
              setEditing(null);
              setText('');
            }}
            aria-label="Cancel"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {!canPost(chat) ? (
        <footer className="border-t border-line bg-panel p-4 text-center text-sm text-muted">
          {chat.type === 'CHANNEL' ? 'Only channel admins can post here' : 'Only community admins can post here'}
        </footer>
      ) : (
      <footer className="wallpaper relative flex items-center gap-3 border-t border-line/40 px-5 pb-4 pt-3">
        {showEmoji && <EmojiPicker onPick={(e) => onType(text + e)} />}
        {showGif && (
          <GifPicker
            onClose={() => setShowGif(false)}
            onPick={(g) => {
              stick.current = true;
              sendSpecial(chat.id, 'GIF', { text: JSON.stringify({ url: g.url, previewUrl: g.previewUrl, w: g.width, h: g.height }) }, replyTo);
              setReplyTo(null);
              setShowGif(false);
            }}
          />
        )}
        {mentionQ !== null && (
          <div className="absolute bottom-full left-4 z-30 mb-2 w-64 overflow-hidden rounded-2xl border border-line bg-panel py-1 shadow-xl">
            {chat.members
              .filter((m) => m.id !== me.id && displayName(m).toLowerCase().includes(mentionQ.toLowerCase()))
              .slice(0, 5)
              .map((m) => (
                <button key={m.id} onClick={() => pickMention(m.id, displayName(m))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-soft">
                  <Avatar name={displayName(m)} src={m.avatarUrl} size={28} /> {displayName(m)}
                </button>
              ))}
          </div>
        )}

        {voice.recording ? (
          <div className="flex h-14 flex-1 items-center gap-3.5 rounded-full bg-panel px-5 shadow-md ring-1 ring-line/60">
            <button onClick={voice.cancel} aria-label="Cancel recording" className="text-red-500">
              <Trash2 size={20} />
            </button>
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
            <span className="font-mono text-sm">
              {Math.floor(voice.seconds / 60)}:{String(voice.seconds % 60).padStart(2, '0')}
            </span>
            <span className="text-sm text-muted">Recording...</span>
          </div>
        ) : (
          <div className="flex h-14 flex-1 items-center gap-3.5 rounded-full bg-panel px-5 shadow-md ring-1 ring-line/60">
            <button onClick={() => setShowEmoji((v) => !v)} aria-label="Emoji" className="text-muted">
              <Smile size={22} />
            </button>
            <input
              value={text}
              onChange={(e) => onType(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && submit()}
              placeholder="Type a message..."
              className="flex-1 bg-transparent outline-none placeholder:text-muted"
            />
            <div className="relative">
              <button onClick={() => setShowMore((v) => !v)} aria-label="More" className="text-muted">
                <Plus size={21} />
              </button>
              {showMore && (
                <div className="absolute bottom-full right-0 z-30 mb-3 w-44 overflow-hidden rounded-2xl border border-line bg-panel py-1 text-sm shadow-xl">
                  <button onClick={() => { setShowMore(false); setShowGif(true); }} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-soft"><Film size={16} /> GIF</button>
                  <button onClick={() => { setShowMore(false); setShowPoll(true); }} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-soft"><BarChart3 size={16} /> Poll</button>
                  <button onClick={() => void shareLocation()} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-soft"><MapPin size={16} /> Location</button>
                </div>
              )}
            </div>
            <button onClick={() => fileRef.current?.click()} aria-label="Attach file" className="text-muted">
              <Paperclip size={20} />
            </button>
            <button onClick={() => cameraRef.current?.click()} aria-label="Camera" className="text-muted">
              <Camera size={20} />
            </button>
            <input ref={fileRef} type="file" multiple hidden accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.pptx,.txt,.zip" onChange={(e) => onFiles(e.target.files)} />
            <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => onFiles(e.target.files)} />
          </div>
        )}

        {voice.recording ? (
          <button onClick={sendVoice} className="grid h-14 w-14 place-items-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 transition hover:bg-brand-dark" aria-label="Send voice message">
            <Send size={20} />
          </button>
        ) : text.trim() ? (
          <button onClick={submit} className="grid h-14 w-14 place-items-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 transition hover:bg-brand-dark" aria-label="Send">
            <Send size={20} />
          </button>
        ) : (
          <button onClick={() => void voice.start()} className="grid h-14 w-14 place-items-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 transition hover:bg-brand-dark" aria-label="Record voice message">
            <Mic size={20} />
          </button>
        )}
      </footer>
      )}

      {forwardMsg && <ForwardModal message={forwardMsg} onClose={() => setForwardMsg(null)} />}
      {infoMsg && <MessageInfoModal messageId={infoMsg.id} onClose={() => setInfoMsg(null)} />}
      {showPoll && (
        <PollModal
          onClose={() => setShowPoll(false)}
          onSend={(poll) => {
            stick.current = true;
            sendSpecial(chat.id, 'POLL', { poll }, replyTo);
            setReplyTo(null);
            setShowPoll(false);
          }}
        />
      )}
    </section>
  );
}
