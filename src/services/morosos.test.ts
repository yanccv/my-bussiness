import { describe, expect, it } from 'vitest';
import { textoDeudaCliente, urlCompartirDeuda, type VentaParaDeuda } from './morosos';

function venta(parcial: Partial<VentaParaDeuda> = {}): VentaParaDeuda {
  return {
    fecha_venta: new Date(2026, 0, 2, 10, 30).toISOString(),
    total: 100,
    pagosSum: 0,
    saldo: 100,
    estado: 'abierta',
    lineas: [{ cantidad: 2, productoNombre: 'Pan', precio_unitario: 30, subtotal: 60 }],
    ...parcial,
  };
}

describe('textoDeudaCliente', () => {
  it('no genera texto si el cliente no tiene deudas', () => {
    expect(textoDeudaCliente('Juan', [venta({ saldo: 0, estado: 'cerrada' })])).toBe('');
    expect(textoDeudaCliente('Juan', [venta({ estado: 'anulada' })])).toBe('');
    expect(textoDeudaCliente('Juan', [])).toBe('');
  });

  it('muestra fecha, productos, cantidad, monto, abono y saldo', () => {
    const texto = textoDeudaCliente('Juan Pérez', [
      venta({
        pagosSum: 30,
        saldo: 70,
        lineas: [
          { cantidad: 2, productoNombre: 'Pan', precio_unitario: 30, subtotal: 60 },
          { cantidad: 1, productoNombre: 'Leche', precio_unitario: 40, subtotal: 40 },
        ],
      }),
    ]);

    expect(texto).toContain('Deuda de Juan Pérez');
    expect(texto).toContain('02/01/2026');
    expect(texto).toContain('2 x Pan (30.00 c/u) = 60.00');
    expect(texto).toContain('1 x Leche (40.00 c/u) = 40.00');
    expect(texto).toContain('Total compra: 100.00');
    expect(texto).toContain('Abonado: 30.00');
    expect(texto).toContain('Saldo pendiente: 70.00');
    expect(texto).toContain('Total deuda: 70.00');
  });

  it('agrupa por fecha local y lista primero la compra mas reciente', () => {
    const texto = textoDeudaCliente('Ana', [
      venta({ fecha_venta: new Date(2026, 0, 2, 9, 0).toISOString(), saldo: 50 }),
      venta({ fecha_venta: new Date(2026, 0, 3, 8, 0).toISOString(), saldo: 80 }),
      venta({ fecha_venta: new Date(2026, 0, 2, 16, 0).toISOString(), saldo: 20 }),
    ]);

    const fechas = texto.split('\n').filter((l) => /^\d{2}\/\d{2}\/\d{4}$/.test(l));
    expect(fechas).toEqual(['03/01/2026', '02/01/2026']);
    expect(texto).toContain('Total deuda: 150.00');
    expect(texto.indexOf('04:00 PM')).toBeLessThan(texto.indexOf('09:00 AM'));
  });

  it('omite la linea de abono cuando no hubo pagos y usa un nombre generico', () => {
    const texto = textoDeudaCliente('   ', [venta()]);
    expect(texto).toContain('Deuda de cliente');
    expect(texto).not.toContain('Abonado');
  });
});

describe('urlCompartirDeuda', () => {
  it('codifica el texto para SMS', () => {
    expect(urlCompartirDeuda('sms', 'Deuda de Juan\nTotal deuda: 70.00')).toBe(
      'sms:?body=Deuda%20de%20Juan%0ATotal%20deuda%3A%2070.00',
    );
  });

  it('codifica el texto para WhatsApp', () => {
    expect(urlCompartirDeuda('whatsapp', 'Deuda: 70.00')).toBe(
      'https://wa.me/?text=Deuda%3A%2070.00',
    );
  });
});
