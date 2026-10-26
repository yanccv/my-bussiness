import { describe, expect, it } from 'vitest';
import { deltaStockGasto, deltaStockGastoDelete, deltaStockPerdida, deltaStockPerdidaDelete, deltaStockReposicion, deltaStockReposicionDelete, deltaStockVenta, deltaStockVentaDelete } from './applyStock';

describe('applyStock deltas', () => {
  it('venta resta stock por línea', () => {
    const m = deltaStockVenta([{ producto_id: 'p1', cantidad: 2 }, { producto_id: 'p1', cantidad: 1 }, { producto_id: 'p2', cantidad: 0.5 }]);
    expect(m.get('p1')).toBe(-3);
    expect(m.get('p2')).toBe(-0.5);
  });

  it('anular venta repone stock', () => {
    const m = deltaStockVentaDelete([{ producto_id: 'p1', cantidad: 3 }]);
    expect(m.get('p1')).toBe(3);
  });

  it('reposición suma stock', () => {
    const m = deltaStockReposicion([{ producto_id: 'p1', cantidad: 5 }]);
    expect(m.get('p1')).toBe(5);
  });

  it('anular reposición resta stock', () => {
    const m = deltaStockReposicionDelete([{ producto_id: 'p1', cantidad: 2 }]);
    expect(m.get('p1')).toBe(-2);
  });

  it('perdida resta stock por linea', () => {
    const m = deltaStockPerdida([
      { producto_id: 'p1', cantidad: 2 },
      { producto_id: 'p1', cantidad: 1 },
      { producto_id: 'p2', cantidad: 0.5 },
    ]);
    expect(m.get('p1')).toBe(-3);
    expect(m.get('p2')).toBe(-0.5);
  });

  it('anular perdida repone stock', () => {
    const m = deltaStockPerdidaDelete([{ producto_id: 'p1', cantidad: 1.5 }]);
    expect(m.get('p1')).toBe(1.5);
  });

  it('compra de producto suma unidades al stock', () => {
    const m = deltaStockGasto({ tipo: 'producto', producto_id: 'p1', unidades: 4 });
    expect(m.get('p1')).toBe(4);
  });

  it('compra de materia prima no toca stock', () => {
    const m = deltaStockGasto({ tipo: 'materia_prima', unidades: 4 });
    expect(m.size).toBe(0);
  });

  it('anular gasto producto resta unidades del stock', () => {
    const m = deltaStockGastoDelete({ tipo: 'producto', producto_id: 'p1', unidades: 4 });
    expect(m.get('p1')).toBe(-4);
  });

  it('anular gasto materia prima no toca stock', () => {
    const m = deltaStockGastoDelete({ tipo: 'materia_prima' });
    expect(m.size).toBe(0);
  });
});
