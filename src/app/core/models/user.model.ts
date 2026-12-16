/** Credenciales que espera el endpoint `POST /api/usuarios/login/`. */
export interface LoginRequest {
  num_documento: string;
  contrasenia: string;
}

/** Respuesta del backend al iniciar sesión. */
export interface LoginResponse {
  access: string;
  refresh: string;
  num_documento: string;
  nombre_completo: string;
  /** Rol tal como está almacenado en la base (ej. `Guarda`, `Propietario`). */
  rol: string;
  /** Rol equivalente usado por los permisos del backend (ej. `Guardia`, `Residente`). */
  rol_normalizado?: string;
  /** `true` si la persona vive en un apartamento (tiene fila en `residente`). */
  es_residente?: boolean;
  residencia?: Residencia | null;
}

/** Apartamento donde vive el usuario. */
export interface Residencia {
  id_apartamento: number;
  torre: string;
  numero_apto: string;
}

/** Sesión que se conserva en el navegador mientras el usuario está autenticado. */
export interface SessionUser {
  numDocumento: string;
  nombreCompleto: string;
  rol: string;
  rolNormalizado: string;
  /** Un propietario puede, además, vivir en uno de sus apartamentos. */
  esResidente: boolean;
  residencia: Residencia | null;
  accessToken: string;
  refreshToken: string;
}

/**
 * Portal al que se dirige cada rol de la base de datos.
 *
 * Se usan los roles reales (`Administrador`, `Guarda`, `Residente`,
 * `Propietario`). `Guardia` se acepta como alias de `Guarda`.
 * `Visitante` y roles auxiliares no tienen portal propio.
 */
const PORTAL_POR_ROL: Record<string, string> = {
  administrador: '/admin/dashboard',
  guarda: '/guardia',
  guardia: '/guardia',
  residente: '/residente',
  propietario: '/propietario',
};

/** Normaliza un rol para compararlo sin importar mayúsculas ni tildes. */
export function normalizarRol(rol: string): string {
  return (rol ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Devuelve la ruta del portal del rol o `null` si no tiene uno habilitado. */
export function portalParaRol(rol: string): string | null {
  return PORTAL_POR_ROL[normalizarRol(rol)] ?? null;
}

/** Nombre del rol que se muestra en la interfaz. */
export function rolVisible(rol: string): string {
  return normalizarRol(rol) === 'guarda' ? 'Guardia' : rol;
}
