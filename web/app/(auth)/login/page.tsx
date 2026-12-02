'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { ArrowRight, ChevronDown, Globe, Heart, Lock, Mail, Phone, QrCode, ShieldCheck, UsersRound, Zap } from 'lucide-react';
import DownloadApp from '@/components/DownloadApp';
import HeroDevices from '@/components/HeroDevices';
import MonumentArt from '@/components/MonumentArt';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { LANGS, strings, type Lang } from '@/lib/login-i18n';
import type { User } from '@/lib/types';

type Session = { user: User; isNewUser?: boolean; accessToken: string; refreshToken: string };
type T = (typeof strings)['en'];

/** Where to go after login: a page the person tried to open (like an invite link), or the chats. */
function afterLogin(isNewUser?: boolean): string {
  if (isNewUser) return '/setup';
  const next = new URLSearchParams(window.location.search).get('next');
  return next && next.startsWith('/') ? next : '/chats';
}

function deviceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return `${browser}${os ? ' on ' + os : ''}`;
}

export default function LoginPage() {
  const [tab, setTab] = useState<'phone' | 'qr'>('phone');
  const [lang, setLang] = useState<Lang>('en');
  const [langOpen, setLangOpen] = useState(false);
  const t = strings[lang];

  useEffect(() => {
    const saved = localStorage.getItem('hn_lang');
    if (saved === 'bn' || saved === 'en') setLang(saved);
  }, []);

  function pickLang(l: Lang) {
    setLang(l);
    localStorage.setItem('hn_lang', l);
    setLangOpen(false);
  }

  const features = [
    { icon: Zap, label: t.fast },
    { icon: Lock, label: t.secure },
    { icon: UsersRound, label: t.groups },
    { icon: Phone, label: t.calls },
  ];

  return (
    <div className="relative min-h-dvh overflow-hidden bg-gradient-to-br from-[#f2fbf5] via-[#e0f6e9] to-[#c6eed7] text-[#0b2e1d]">
      {/* soft background shapes */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full bg-white/60 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 top-10 h-[520px] w-[520px] rounded-full bg-white/50 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 left-0 hidden h-56 w-[62%] lg:block">
        <svg viewBox="0 0 800 220" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
          <path d="M0 90Q160 20 320 80T640 70Q740 55 800 90V220H0Z" fill="#12a868" opacity="0.88" />
          <path d="M0 150Q200 90 400 140T800 130V220H0Z" fill="#0a7a46" />
        </svg>
      </div>

      {/* language */}
      <div className="absolute right-5 top-4 z-30">
        <button onClick={() => setLangOpen((v) => !v)} className="flex items-center gap-2 rounded-full bg-white/70 px-4 py-2 text-sm font-medium shadow-sm backdrop-blur hover:bg-white">
          <Globe size={16} /> {LANGS.find((l) => l.code === lang)?.label} <ChevronDown size={14} />
        </button>
        {langOpen && (
          <div className="absolute right-0 mt-2 w-36 overflow-hidden rounded-2xl bg-white py-1 text-sm shadow-xl">
            {LANGS.map((l) => (
              <button key={l.code} onClick={() => pickLang(l.code)} className={`block w-full px-4 py-2.5 text-left hover:bg-emerald-50 ${l.code === lang ? 'font-bold text-[#12a868]' : ''}`}>
                {l.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative mx-auto grid min-h-dvh max-w-[1500px] items-center gap-6 px-4 py-10 lg:grid-cols-[1.12fr_0.88fr] lg:px-10">
        {/* ------------------------------------------------ hero */}
        <section className="relative hidden min-h-[780px] lg:block">
          <MonumentArt tone="green" className="pointer-events-none absolute right-[-2%] top-[8%] w-[420px] opacity-25" />
          <div className="relative flex items-center gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-outline.png" alt="Hey Now BD" className="h-[92px] w-[92px]" />
            <span className="h-12 w-px bg-[#0b2e1d]/25" />
            <span className="text-lg font-semibold">{t.tagline}</span>
          </div>

          <h1 className="relative mt-10 text-[88px] font-black leading-none tracking-tight">
            Hey Now <span className="text-[#12a868]">BD</span>
          </h1>
          <h2 className="relative mt-3 text-[38px] font-extrabold leading-tight">{t.headline}</h2>
          <p className="relative mt-4 max-w-md text-lg leading-relaxed text-[#1f4d36]">{t.intro}</p>

          <div className="relative mt-7 flex gap-7">
            {features.map(({ icon: Icon, label }) => (
              <div key={label} className="flex w-24 flex-col items-center gap-2 text-center text-sm font-medium">
                <Icon size={30} className="text-[#12a868]" />
                {label}
              </div>
            ))}
          </div>

          <div className="relative mt-4">
            <HeroDevices />
          </div>
          <div className="absolute bottom-3 left-2 z-10 flex items-center gap-2 font-serif text-2xl italic text-white drop-shadow">
            {t.made} <Heart size={24} className="fill-red-500 text-red-500" />
          </div>
        </section>

        {/* ------------------------------------------------ login card */}
        <section className="relative z-10 mx-auto w-full max-w-[560px]">
          <div className="rounded-[2rem] bg-white/95 p-7 shadow-[0_30px_80px_-20px_rgba(10,90,52,0.35)] ring-1 ring-white sm:p-10">
            <div className="text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-outline.png" alt="Hey Now BD" className="mx-auto h-[104px] w-[104px]" />
              <h2 className="mt-3 text-[32px] font-black tracking-tight">{t.welcome}</h2>
              <p className="mt-1 text-[#35604a]">{t.sub}</p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-full bg-[#eef3f0] p-1.5 text-[15px] font-semibold">
              <button onClick={() => setTab('phone')} className={`flex items-center justify-center gap-2 rounded-full py-3 transition ${tab === 'phone' ? 'bg-[#12a868] text-white shadow-md' : 'text-[#1f3d2e] hover:bg-white/70'}`}>
                <Phone size={18} /> {t.tabPhone}
              </button>
              <button onClick={() => setTab('qr')} className={`flex items-center justify-center gap-2 rounded-full py-3 transition ${tab === 'qr' ? 'bg-[#12a868] text-white shadow-md' : 'text-[#1f3d2e] hover:bg-white/70'}`}>
                <QrCode size={18} /> {t.tabQr}
              </button>
            </div>

            {tab === 'phone' ? (
              <>
                <OtpLogin t={t} />
                <div className="my-6 flex items-center gap-4 text-sm font-medium text-gray-400">
                  <span className="h-px flex-1 bg-gray-200" /> {t.or} <span className="h-px flex-1 bg-gray-200" />
                </div>
                <div className="flex items-center gap-6">
                  <QrBlock size={156} t={t} />
                  <div>
                    <div className="text-xl font-extrabold">{t.scan}</div>
                    <p className="mt-2 text-[15px] leading-snug text-[#35604a]">{t.scanText}</p>
                  </div>
                </div>
              </>
            ) : (
              <div className="mt-6 space-y-4 text-center">
                <ol className="space-y-1 text-left text-sm text-[#35604a]">
                  <li>1. {t.step1}</li>
                  <li>2. {t.step2}</li>
                  <li>3. {t.step3}</li>
                </ol>
                <div className="flex justify-center"><QrBlock size={248} t={t} showCode /></div>
              </div>
            )}

            <div className="mt-7 flex items-center justify-center gap-2 border-t border-gray-200 pt-5 text-sm text-[#35604a]">
              <ShieldCheck size={18} className="text-[#12a868]" /> {t.privacy}
            </div>
          </div>

          <div className="mx-auto mt-4 max-w-xs"><DownloadApp /></div>
        </section>
      </div>
    </div>
  );
}

/** Phone number (or email) + login code. */
function OtpLogin({ t }: { t: T }) {
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const [step, setStep] = useState<'enter' | 'code'>('enter');
  const [value, setValue] = useState('+880');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [devOtp, setDevOtp] = useState('');

  const ident = () => (mode === 'email' ? { email: value.trim().toLowerCase() } : { phone: value.trim() });

  function switchMode() {
    const next = mode === 'phone' ? 'email' : 'phone';
    setMode(next);
    setValue(next === 'phone' ? '+880' : '');
    setError('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (step === 'enter') {
        const r = await api<{ devOtp?: string }>('/auth/request-otp', { method: 'POST', body: JSON.stringify(ident()) });
        if (r.devOtp) {
          setDevOtp(r.devOtp);
          setCode(r.devOtp); // server test mode: auto-fill
        }
        setStep('code');
      } else {
        const res = await api<Session>('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ ...ident(), code }) });
        setSession({ user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken });
        router.replace(afterLogin(res.isNewUser));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  const Icon = mode === 'phone' ? Phone : Mail;

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      {step === 'enter' ? (
        <>
          <label className="block text-[15px] font-bold">{mode === 'phone' ? t.phoneLabel : t.emailLabel}</label>
          <div className="flex h-14 items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 text-[#12a868] focus-within:border-[#12a868] focus-within:ring-4 focus-within:ring-[#12a868]/15">
            <Icon size={20} />
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              type={mode === 'email' ? 'email' : 'tel'}
              inputMode={mode === 'email' ? 'email' : 'tel'}
              autoComplete={mode === 'email' ? 'email' : 'tel'}
              placeholder={mode === 'email' ? t.emailPh : t.phonePh}
              className="h-full w-full bg-transparent text-base text-[#0b2e1d] outline-none placeholder:text-gray-400"
            />
          </div>
        </>
      ) : (
        <>
          <p className="text-[15px] text-[#35604a]">
            {t.codeFor} <b>{value}</b>{' '}
            <button type="button" onClick={() => setStep('enter')} className="font-semibold text-[#12a868]">{t.change}</button>
          </p>
          <input
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            className="h-14 w-full rounded-2xl border border-gray-200 bg-white px-4 text-center text-2xl tracking-[0.5em] text-[#0b2e1d] outline-none focus:border-[#12a868] focus:ring-4 focus:ring-[#12a868]/15"
          />
        </>
      )}

      {step === 'code' && devOtp && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-center text-sm text-amber-900">{t.testing} <b>{devOtp}</b></p>
      )}
      {error && <p className="text-sm text-red-500">{error}</p>}

      <button disabled={loading || !value.trim()} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#12a868] text-lg font-bold text-white shadow-lg shadow-[#12a868]/30 transition hover:bg-[#0e8f58] disabled:opacity-60">
        {loading ? t.wait : step === 'enter' ? t.send : t.verify}
        {!loading && <ArrowRight size={20} />}
      </button>

      {step === 'enter' && (
        <button type="button" onClick={switchMode} className="w-full text-center text-sm font-semibold text-[#12a868]">
          {mode === 'phone' ? t.useEmail : t.usePhone}
        </button>
      )}
    </form>
  );
}

/** The QR code for linking: scan it with Settings → Linked devices in the phone app. */
function QrBlock({ size, t, showCode = false }: { size: number; t: T; showCode?: boolean }) {
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [info, setInfo] = useState<{ token: string; code: string } | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  const begin = useCallback(async () => {
    setInfo(null);
    setError('');
    try {
      setInfo(await api<{ token: string; code: string }>('/auth/device/start', { method: 'POST', body: JSON.stringify({ deviceName: deviceName() }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cannot reach the server');
    }
  }, []);

  useEffect(() => {
    void begin();
  }, [begin, round]);

  // draw the QR code with the logo in the middle, then wait for the phone to approve it
  useEffect(() => {
    if (!info || !canvas.current) return;
    const c = canvas.current;
    void QRCode.toCanvas(c, `heynowbd://link/${info.token}`, { width: size, margin: 1, errorCorrectionLevel: 'H', color: { dark: '#0b2e1d', light: '#ffffff' } }).then(() => {
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const img = new Image();
      img.onload = () => {
        const box = size * 0.26;
        const x = (size - box) / 2;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.roundRect(x - 4, x - 4, box + 8, box + 8, 14);
        ctx.fill();
        ctx.drawImage(img, x, x, box, box);
      };
      img.src = '/logo-outline.png';
    });

    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const s = await api<{ status: 'pending' | 'expired' | 'approved' } & Partial<Session>>(`/auth/device/status/${info.token}`);
        if (stop) return;
        if (s.status === 'approved' && s.user && s.accessToken && s.refreshToken) {
          setSession({ user: s.user, accessToken: s.accessToken, refreshToken: s.refreshToken });
          router.replace(afterLogin(!s.user.name));
          return;
        }
        if (s.status === 'expired') return setRound((r) => r + 1); // a fresh QR code
      } catch {
        /* try again */
      }
      if (!stop) timer = setTimeout(tick, 2000);
    };
    timer = setTimeout(tick, 2000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [info, size, router, setSession]);

  return (
    <div className="text-center">
      <div className="grid place-items-center rounded-2xl bg-white p-1 ring-1 ring-gray-200" style={{ width: size + 8, height: size + 8 }}>
        {error ? (
          <div className="px-3 text-sm text-red-500">
            {error}
            <button onClick={() => setRound((r) => r + 1)} className="mt-2 block w-full font-semibold text-[#12a868]">{t.tryAgain}</button>
          </div>
        ) : (
          <canvas ref={canvas} width={size} height={size} style={{ width: size, height: size }} />
        )}
      </div>
      {showCode && info && <p className="mt-3 text-sm text-[#35604a]">{t.orType} <b className="tracking-widest text-[#0b2e1d]">{info.code}</b></p>}
    </div>
  );
}
