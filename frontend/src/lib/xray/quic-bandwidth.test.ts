import { describe, expect, it } from 'vitest';
import { quicBandwidthFromInput, quicBandwidthInputProps, quicBandwidthIssue } from './quic-bandwidth';

describe('QUIC bandwidth inputs', () => {
  it('stores a displayed Mbps value with its unit, and retains explicit and legacy units', () => {
    expect(quicBandwidthFromInput('200')).toBe('200 mbps');
    expect(quicBandwidthInputProps('200 mbps')).toEqual({ value: '200', suffix: 'Mbps' });
    expect(quicBandwidthFromInput('524288 bps')).toBe('524288 bps');
    expect(quicBandwidthInputProps('524288')).toEqual({ value: '524288 bps' });
    expect(quicBandwidthInputProps('512 kbps')).toEqual({ value: '512 kbps' });
  });

  it('refuses missing Force Brutal Up, undersized rates and unknown units', () => {
    expect(quicBandwidthIssue({ congestion: 'force-brutal' })).toEqual({ field: 'brutalUp', reason: 'required' });
    expect(quicBandwidthIssue({ congestion: 'force-brutal', brutalUp: '200' })).toEqual({ field: 'brutalUp', reason: 'minimum' });
    expect(quicBandwidthIssue({ congestion: 'force-brutal', brutalUp: '200 mbps', brutalDown: '50' })).toEqual({ field: 'brutalDown', reason: 'minimum' });
    expect(quicBandwidthIssue({ congestion: 'brutal', brutalUp: '2 bananas' })).toEqual({ field: 'brutalUp', reason: 'invalid' });
    expect(quicBandwidthIssue({ congestion: 'bbr' })).toBeUndefined();
    expect(quicBandwidthIssue({ congestion: 'force-brutal', brutalUp: '0.5 mbps', brutalDown: '50 mbps' })).toBeUndefined();
  });
});
