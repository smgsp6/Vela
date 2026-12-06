import type { ReactNode } from 'react';
import { COUNTRY_FLAG_RE } from '@/lib/inbounds/label';
import './ServerFlag.css';

const regionFlags = [
  [/韩国|韓國|south korea|\bkorea\b/i, '🇰🇷'],
  [/日本|\bjapan\b/i, '🇯🇵'],
  [/法国|法國|\bfrance\b/i, '🇫🇷'],
  [/荷兰|荷蘭|\bnetherlands\b/i, '🇳🇱'],
  [/英国|英國|\b(?:uk|united kingdom)\b/i, '🇬🇧'],
  [/新加坡|\bsingapore\b/i, '🇸🇬'],
] as const;

export function localServerNameKey() {
  return `vela-local-server-name:${window.X_UI_BASE_PATH || '/'}`;
}

export function readLocalServerName() {
  try {
    return localStorage.getItem(localServerNameKey())?.trim() ?? '';
  } catch {
    return '';
  }
}

export function serverIdentity(label: string) {
  const explicitFlag = label.match(COUNTRY_FLAG_RE)?.[0];
  return {
    name: (explicitFlag ? label.replace(explicitFlag, '').trim() : label) || label,
    flag: explicitFlag ?? regionFlags.find(([region]) => region.test(label))?.[1],
  };
}

export function ServerTitle({ label }: { label: string }) {
  const { name, flag } = serverIdentity(label);
  return <span className="vela-server-title">{flag && <ServerFlag flag={flag} />}<span>{name}</span></span>;
}

const flagArtwork: Record<string, ReactNode> = {
  FR: <>
    <path fill="#0055a4" d="M0 0h30v60H0z" />
    <path fill="#fff" d="M30 0h30v60H30z" />
    <path fill="#ef4135" d="M60 0h30v60H60z" />
  </>,
  NL: <>
    <path fill="#ae1c28" d="M0 0h90v20H0z" />
    <path fill="#fff" d="M0 20h90v20H0z" />
    <path fill="#21468b" d="M0 40h90v20H0z" />
  </>,
  JP: <>
    <rect width="90" height="60" fill="#fff" />
    <circle cx="45" cy="30" r="18" fill="#bc002d" />
  </>,
  KR: <>
    <rect width="90" height="60" fill="#fff" />
    <g transform="translate(45 30) rotate(33.69)">
      <circle r="15" fill="#cd2e3a" />
      <path fill="#0047a0" d="M-15 0a15 15 0 0 0 30 0 7.5 7.5 0 0 0-15 0 7.5 7.5 0 0 1-15 0z" />
    </g>
    <g fill="none" stroke="#111" strokeWidth="2.5">
      <path transform="translate(22 14) rotate(-56.31)" d="M-7.5-5h15m-15 5h15m-15 5h15" />
      <path transform="translate(68 14) rotate(56.31)" d="M-7.5-5h6.25m2.5 0h6.25m-15 5h15m-15 5h6.25m2.5 0h6.25" />
      <path transform="translate(22 46) rotate(56.31)" d="M-7.5-5h15m-15 5h6.25m2.5 0h6.25m-15 5h15" />
      <path transform="translate(68 46) rotate(-56.31)" d="M-7.5-5h6.25m2.5 0h6.25m-15 5h6.25m2.5 0h6.25m-15 5h6.25m2.5 0h6.25" />
    </g>
  </>,
  GB: <>
    <rect width="90" height="60" fill="#012169" />
    <path d="M0 0l90 60m0-60L0 60" stroke="#fff" strokeWidth="12" />
    <path d="M-3 1l48 32m0-6 48 32M-3 59l48-32m0 6 48-32" stroke="#c8102e" strokeWidth="4" />
    <path d="M45 0v60M0 30h90" stroke="#fff" strokeWidth="18" />
    <path d="M45 0v60M0 30h90" stroke="#c8102e" strokeWidth="11" />
  </>,
  SG: <>
    <path fill="#ef3340" d="M0 0h90v30H0z" />
    <path fill="#fff" d="M0 30h90v30H0zM23 5a11 11 0 1 0 0 20 11 11 0 0 1 0-20" />
    {[[28, 8], [34, 12], [32, 19], [24, 19], [22, 12]].map(([x, y]) =>
      <path key={x} transform={`translate(${x} ${y})`} fill="#fff"
        d="M0-2.8l.7 1.9h2.1L1.1.4l.6 2L0 1.2l-1.7 1.2.6-2-1.7-1.3h2.1z" />)}
  </>,
};

export default function ServerFlag({ flag }: { flag: string }) {
  const country = Array.from(flag, (letter) =>
    String.fromCodePoint((letter.codePointAt(0) ?? 0x1f1e6) - 0x1f1e6 + 65)).join('');
  const artwork = flagArtwork[country];
  return artwork ? (
    <svg className="vela-server-flag" data-country={country} viewBox="0 0 90 60" aria-hidden="true">
      {artwork}
    </svg>
  ) : <span className="vela-server-flag-fallback" aria-hidden>{flag}</span>;
}
