'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { ApiError, publicGet, publicPost, setTokens } from '@/lib/api';

type Start = { token: string; code: string; expiresAt: string };
type Status = { status: 'pending' | 'expired' | 'approved'; accessToken?: string; refreshToken?: string };

function deviceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return `${browser}${os ? ' on ' + os : ''}`;
}

export function Login() {
  const [mode, setMode] = useState<'qr' | 'code'>('qr');
  return (
    <div className="login">
      <div className="login-card">
        <h1>Hey Now BD <span>Web</span></h1>
        {mode === 'qr' ? <QrLogin /> : <OtpLogin />}
        <button className="link" onClick={() => setMode(mode === 'qr' ? 'code' : 'qr')}>
          {mode === 'qr' ? 'Log in with a code instead' : 'Log in with a QR code instead'}
        </button>
      </div>
    </div>
  );
}

function QrLogin() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [info, setInfo] = useState<Start | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  const begin = useCallback(async () => {
    setInfo(null);
    setError('');
    try {
      setInfo(await publicPost<Start>('/auth/device/start', { deviceName: deviceName() }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Cannot reach the server');
    }
  }, []);

  useEffect(() => { void begin(); }, [begin, round]);

  useEffect(() => {
    if (!info || !canvas.current) return;
    void QRCode.toCanvas(canvas.current, `heynowbd://link/${info.token}`, { width: 240, margin: 1 });
    let stop = false;
    const tick = async () => {
      try {
        const s = await publicGet<Status>(`/auth/device/status/${info.token}`);
        if (stop) return;
        if (s.status === 'approved' && s.accessToken && s.refreshToken) {
          setTokens({ access: s.accessToken, refresh: s.refreshToken });
          return;
        }
        if (s.status === 'expired') return setRound((r) => r + 1); // new QR code
      } catch { /* try again */ }
      if (!stop) timer = setTimeout(tick, 2000);
    };
    let timer = setTimeout(tick, 2000);
    return () => { stop = true; clearTimeout(timer); };
  }, [info]);

  return (
    <div className="qr">
      <ol>
        <li>Open <b>Hey Now BD</b> on your phone</li>
        <li>Go to <b>Settings → Linked devices → Link a device</b></li>
        <li>Point your phone at this screen</li>
      </ol>
      <div className="qr-box">{error ? <p className="error">{error}</p> : <canvas ref={canvas} width={240} height={240} />}</div>
      {info && <p className="muted">Or type this code on your phone: <b className="code">{info.code}</b></p>}
      {error && <button className="btn" onClick={() => setRound((r) => r + 1)}>Try again</button>}
    </div>
  );
}

function OtpLogin() {
  const [useEmail, setUseEmail] = useState(true);
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ident = () => (useEmail ? { email: value.trim().toLowerCase() } : { phone: value.trim() });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!sent) {
        const r = await publicPost<{ devOtp?: string }>('/auth/request-otp', ident());
        setSent(true);
        if (r.devOtp) setCode(r.devOtp);
      } else {
        const r = await publicPost<{ accessToken: string; refreshToken: string }>('/auth/verify-otp', { ...ident(), code: code.trim() });
        setTokens({ access: r.accessToken, refresh: r.refreshToken });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="otp" onSubmit={submit}>
      {!sent ? (
        <>
          <div className="seg">
            <button type="button" className={useEmail ? 'on' : ''} onClick={() => setUseEmail(true)}>Email</button>
            <button type="button" className={!useEmail ? 'on' : ''} onClick={() => setUseEmail(false)}>Phone</button>
          </div>
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={useEmail ? 'name@example.com' : '+8801XXXXXXXXX'} type={useEmail ? 'email' : 'tel'} />
        </>
      ) : (
        <>
          <p className="muted">Enter the 6-digit code sent to {value}</p>
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" inputMode="numeric" maxLength={6} className="code-input" />
        </>
      )}
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy || !value}>{busy ? 'Please wait…' : sent ? 'Verify' : 'Send code'}</button>
    </form>
  );
}
