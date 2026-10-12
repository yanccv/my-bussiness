import { describe, expect, it } from 'vitest';

import {
  PERFILES_BARRAS,
  paddingInferiorRequerido,
  paddingSuperiorRequerido,
  type SystemBarInsets,
} from '@/services/insets';

/** Replica la unica formula que usa `SheetModal` para los insets del Dialog. */
function insetsDeDialogo(insets: SystemBarInsets): { paddingTop: number; paddingBottom: number } {
  return {
    paddingTop: paddingSuperiorRequerido(insets),
    paddingBottom: paddingInferiorRequerido(insets),
  };
}

describe('contrato de barras del sistema en los sheets', () => {
  const perfiles = PERFILES_BARRAS.flatMap((p) => [
    { ...p, modo: '3-botones' as const, bottom: p.tresBotones },
    { ...p, modo: 'gestos' as const, bottom: p.gestos },
  ]);

  it('el padding inferior nunca queda por debajo de la barra real', () => {
    for (const p of perfiles) {
      const { paddingBottom } = insetsDeDialogo({
        top: 24,
        bottom: p.bottom,
        left: 0,
        right: 0,
      });
      expect(paddingBottom, `${p.nombre} (${p.modo})`).toBeGreaterThanOrEqual(p.bottom);
    }
  });

  it('el padding superior nunca queda por debajo del cutout', () => {
    for (const p of perfiles) {
      const { paddingTop } = insetsDeDialogo({ top: 24, bottom: p.bottom, left: 0, right: 0 });
      expect(paddingTop, p.nombre).toBeGreaterThanOrEqual(24);
    }
  });

  it('el padding sigue a la barra: mas barra, mas padding', () => {
    const medido = PERFILES_BARRAS[0];
    const alto = PERFILES_BARRAS[PERFILES_BARRAS.length - 2];
    const pMedido = paddingInferiorRequerido({ top: 0, bottom: medido.tresBotones, left: 0, right: 0 });
    const pAlto = paddingInferiorRequerido({ top: 0, bottom: alto.tresBotones, left: 0, right: 0 });
    expect(pAlto).toBeGreaterThan(pMedido);
  });

  it('el padding es exactamente el inset, sin margenes inventados', () => {
    // Si se anadiera un extra fijo, un movil con inset 0 lo delataria.
    for (const bottom of [0, 16, 24, 31, 48, 60]) {
      expect(paddingInferiorRequerido({ top: 0, bottom, left: 0, right: 0 })).toBe(bottom);
    }
  });

  it('soporta barras laterales de cutout en landscape', () => {
    const insets: SystemBarInsets = { top: 0, bottom: 24, left: 44, right: 44 };
    expect(paddingInferiorRequerido(insets)).toBeGreaterThanOrEqual(24);
    // Los laterales los aplica el contenedor; el contrato inferior no cambia.
    expect(insets.left).toBeGreaterThan(0);
    expect(insets.right).toBeGreaterThan(0);
  });

  it('un padding fijo de 24dp reprobaria la bateria (por que no se permite)', () => {
    // Documenta el motivo del test: 24dp solo es correcto en este movil.
    const Fijo = 24;
    for (const p of PERFILES_BARRAS) {
      const necesita = paddingInferiorRequerido({ top: 0, bottom: p.tresBotones, left: 0, right: 0 });
      const fijoSirve = Fijo >= necesita;
      const coincideEnEsteMovil = Fijo === PERFILES_BARRAS[0].tresBotones;
      expect(coincideEnEsteMovil, '24dp iguala al movil medido').toBe(true);
      if (p.tresBotones > Fijo) {
        expect(fijoSirve, `${p.nombre} necesita ${p.tresBotones}dp`).toBe(false);
      }
    }
  });
});