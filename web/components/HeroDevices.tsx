import { Check, CheckCheck, Heart, MessageSquare, Phone, Search, Send, Smile } from 'lucide-react';
import MonumentArt from './MonumentArt';

const rows = [
  { n: 'Family', t: 'Typing...', c: 'bg-rose-300' },
  { n: 'Best Friends', t: 'Great! 👍', c: 'bg-amber-300' },
  { n: 'Work Group', t: 'Project update', c: 'bg-sky-300' },
  { n: 'Classmates CSE', t: 'See you there!', c: 'bg-violet-300' },
  { n: 'Rajshahi Friends', t: "Let's go! 🎉", c: 'bg-teal-300' },
];

/** A phone and a laptop showing the app (drawn in HTML so it stays sharp on every screen). */
export default function HeroDevices() {
  return (
    <div className="relative mx-auto h-[390px] w-full max-w-[700px]">
      {/* floating bubbles */}
      <div className="floaty absolute left-[44%] top-0 z-10 grid h-20 w-20 place-items-center rounded-full bg-[#12a868] text-white shadow-xl">
        <MessageSquare size={36} fill="currentColor" />
      </div>
      <div className="floaty-slow absolute right-[4%] top-[34%] z-20 grid h-14 w-14 place-items-center rounded-full bg-rose-100 text-rose-500 shadow-lg">
        <Heart size={26} fill="currentColor" />
      </div>
      <div className="floaty absolute bottom-[6%] right-[0%] z-20 grid h-24 w-24 place-items-center rounded-full bg-[#12a868] text-white shadow-xl">
        <Phone size={44} fill="currentColor" />
      </div>
      <div className="floaty-slow absolute left-0 top-[44%] z-0 grid h-14 w-16 place-items-center rounded-2xl bg-[#3fc787] text-white shadow-lg">
        <MessageSquare size={26} fill="currentColor" />
      </div>

      {/* laptop */}
      <div className="absolute bottom-0 right-[3%] w-[74%]">
        <div className="overflow-hidden rounded-t-2xl border-[7px] border-[#1c2a24] bg-white shadow-2xl">
          <div className="flex aspect-[16/10] text-[9px]">
            <div className="w-[36%] border-r border-gray-100 bg-white p-2">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-extrabold text-[#0a6e47]">Hey Now BD <span className="text-gray-300">⋮⋮</span></div>
              <div className="mb-2 flex items-center gap-1 rounded-full bg-gray-100 px-2 py-1 text-gray-400"><Search size={9} /> Search chats...</div>
              {rows.map((r) => (
                <div key={r.n} className="flex items-center gap-1.5 py-1">
                  <span className={`h-6 w-6 shrink-0 rounded-full ${r.c}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-gray-800">{r.n}</span>
                    <span className="block truncate text-gray-400">{r.t}</span>
                  </span>
                </div>
              ))}
            </div>
            <div className="wallpaper flex flex-1 flex-col">
              <div className="flex items-center gap-1.5 bg-white px-2 py-1.5">
                <span className="h-5 w-5 rounded-full bg-rose-300" />
                <span className="font-bold text-gray-800">Family ❤️<span className="block text-[8px] font-normal text-emerald-500">Online</span></span>
              </div>
              <div className="flex flex-1 flex-col justify-end gap-1.5 p-2 text-gray-700">
                <div className="w-fit rounded-lg bg-white px-2 py-1 shadow-sm">How are you today? 😊</div>
                <div className="ml-auto flex w-fit items-center gap-1 rounded-lg bg-[#d9fdd3] px-2 py-1 shadow-sm">I&apos;m good! What about you? 😌 <CheckCheck size={9} className="text-sky-500" /></div>
                <div className="w-[62%] overflow-hidden rounded-lg bg-white p-1 shadow-sm">
                  <div className="h-14 rounded bg-gradient-to-b from-sky-300 via-emerald-200 to-emerald-600" />
                  <div className="px-1 pt-0.5">Beautiful Bangladesh! 🇧🇩</div>
                </div>
              </div>
              <div className="m-1.5 flex items-center gap-1 rounded-full bg-white px-2 py-1 text-gray-400"><Smile size={10} /> Type a message...<span className="ml-auto grid h-4 w-4 place-items-center rounded-full bg-[#12a868] text-white"><Send size={8} /></span></div>
            </div>
          </div>
        </div>
        <div className="mx-[-18px] h-3.5 rounded-b-[2rem] bg-gradient-to-b from-[#d8dedb] to-[#9aa6a1] shadow-lg" />
      </div>

      {/* phone */}
      <div className="absolute bottom-[-4px] left-[2%] z-10 w-[188px] -rotate-[5deg]">
        <div className="relative aspect-[9/19] overflow-hidden rounded-[2.4rem] border-[7px] border-[#101a15] bg-gradient-to-b from-[#14b06c] via-[#0b7c47] to-[#064a2a] shadow-2xl">
          <div className="absolute left-1/2 top-1.5 h-4 w-16 -translate-x-1/2 rounded-full bg-[#101a15]" />
          <div className="flex h-full flex-col items-center justify-center px-3 pb-12 text-center text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-bubble.png" alt="" className="h-28 w-28" />
            <span className="mt-1 text-[9px] font-medium opacity-90">Chat · Call · Share · Together</span>
          </div>
          <MonumentArt className="absolute inset-x-0 bottom-0 w-full opacity-90" />
        </div>
      </div>
    </div>
  );
}
