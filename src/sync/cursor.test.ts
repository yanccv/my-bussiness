import { describe, expect, it } from 'vitest';
import { advanceCursor, cursorKey, parseCursor } from './cursor';

describe('cursorKey', () => {
  it('genera una clave estable por par', () => {
    expect(cursorKey('dev-a')).toBe('peer:dev-a:last_seq');
    expect(cursorKey('dev-b')).not.toBe(cursorKey('dev-a'));
  });
});

describe('parseCursor', () => {
  it('trata vacios y basura como 0', () => {
    expect(parseCursor(null)).toBe(0);
    expect(parseCursor(undefined)).toBe(0);
    expect(parseCursor('')).toBe(0);
    expect(parseCursor('no-es-numero')).toBe(0);
    expect(parseCursor('-5')).toBe(0);
  });

  it('parsea enteros positivos y trunca decimales', () => {
    expect(parseCursor('0')).toBe(0);
    expect(parseCursor('42')).toBe(42);
    expect(parseCursor('7.9')).toBe(7);
  });
});

describe('advanceCursor', () => {
  it('avanza solo hacia adelante', () => {
    expect(advanceCursor(0, 10)).toBe(10);
    expect(advanceCursor(10, 3)).toBe(10);
    expect(advanceCursor(10, 10)).toBe(10);
  });

  it('ignora valores invalidos sin retroceder', () => {
    expect(advanceCursor(10, Number.NaN)).toBe(10);
    expect(advanceCursor(0, 0)).toBe(0);
  });
});
