import { describe, expect, it } from 'vitest';
import { esFechaValida, isoADisplay, parsearFecha, sumarDias } from './fechas';

describe('parsearFecha', () => {
  it('acepta DD/MM/AAAA', () => {
    expect(parsearFecha('04/10/2026')).toBe('2026-10-04');
    expect(parsearFecha('4/10/2026')).toBe('2026-10-04');
  });

  it('acepta AAAA-MM-DD', () => {
    expect(parsearFecha('2026-10-04')).toBe('2026-10-04');
  });

  it('acepta puntos y guiones como separadores', () => {
    expect(parsearFecha('04.10.2026')).toBe('2026-10-04');
    expect(parsearFecha('04-10-2026')).toBe('2026-10-04');
  });

  it('rechaza texto vacio o basura', () => {
    expect(parsearFecha('')).toBeNull();
    expect(parsearFecha('hoy')).toBeNull();
    expect(parsearFecha('04/10')).toBeNull();
  });

  it('rechaza fechas que no existen', () => {
    expect(parsearFecha('32/01/2026')).toBeNull();
    expect(parsearFecha('10/13/2026')).toBeNull();
    expect(parsearFecha('30/02/2026')).toBeNull();
  });

  it('acepta 29 de febrero en año bisiesto', () => {
    expect(parsearFecha('29/02/2028')).toBe('2028-02-29');
    expect(parsearFecha('29/02/2026')).toBeNull();
  });
});

describe('esFechaValida', () => {
  it('descarta formatos incompletos', () => {
    expect(esFechaValida('2026-10')).toBe(false);
    expect(esFechaValida('2026-10-04T00:00:00Z')).toBe(false);
  });
});

describe('isoADisplay', () => {
  it('vuelve a DD/MM/AAAA', () => {
    expect(isoADisplay('2026-10-04')).toBe('04/10/2026');
  });

  it('devuelve vacio si no es valida', () => {
    expect(isoADisplay('2026-13-01')).toBe('');
  });
});

describe('sumarDias', () => {
  it('suma dentro del mismo mes', () => {
    expect(sumarDias('2026-10-04', 7)).toBe('2026-10-11');
  });

  it('cruza el cambio de mes', () => {
    expect(sumarDias('2026-10-28', 5)).toBe('2026-11-02');
  });

  it('cruza el cambio de anio', () => {
    expect(sumarDias('2026-12-30', 5)).toBe('2027-01-04');
  });

  it('resta dias', () => {
    expect(sumarDias('2026-10-04', -4)).toBe('2026-09-30');
  });

  it('respeta el largo del mes', () => {
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
});
