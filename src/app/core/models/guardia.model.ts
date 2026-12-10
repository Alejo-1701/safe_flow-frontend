/** Tipos compartidos por el panel de guardia (endpoints del backend Safe Flow). */

/** Respuesta paginada estándar de DRF. */
export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

/** Turno de vigilancia (`/api/accesos/turnos/`). */
export interface Turno {
  id_turno: number;
  num_documento_guardia: string;
  guardia_nombre: string | null;
  fecha_turno: string;
  hora_inicio: string;
  hora_fin: string;
  /** DRF serializa los decimales como texto. */
  recaudo_fisico: string;
  observaciones: string | null;
  estado: string;
}

/** Registro de entrada/salida de un vehículo (`/api/accesos/registros-acceso/`). */
export interface RegistroAcceso {
  id_registro: number;
  placa: string;
  vehiculo_detalle: string | null;
  id_turno: number;
  fecha_entrada: string;
  hora_entrada: string;
  fecha_salida: string | null;
  hora_salida: string | null;
  celda_asignada: string | null;
  en_parqueadero: boolean;
}

/** Respuesta de `POST /api/accesos/registros-acceso/ingreso/`. */
export interface IngresoResultado {
  id_registro: number;
  celda_asignada: string;
  mensaje: string;
}

/** Autorización de visita (`/api/visitas/autorizaciones/`). */
export interface AutorizacionVisita {
  id_autorizacion: number;
  fecha_programada: string;
  doc_residente: string;
  residente_nombre: string | null;
  doc_visitante: string;
  visitante_nombre: string | null;
  placa_vehiculo: string | null;
  vehiculo_detalle: string;
}

/** Celda de parqueadero (`/api/infraestructura/parqueaderos/`). */
export interface Parqueadero {
  id_parqueadero: string;
  tipo_celda: string;
  estado: string;
  id_apto_asignado: number | null;
  apartamento_detalle: string;
}

/** Pago registrado en caja (`/api/financiero/pagos/`). */
export interface Pago {
  id_pago: number;
  metodo_pago: string;
  fecha_caja: string;
  hora_caja: string;
  monto_total: string;
  id_registro: number;
  id_turno: number;
  placa: string | null;
  tipo_vehiculo: string | null;
  vehiculo_detalle: string | null;
  fecha_entrada: string | null;
  hora_entrada: string | null;
  hora_salida: string | null;
}

/** Cuerpo de `POST /api/financiero/pagos/arqueo-turno/`. */
export interface ArqueoRequest {
  id_turno: number;
  recaudo_fisico: string;
  observaciones?: string;
}

/** Respuesta del arqueo de turno. */
export interface ArqueoResultado {
  total_sistema: string;
  recaudo_fisico: string;
  diferencia: string;
  estado: string;
}

/** Incidente reportado (`/api/novedades/incidentes/`). */
export interface Incidente {
  id_incidente: number;
  doc_persona: string;
  descripcion: string;
  fecha_incidente: string;
}

/** Fecha local en formato `YYYY-MM-DD` (sin desfase por UTC). */
export function fechaLocalISO(fecha: Date = new Date()): string {
  const desplazamiento = fecha.getTimezoneOffset() * 60000;
  return new Date(fecha.getTime() - desplazamiento).toISOString().slice(0, 10);
}
