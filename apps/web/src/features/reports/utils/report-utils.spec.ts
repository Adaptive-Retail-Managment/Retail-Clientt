import { describe, expect, it } from 'vitest';
import { csvCell, presetRange, toCsv } from './report-utils';

describe('csvCell — formula injection guard', () => {
  it('prefixes dangerous leading characters with a quote', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@mention')).toBe("'@mention");
    expect(csvCell('\t=1')).toBe("'\t=1");
  });

  it('leaves safe values untouched', () => {
    expect(csvCell('Rice 5kg')).toBe('Rice 5kg');
    expect(csvCell(218.5)).toBe('218.5');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });
});

describe('toCsv', () => {
  it('emits header + rows with UTF-8 BOM', () => {
    const csv = toCsv(
      ['A', 'B'],
      [
        ['1', 'x'],
        ['2', '=evil'],
      ],
    );
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('A,B');
    expect(csv).toContain("'=evil");
    expect(csv.split('\r\n')).toHaveLength(3);
  });
});

describe('presetRange', () => {
  it('returns bounded ISO ranges for built-in presets', () => {
    const today = presetRange('today');
    expect(today.from).toBeTruthy();
    expect(today.to).toBeTruthy();
    expect(today.from! < today.to!).toBe(true);

    const last7 = presetRange('last7');
    const spanDays = (new Date(last7.to!).getTime() - new Date(last7.from!).getTime()) / 86400000;
    expect(spanDays).toBeGreaterThanOrEqual(6);
    expect(spanDays).toBeLessThan(8);
  });

  it('expands custom date inputs to day bounds', () => {
    const r = presetRange('custom', { from: '2025-01-01', to: '2025-01-31' });
    expect(r.from).toBe('2025-01-01T00:00:00.000Z');
    expect(r.to).toBe('2025-01-31T23:59:59.999Z');
  });
});
