/** The invite code inside a pasted link (https://.../join/CODE or heynowbd://join/CODE) or a bare code. */
export function parseInviteCode(text: string | null | undefined): string | null {
  const t = (text ?? '').trim();
  const m = /join\/([A-Za-z0-9]{8,32})/.exec(t);
  if (m) return m[1];
  return /^[A-Za-z0-9]{8,32}$/.test(t) ? t : null;
}
