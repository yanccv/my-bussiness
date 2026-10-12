export function calcSubtotal(cantidad: number, precioUnitario: number): number {
  return Math.round((cantidad * precioUnitario) * 100) / 100;
}

export function calcTotal(subtotales: number[]): number {
  const total = subtotales.reduce((acc, s) => acc + s, 0);
  return Math.round(total * 100) / 100;
}

export function calcSaldo(total: number, pagos: number[]): number {
  const sumPagos = pagos.reduce((acc, p) => acc + p, 0);
  const saldo = total - sumPagos;
  return Math.round(saldo * 100) / 100;
}
