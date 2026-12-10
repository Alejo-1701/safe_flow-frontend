/**
 * Cálculos puros del dashboard de administración.
 *
 * Todo lo que se muestra sale de datos reales de la API: si un dato no
 * existe (por ejemplo, historial de ocupación), estas funciones devuelven
 * `null` y la vista no muestra la comparativa en lugar de inventarla.
 */
import { PagoApi, RegistroAccesoApi } from '../../../core/models/admin-api.model';
import { aNumero, horaCorta, sumarDiasIso } from '../../../core/services/admin-api-service';

export type TipoAcceso = 'RESIDENTE' | 'VISITANTE';
export type Movimiento = 'ENTRADA' | 'SALIDA';

export interface EventoBitacora {
  /** Clave estable para el `track` del template. */
  clave: string;
  placa: string;
  tipo: TipoAcceso;
  movimiento: Movimiento;
  fecha: string;
  /** HH:MM */
  hora: string;
  destino: string;
  /** "YYYY-MM-DD HH:MM:SS", solo para ordenar. */
  orden: string;
}

/**
 * Convierte cada registro de acceso en uno o dos eventos (entrada y, si la
 * hay, salida) y los ordena del más reciente al más antiguo. Así la bitácora
 * refleja el último movimiento real y no el orden de creación del registro.
 */
export function construirBitacora(
  registros: RegistroAccesoApi[],
  tipoDe: (placa: string) => TipoAcceso,
  destinoDe: (registro: RegistroAccesoApi) => string,
): EventoBitacora[] {
  const eventos: EventoBitacora[] = [];

  for (const r of registros) {
    const placa = r.placa.toUpperCase();
    const base = { placa, tipo: tipoDe(placa), destino: destinoDe(r) };

    eventos.push({
      ...base,
      clave: `${r.id_registro}-E`,
      movimiento: 'ENTRADA',
      fecha: r.fecha_entrada,
      hora: horaCorta(r.hora_entrada),
      orden: `${r.fecha_entrada} ${r.hora_entrada}`,
    });

    if (r.hora_salida) {
      const fecha = r.fecha_salida ?? r.fecha_entrada;
      eventos.push({
        ...base,
        clave: `${r.id_registro}-S`,
        movimiento: 'SALIDA',
        fecha,
        hora: horaCorta(r.hora_salida),
        orden: `${fecha} ${r.hora_salida}`,
      });
    }
  }

  return eventos.sort((a, b) => b.orden.localeCompare(a.orden) || b.clave.localeCompare(a.clave));
}

/** Suma lo recaudado en una fecha; con `horaLimite`, solo hasta esa hora. */
export function sumarRecaudo(pagos: PagoApi[], fecha: string, horaLimite?: string): number {
  return pagos
    .filter((p) => p.fecha_caja === fecha && (!horaLimite || p.hora_caja <= horaLimite))
    .reduce((suma, p) => suma + aNumero(p.monto_total), 0);
}

/**
 * Promedio diario de los `dias` anteriores a `hoy`, contando solo hasta
 * `horaLimite` para comparar "a esta misma hora" y no un día a medias contra
 * días completos. No cuenta días anteriores al primer pago registrado.
 * Devuelve `null` si no hay historial.
 */
export function promedioRecaudo(pagos: PagoApi[], hoy: string, dias: number, horaLimite?: string): number | null {
  const anteriores = pagos.map((p) => p.fecha_caja).filter((f) => f < hoy);
  if (anteriores.length === 0) return null;

  const primera = anteriores.reduce((min, f) => (f < min ? f : min));
  let total = 0;
  let contados = 0;

  for (let d = 1; d <= dias; d++) {
    const fecha = sumarDiasIso(hoy, -d);
    if (fecha < primera) break;
    total += sumarRecaudo(pagos, fecha, horaLimite);
    contados++;
  }

  return contados > 0 ? total / contados : null;
}

/** Recaudo total por día, del más antiguo a `hoy` (incluido). */
export function serieRecaudo(pagos: PagoApi[], hoy: string, dias: number): number[] {
  const serie: number[] = [];
  for (let d = dias - 1; d >= 0; d--) {
    serie.push(sumarRecaudo(pagos, sumarDiasIso(hoy, -d)));
  }
  return serie;
}

/** Variación porcentual redondeada; `null` si no hay referencia válida. */
export function variacionPorcentual(actual: number, referencia: number | null): number | null {
  if (referencia === null || referencia <= 0) return null;
  return Math.round(((actual - referencia) / referencia) * 100);
}

/** Cuenta cuántas horas ("HH:MM[:SS]") caen en cada franja de 0 a 23. */
export function conteoPorHora(horas: string[]): number[] {
  const conteo = new Array<number>(24).fill(0);
  for (const hora of horas) {
    // Se valida el formato antes de convertir: Number('') es 0 y contaría como medianoche.
    if (!/^\d{2}:/.test(hora)) continue;
    const h = Number(hora.substring(0, 2));
    if (h < 24) conteo[h]++;
  }
  return conteo;
}

/**
 * Trazo SVG de una línea de tendencia (y su área) dentro de un lienzo de
 * `ancho` x `alto`. Con menos de dos puntos no hay tendencia que dibujar.
 */
export function trazoSparkline(valores: number[], ancho: number, alto: number): { linea: string; area: string } | null {
  if (valores.length < 2) return null;

  const max = Math.max(...valores);
  const margen = 3;
  const altoUtil = alto - margen * 2;
  const paso = ancho / (valores.length - 1);

  const puntos = valores.map((v, i) => {
    const x = +(i * paso).toFixed(1);
    const y = +(max > 0 ? margen + altoUtil - (v / max) * altoUtil : alto - margen).toFixed(1);
    return `${x},${y}`;
  });

  const linea = `M${puntos.join(' L')}`;
  return { linea, area: `${linea} L${ancho},${alto} L0,${alto} Z` };
}

/** "HH:MM:SS" de la hora local, comparable con las horas de la API. */
export function horaActual(fecha: Date = new Date()): string {
  return [fecha.getHours(), fecha.getMinutes(), fecha.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

/** Texto corto y humano para "hace cuánto" se actualizaron los datos. */
export function tiempoRelativo(desde: Date, ahora: Date): string {
  const segundos = Math.max(0, Math.floor((ahora.getTime() - desde.getTime()) / 1000));
  if (segundos < 15) return 'hace un momento';
  if (segundos < 60) return `hace ${segundos} s`;
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  return `hace ${horas} h`;
}
