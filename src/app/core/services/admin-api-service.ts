import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, catchError, concat, expand, map, of, reduce, toArray } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApartamentoApi, Paginado, PersonaApi } from '../models/admin-api.model';

/** Tamaño de página máximo que acepta el backend (`config/pagination.py`). */
const TAMANIO_PAGINA = 100;

type ParametrosConsulta = Record<string, string | number | boolean>;

/**
 * Cliente HTTP común de los services del portal de administración.
 *
 * - El token JWT lo agrega `authInterceptor`; aquí no se arman cabeceras.
 * - `listar()` recorre todas las páginas: el backend devuelve como máximo
 *   100 registros por página y sin esto los demás se perdían.
 * - Los errores NO se ocultan: se propagan para que la pantalla muestre el
 *   estado de error en vez de una tabla vacía engañosa.
 */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  /** GET de una colección completa, siguiendo `next` hasta la última página. */
  listar<T>(ruta: string, parametros: ParametrosConsulta = {}): Observable<T[]> {
    const pedirPagina = (pagina: number) =>
      this.http.get<Paginado<T> | T[]>(this.url(ruta), {
        params: new HttpParams({
          fromObject: { ...parametros, page_size: TAMANIO_PAGINA, page: pagina },
        }),
      });

    return pedirPagina(1).pipe(
      // `indice` cuenta las páginas ya recibidas: tras la 1 se pide la 2, etc.
      expand((respuesta, indice) =>
        !Array.isArray(respuesta) && respuesta.next ? pedirPagina(indice + 2) : EMPTY,
      ),
      map((respuesta) => (Array.isArray(respuesta) ? respuesta : respuesta.results)),
      reduce((acumulado, pagina) => acumulado.concat(pagina), [] as T[]),
    );
  }

  /** GET de un recurso o de una acción que responde un arreglo sin paginar. */
  obtener<T>(ruta: string): Observable<T> {
    return this.http.get<T>(this.url(ruta));
  }

  crear<T>(ruta: string, cuerpo: unknown): Observable<T> {
    return this.http.post<T>(this.url(ruta), cuerpo);
  }

  /** PUT: reemplaza el recurso completo (por ejemplo, la configuración del conjunto). */
  reemplazar<T>(ruta: string, cuerpo: unknown): Observable<T> {
    return this.http.put<T>(this.url(ruta), cuerpo);
  }

  /** PATCH: actualización parcial, solo con los campos enviados. */
  actualizar<T>(ruta: string, cuerpo: unknown): Observable<T> {
    return this.http.patch<T>(this.url(ruta), cuerpo);
  }

  eliminar(ruta: string): Observable<void> {
    return this.http.delete<void>(this.url(ruta));
  }

  /**
   * Deshace un registro de varios pasos: elimina las rutas en orden inverso
   * al de creación. Los fallos de esta limpieza se ignoran para no ocultar
   * el error original, que es el que se muestra al usuario.
   */
  revertirCreaciones(rutas: string[]): Observable<unknown> {
    if (rutas.length === 0) return of(null);
    const borrados = [...rutas].reverse().map((ruta) => this.eliminar(ruta).pipe(catchError(() => of(null))));
    return concat(...borrados).pipe(toArray());
  }

  private url(ruta: string): string {
    return `${this.baseUrl}/${ruta.replace(/^\/+/, '')}`;
  }
}

// ===========================================================================
// Utilidades de presentación compartidas por las pantallas de administración
// ===========================================================================

/** Fecha local de hoy en formato ISO `AAAA-MM-DD` (la que usa el backend). */
export function fechaHoyIso(): string {
  return aIsoLocal(new Date());
}

/** Suma (o resta, con negativo) días a una fecha ISO y devuelve otra fecha ISO. */
export function sumarDiasIso(fechaIso: string, dias: number): string {
  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  return aIsoLocal(new Date(anio, mes - 1, dia + dias));
}

function aIsoLocal(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** Días completos transcurridos entre una fecha ISO y hoy. */
export function diasDesde(fechaIso: string): number {
  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  const inicio = new Date(anio, mes - 1, dia).getTime();
  const hoy = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
  return Math.max(0, Math.round((hoy - inicio) / 86_400_000));
}

/** `14:45:00` → `14:45`. */
export function horaCorta(hora: string | null | undefined): string {
  return hora ? hora.substring(0, 5) : '--:--';
}

/** Nombre con todas sus partes, omitiendo las vacías. */
export function nombreCompleto(persona: PersonaApi | undefined | null): string {
  if (!persona) return '';
  return [persona.primer_nombre, persona.segundo_nombre, persona.primer_apellido, persona.segundo_apellido]
    .filter(Boolean)
    .join(' ');
}

/** Primer nombre y primer apellido. */
export function nombreCorto(persona: PersonaApi | undefined | null): string {
  if (!persona) return '';
  return `${persona.primer_nombre} ${persona.primer_apellido}`.trim();
}

/** "Laura Gómez Díaz" → "LG". */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '--';
  if (partes.length === 1) return partes[0].substring(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

/** "Torre A - Apto 401". */
export function etiquetaApartamento(apto: Pick<ApartamentoApi, 'torre' | 'numero_apto'>): string {
  return `Torre ${apto.torre} - Apto ${apto.numero_apto}`;
}

const FORMATO_COP = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

/** 45000 → "$ 45.000". */
export function formatearCOP(valor: number): string {
  return FORMATO_COP.format(Number.isFinite(valor) ? valor : 0);
}

/** Convierte los montos que Django envía como texto ("45000.00"). */
export function aNumero(valor: string | number | null | undefined): number {
  const numero = Number(valor ?? 0);
  return Number.isFinite(numero) ? numero : 0;
}

// ---------------------------------------------------------------------------
// Validaciones de formularios (coinciden con los límites de los modelos Django)
// ---------------------------------------------------------------------------

/** `personas.num_documento`: hasta 10 caracteres; se exigen solo dígitos. */
export function documentoValido(valor: string): boolean {
  return /^\d{5,10}$/.test(valor.trim());
}

/** `persona_telefonos.telefono`: hasta 15 caracteres. */
export function telefonoValido(valor: string): boolean {
  return /^\+?\d{7,14}$/.test(valor.trim());
}

/** `persona_correo.email`: hasta 250 caracteres. */
export function emailValido(valor: string): boolean {
  const email = valor.trim();
  return email.length <= 250 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Traduce un error HTTP de DRF a un mensaje legible para el usuario.
 * DRF responde `{detail}`, `{campo: [mensajes]}` o `[mensajes]`.
 */
export function mensajeDeError(error: unknown, contexto = 'No se pudo completar la operación'): string {
  if (!(error instanceof HttpErrorResponse)) {
    return `${contexto}.`;
  }

  if (error.status === 0) {
    return 'No hay conexión con el servidor. Verifique que el backend esté en ejecución.';
  }
  if (error.status === 401) return 'Su sesión expiró. Inicie sesión nuevamente.';
  if (error.status === 403) return 'No tiene permisos para realizar esta acción.';

  const detalle = extraerDetalle(error.error);
  if (detalle) return `${contexto}: ${detalle}`;

  if (error.status === 404) return `${contexto}: el registro no existe.`;
  if (error.status === 409) return `${contexto}: el registro tiene datos asociados.`;
  if (error.status >= 500) return `${contexto}: error interno del servidor.`;
  return `${contexto}.`;
}

/**
 * Nombre legible de los campos que el backend devuelve en sus errores.
 * El mensaje conserva el campo porque los textos genéricos de DRF
 * ("Este campo es requerido.") no dicen a qué dato se refieren.
 */
const ETIQUETAS_CAMPO: Record<string, string> = {
  num_documento: 'Documento',
  numero_documento: 'Documento',
  doc_persona: 'Documento',
  doc_propietario: 'Propietario',
  tipo_documento: 'Tipo de documento',
  primer_nombre: 'Primer nombre',
  segundo_nombre: 'Segundo nombre',
  primer_apellido: 'Primer apellido',
  segundo_apellido: 'Segundo apellido',
  telefono: 'Teléfono',
  email: 'Correo',
  contrasenia: 'Contraseña',
  rol: 'Rol',
  nit_empresa: 'Empresa',
  id_apartamento: 'Apartamento',
  apartamentos: 'Apartamentos',
  torre: 'Torre',
  numero_apto: 'Número de apartamento',
  nombre: 'Nombre',
  num_pisos: 'Pisos por torre',
  aptos_por_piso: 'Apartamentos por piso',
  cantidad: 'Número de torres',
  nombre_conjunto: 'Nombre del conjunto',
  nomenclatura_torre: 'Nomenclatura de torres',
  formato_apto: 'Formato de apartamento',
  digitos_unidad: 'Dígitos de la unidad',
  cupos_carro: 'Cupos de carro',
  cupos_moto: 'Cupos de moto',
  placa: 'Placa',
};

/** `num_pisos` → "Pisos por torre"; si no está en el mapa, `fecha_ingreso` → "Fecha ingreso". */
export function etiquetaCampo(campo: string): string {
  const conocida = ETIQUETAS_CAMPO[campo];
  if (conocida) return conocida;
  const texto = campo.replace(/_/g, ' ').trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function extraerDetalle(cuerpo: unknown): string {
  if (!cuerpo) return '';
  if (typeof cuerpo === 'string') return cuerpo.length < 200 ? cuerpo : '';
  if (Array.isArray(cuerpo)) return cuerpo.map(String).join(' ');
  if (typeof cuerpo === 'object') {
    const registro = cuerpo as Record<string, unknown>;
    if (typeof registro['detail'] === 'string') return registro['detail'];
    return Object.entries(registro)
      .map(([campo, valor]) => {
        const mensajes = Array.isArray(valor) ? valor.join(' ') : String(valor);
        return campo === 'non_field_errors' ? mensajes : `${etiquetaCampo(campo)}: ${mensajes}`;
      })
      .join(' | ');
  }
  return '';
}

/**
 * Descarga un CSV que Excel abre directamente (separador `;` y BOM UTF-8
 * para que respete tildes y eñes).
 */
export function descargarCsv(
  nombreArchivo: string,
  encabezados: string[],
  filas: (string | number | null | undefined)[][],
): void {
  const escapar = (valor: string | number | null | undefined) => {
    const texto = String(valor ?? '');
    return /[";\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };

  const contenido = [encabezados, ...filas].map((fila) => fila.map(escapar).join(';')).join('\r\n');
  const blob = new Blob([`﻿${contenido}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `${nombreArchivo}_${fechaHoyIso()}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}
