/**
 * Reglas de nomenclatura del conjunto para la vista previa del formulario.
 * Replican `infraestructura/nomenclatura.py` del backend, que es quien valida.
 */
import { FormatoApto, NomenclaturaTorre } from '../../../../core/models/conjunto.model';

export const MAX_TORRES: Record<NomenclaturaTorre, number> = { LETRA: 26, NUMERO: 99 };

/** Nombre de la torre número `indice` (desde 1): 1 -> "A" o "1". */
export function nombreTorre(indice: number, nomenclatura: NomenclaturaTorre): string {
  if (nomenclatura === 'LETRA') return String.fromCharCode(64 + indice);
  return String(indice);
}

/** Número de apartamento para un piso y una unidad (ambos desde 1). */
export function formatearApto(
  piso: number,
  unidad: number,
  formato: FormatoApto,
  digitos: number,
  aptosPorPiso: number,
): string {
  if (formato === 'PISO_UNIDAD') {
    return `${piso}${String(unidad).padStart(digitos, '0')}`;
  }
  const consecutivo = (piso - 1) * aptosPorPiso + unidad;
  return String(consecutivo).padStart(digitos, '0');
}

/** Mensaje si la torre no cabe en el formato elegido; `null` si cabe. */
export function errorCapacidad(
  formato: FormatoApto,
  digitos: number,
  numPisos: number,
  aptosPorPiso: number,
): string | null {
  const limite = 10 ** digitos - 1;
  if (formato === 'PISO_UNIDAD' && aptosPorPiso > limite) {
    return `Con ${digitos} dígito(s) por unidad caben máximo ${limite} apartamentos por piso.`;
  }
  if (formato === 'CONSECUTIVO' && numPisos * aptosPorPiso > limite) {
    return `Con ${digitos} dígito(s) caben máximo ${limite} apartamentos por torre.`;
  }
  return null;
}

/** Primer y último apartamento de una torre, para mostrar su rango. */
export function rangoTorre(
  formato: FormatoApto,
  digitos: number,
  numPisos: number,
  aptosPorPiso: number,
): { primero: string; ultimo: string } {
  return {
    primero: formatearApto(1, 1, formato, digitos, aptosPorPiso),
    ultimo: formatearApto(numPisos, aptosPorPiso, formato, digitos, aptosPorPiso),
  };
}

/** Ejemplos para la vista previa: "Torre A · 101, 102 … 201". */
export function ejemplosApto(formato: FormatoApto, digitos: number, aptosPorPiso = 4): string[] {
  return [
    formatearApto(1, 1, formato, digitos, aptosPorPiso),
    formatearApto(1, 2, formato, digitos, aptosPorPiso),
    formatearApto(2, 1, formato, digitos, aptosPorPiso),
  ];
}

/** ¿`numero` es un apartamento válido de la torre? Equivale a `ubicar_apto` del backend. */
export function numeroAptoValido(
  numero: string,
  formato: FormatoApto,
  digitos: number,
  numPisos: number,
  aptosPorPiso: number,
): boolean {
  const valor = numero.trim();
  let piso: number;
  let unidad: number;
  if (formato === 'PISO_UNIDAD') {
    const coincidencia = new RegExp(`^([1-9]\\d*)(\\d{${digitos}})$`).exec(valor);
    if (!coincidencia) return false;
    piso = Number(coincidencia[1]);
    unidad = Number(coincidencia[2]);
  } else {
    if (!new RegExp(`^\\d{${digitos}}$`).test(valor)) return false;
    const consecutivo = Number(valor);
    if (consecutivo < 1) return false;
    piso = Math.floor((consecutivo - 1) / aptosPorPiso) + 1;
    unidad = ((consecutivo - 1) % aptosPorPiso) + 1;
  }
  return piso >= 1 && piso <= numPisos && unidad >= 1 && unidad <= aptosPorPiso;
}
