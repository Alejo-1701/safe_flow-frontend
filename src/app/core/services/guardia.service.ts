import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  ArqueoRequest,
  ArqueoResultado,
  AutorizacionVisita,
  fechaLocalISO,
  Incidente,
  IngresoResultado,
  PaginatedResponse,
  Pago,
  Parqueadero,
  RegistroAcceso,
  Turno,
} from '../models/guardia.model';
import { AuthService } from './auth.service';

type Parametros = Record<string, string | number | boolean | null | undefined>;

/**
 * Acceso a los endpoints que consume el panel de guardia.
 *
 * Los listados de DRF vienen paginados; todos los métodos los desenvuelven en
 * un arreglo para que los componentes no repitan esa lógica.
 */
@Injectable({ providedIn: 'root' })
export class GuardiaService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly base = environment.apiBaseUrl;

  private listar<T>(recurso: string, params: Parametros = {}): Observable<T[]> {
    let httpParams = new HttpParams().set('page_size', '100');

    for (const [clave, valor] of Object.entries(params)) {
      if (valor !== null && valor !== undefined && valor !== '') {
        httpParams = httpParams.set(clave, String(valor));
      }
    }

    return this.http
      .get<T[] | PaginatedResponse<T>>(`${this.base}${recurso}`, { params: httpParams })
      .pipe(map((respuesta) => (Array.isArray(respuesta) ? respuesta : (respuesta.results ?? []))));
  }

  turnos(params: {
    fecha_turno?: string;
    num_documento_guardia?: string;
    estado?: string;
  } = {}): Observable<Turno[]> {
    return this.listar<Turno>('/accesos/turnos/', params);
  }

  /** Turno abierto de hoy para el guardia autenticado (o el más reciente). */
  turnoAbiertoActual(): Observable<Turno | null> {
    const sesion = this.authService.session();
    return this.turnos({
      fecha_turno: fechaLocalISO(),
      num_documento_guardia: sesion?.numDocumento,
    }).pipe(
      map((turnos) => turnos.find((turno) => turno.estado.toLowerCase() === 'abierto') ?? null),
    );
  }

  /** Abre un turno para el guardia autenticado. */
  abrirTurno(payload: {
    num_documento_guardia: string;
    fecha_turno: string;
    hora_inicio: string;
    hora_fin: string;
    estado: string;
    recaudo_fisico: string;
    observaciones?: string;
  }): Observable<Turno> {
    return this.http.post<Turno>(`${this.base}/accesos/turnos/`, payload);
  }

  registrosAcceso(params: {
    placa?: string;
    id_turno?: number;
    fecha_entrada?: string;
    en_parqueadero?: boolean;
  } = {}): Observable<RegistroAcceso[]> {
    return this.listar<RegistroAcceso>('/accesos/registros-acceso/', params);
  }

  ingreso(placa: string, idTurno: number): Observable<IngresoResultado> {
    return this.http.post<IngresoResultado>(`${this.base}/accesos/registros-acceso/ingreso/`, {
      placa: placa.trim().toUpperCase(),
      id_turno: idTurno,
    });
  }

  salida(idRegistro: number): Observable<RegistroAcceso> {
    return this.http.post<RegistroAcceso>(
      `${this.base}/accesos/registros-acceso/${idRegistro}/salida/`,
      {},
    );
  }

  autorizaciones(params: {
    fecha_programada?: string;
    doc_residente?: string;
    doc_visitante?: string;
    placa_vehiculo?: string;
  } = {}): Observable<AutorizacionVisita[]> {
    return this.listar<AutorizacionVisita>('/visitas/autorizaciones/', params);
  }

  parqueaderos(): Observable<Parqueadero[]> {
    return this.listar<Parqueadero>('/infraestructura/parqueaderos/');
  }

  pagos(params: {
    id_turno?: number;
    fecha_caja?: string;
    metodo_pago?: string;
    id_registro?: number;
  } = {}): Observable<Pago[]> {
    return this.listar<Pago>('/financiero/pagos/', params);
  }

  arqueoTurno(payload: ArqueoRequest): Observable<ArqueoResultado> {
    return this.http.post<ArqueoResultado>(
      `${this.base}/financiero/pagos/arqueo-turno/`,
      payload,
    );
  }

  incidentes(): Observable<Incidente[]> {
    return this.listar<Incidente>('/novedades/incidentes/');
  }
}
