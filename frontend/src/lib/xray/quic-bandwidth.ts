import type { QuicParams } from '@/schemas/protocols/stream/finalmask';

const number = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const rate = /^((?:\d+(?:\.\d*)?|\.\d+))\s*([a-z]*)$/i;
const units: Record<string, number> = {
  '': 1, b: 1, bps: 1,
  k: 1024, kb: 1024, kbps: 1024,
  m: 1024 ** 2, mb: 1024 ** 2, mbps: 1024 ** 2,
  g: 1024 ** 3, gb: 1024 ** 3, gbps: 1024 ** 3,
  t: 1024 ** 4, tb: 1024 ** 4, tbps: 1024 ** 4,
};

// The input's displayed default unit is Mbps. Explicit units still work for imports and pastes.
export function quicBandwidthFromInput(raw: string): string {
  const value = raw.trim();
  return number.test(value) ? `${value} mbps` : value;
}

export function quicBandwidthInputProps(raw?: string) {
  const value = raw ?? '';
  const match = value.match(rate);
  if (match?.[2].toLowerCase() === 'mbps') return { value: match[1], suffix: 'Mbps' };
  // Core treats unitless values in existing configurations as bps. Keep that unit when editing.
  if (match && !match[2]) return { value: `${value} bps` };
  return value ? { value } : { value, suffix: 'Mbps' };
}

export function quicBandwidthIssue(quic?: QuicParams) {
  if (!quic) return;
  for (const field of ['brutalUp', 'brutalDown'] as const) {
    const value = quic[field]?.trim() ?? '';
    const match = value.match(rate);
    const bits = match ? Number(match[1]) * units[match[2].toLowerCase()] : value ? NaN : 0;
    const bytes = Math.trunc(bits / 8);
    if (!Number.isFinite(bits) || bits >= 2 ** 64) return { field, reason: 'invalid' } as const;
    if (bytes > 0 && bytes < 65536) return { field, reason: 'minimum' } as const;
    if (field === 'brutalUp' && quic.congestion === 'force-brutal' && bytes === 0) {
      return { field, reason: 'required' } as const;
    }
  }
}
