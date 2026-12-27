import { describe, it, expect } from 'vitest';
import { bytes, healthy } from './utils';
describe('telemetry presentation', () => {
  it('formats physical bytes with binary units', () => {
    expect(bytes(0)).toBe('0 B');
    expect(bytes(1024)).toBe('1 KiB');
    expect(bytes(10737418240)).toBe('10 GiB');
  });
  it('never presents offline, suspect, or corrupt states as available', () => {
    for (const state of ['OFFLINE', 'SUSPECT', 'DEGRADED', 'CORRUPT'])
      expect(healthy(state)).toBe(false);
    for (const state of ['HEALTHY', 'RECOVERING', 'VERIFIED']) expect(healthy(state)).toBe(true);
  });
});
