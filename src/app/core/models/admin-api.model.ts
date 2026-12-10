/**
 * Contratos de la API de SafeFlow que consume el portal de administración.
 *
 * Cada interfaz replica los `fields` del serializer de Django correspondiente
 * (safe_flow-backend/<app>/serializers.py). Si el backend cambia un campo,
 * este es el único lugar que hay que ajustar.
 *
 * Nota: Django serializa los DecimalField como texto ("45000.00"), por eso
 * los montos llegan como `string` y se convierten con `Number()` al usarlos.
 */

/** Respuesta paginada de DRF (`config/pagination.py`). */
export interface Paginado<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// ---------------------------------------------------------------------------
// personas
// ---------------------------------------------------------------------------

export interface RolApi {
  id_rol: number;
  nombre_rol: string;
}

export interface EmpresaVigilanciaApi {
  nit: string;
  nombre_empresa: string;
  rep_legal: string;
  telefono: string;
  email: string;
  direccion: string;
}

export interface PersonaApi {
  num_documento: string;
  /** Dos letras: CC, CE, TI... */
  tipo_documento: string;
  primer_nombre: string;
  segundo_nombre: string | null;
  primer_apellido: string;
  segundo_apellido: string;
  id_rol: number;
  nit_empresa: string | null;
}

export interface PersonaTelefonoApi {
  doc_persona: string;
  telefono: string;
}

export interface PersonaCorreoApi {
  doc_persona: string;
  email: string;
}

export interface AdministradorApi {
  numero_documento: string;
  rol: string;
  inicio_gestion: string;
  fin_gestion: string | null;
}

export interface GuardiaSeguridadApi {
  numero_documento: string;
  empresa: string;
}

export interface ResidenteApi {
  numero_documento: string;
  id_apartamento: number;
}

// ---------------------------------------------------------------------------
// usuarios
// ---------------------------------------------------------------------------

/** La contraseña es `write_only`: nunca llega en las respuestas. */
export interface PerfilApi {
  doc_persona: string;
  estado_perfil: boolean | null;
}

// ---------------------------------------------------------------------------
// infraestructura
// ---------------------------------------------------------------------------

export interface ResidenteResumenApi {
  num_documento: string;
  nombre_completo: string;
  id_apartamento: number;
}

export interface ApartamentoApi {
  id_apartamento: number;
  torre: string;
  numero_apto: string;
  doc_propietario: string;
  propietario_nombre: string | null;
  residentes: ResidenteResumenApi[];
}

export interface ParqueaderoApi {
  id_parqueadero: string;
  /** "Carro" o "Moto". */
  tipo_celda: string;
  /** "Disponible" u "Ocupado". */
  estado: string;
  id_apto_asignado: number | null;
  apartamento_detalle: string;
}

export interface AsambleaApi {
  id_asamblea: number;
  numero_acta: string;
  fecha_reunion: string;
  art_referencia: string;
  des_acuerdo: string;
}

// ---------------------------------------------------------------------------
// vehiculos / accesos / visitas
// ---------------------------------------------------------------------------

export interface VehiculoApi {
  placa: string;
  numero_chasis: string;
  tipo: string;
  linea: string;
  modelo: number;
  cilindraje: number;
  color: string;
  servicio: string;
  /** "Automovil", "Motocicleta"... */
  clase_vehiculo: string;
  doc_propietario: string;
  propietario_nombre: string | null;
}

export interface TurnoApi {
  id_turno: number;
  num_documento_guardia: string;
  guardia_nombre: string | null;
  fecha_turno: string;
  hora_inicio: string;
  hora_fin: string;
  recaudo_fisico: string;
  observaciones: string | null;
  /** "Abierto", "Cerrado", "Cuadrado" o "Descuadre detectado". */
  estado: string;
}

export interface RegistroAccesoApi {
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

export interface AutorizacionVisitaApi {
  id_autorizacion: number;
  fecha_programada: string;
  doc_residente: string;
  residente_nombre: string | null;
  doc_visitante: string;
  visitante_nombre: string | null;
  placa_vehiculo: string | null;
  vehiculo_detalle: string;
}

// ---------------------------------------------------------------------------
// financiero
// ---------------------------------------------------------------------------

export interface TarifaApi {
  id_tarifa: number;
  tipo_vehiculo: string;
  valor_minuto: string;
  id_asamblea: number;
}

export interface PagoApi {
  id_pago: number;
  /** "Efectivo", "Transferencia"... */
  metodo_pago: string;
  fecha_caja: string;
  hora_caja: string;
  monto_total: string;
  id_registro: number;
  id_turno: number;
}

export interface RecaudoApi {
  numero_factura: number;
  id_pago: number;
  id_tarifa: number;
  id_confirmacion: string;
  sub_total: string;
  total_pagado: string;
}

export interface ArqueoRespuestaApi {
  total_sistema: string;
  recaudo_fisico: string;
  diferencia: string;
  estado: string;
}

// ---------------------------------------------------------------------------
// novedades / comun
// ---------------------------------------------------------------------------

export interface IncidenteApi {
  id_incidente: number;
  doc_persona: string;
  descripcion: string;
  fecha_incidente: string;
}

/** Estados que acepta `PATCH /novedades/solicitudes/{id}/cambiar-estado/`. */
export type EstadoSolicitudApi = 'Pendiente' | 'Aprobada' | 'Rechazada';

export interface SolicitudApi {
  id_solicitud: number;
  doc_persona: string;
  descripcion: string;
  fecha_solicitud: string;
  estado_solicitud: EstadoSolicitudApi;
}

export interface NotificacionApi {
  id_notificacion: number;
  tipo: string;
  mensaje: string;
  leido: boolean | null;
  fecha_creacion: string;
  numero_documento: string;
}

/** Cuerpo para crear una notificación (`tipo` admite 30 caracteres). */
export interface NuevaNotificacion {
  tipo: string;
  mensaje: string;
  numero_documento: string;
  leido?: boolean;
}
