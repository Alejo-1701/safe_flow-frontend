import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import {
  ApartamentoApi,
  EstadoSolicitudApi,
  ParqueaderoApi,
  PersonaApi,
  PersonaTelefonoApi,
  ResidenteApi,
  SolicitudApi,
  VehiculoApi,
} from '../models/admin-api.model';
import { AdminApiService } from './admin-api-service';

export interface SolicitudesDatos {
  solicitudes: SolicitudApi[];
  parqueaderos: ParqueaderoApi[];
  apartamentos: ApartamentoApi[];
  residentes: ResidenteApi[];
  personas: PersonaApi[];
  vehiculos: VehiculoApi[];
  telefonos: PersonaTelefonoApi[];
}

export interface Asignacion {
  idSolicitud: number;
  idParqueadero: string;
  idApartamento: number;
  docResidente: string;
}

@Injectable({ providedIn: 'root' })
export class SolicitudesAdminService {
  private readonly api = inject(AdminApiService);

  cargarSolicitudes(): Observable<SolicitudesDatos> {
    return forkJoin({
      solicitudes: this.api.listar<SolicitudApi>('novedades/solicitudes/'),
      parqueaderos: this.api.listar<ParqueaderoApi>('infraestructura/parqueaderos/'),
      apartamentos: this.api.listar<ApartamentoApi>('infraestructura/apartamentos/'),
      residentes: this.api.listar<ResidenteApi>('personas/residentes/'),
      personas: this.api.listar<PersonaApi>('personas/personas/'),
      vehiculos: this.api.listar<VehiculoApi>('vehiculos/'),
      telefonos: this.api.listar<PersonaTelefonoApi>('personas/telefonos/'),
    });
  }

  /**
   * Asigna la celda al apartamento del solicitante y aprueba la solicitud.
   * Primero la celda: si falla, la solicitud sigue pendiente. La notificación
   * al residente es informativa y no revierte la asignación si falla.
   *
   * @returns `true` si también se pudo notificar al residente.
   */
  asignarCelda(asignacion: Asignacion): Observable<boolean> {
    const { idSolicitud, idParqueadero, idApartamento, docResidente } = asignacion;

    return this.api
      .actualizar(`infraestructura/parqueaderos/${encodeURIComponent(idParqueadero)}/`, {
        id_apto_asignado: idApartamento,
      })
      .pipe(
        switchMap(() => this.cambiarEstado(idSolicitud, 'Aprobada')),
        switchMap(() =>
          this.notificar(
            docResidente,
            'Solicitud',
            `Su solicitud #${idSolicitud} fue aprobada. Se le asignó la celda ${idParqueadero}.`,
          ),
        ),
      );
  }

  /** @returns `true` si también se pudo notificar al residente. */
  rechazar(idSolicitud: number, docResidente: string): Observable<boolean> {
    return this.cambiarEstado(idSolicitud, 'Rechazada').pipe(
      switchMap(() =>
        this.notificar(docResidente, 'Solicitud', `Su solicitud #${idSolicitud} fue rechazada por la administración.`),
      ),
    );
  }

  private cambiarEstado(idSolicitud: number, estado: EstadoSolicitudApi): Observable<SolicitudApi> {
    return this.api.actualizar<SolicitudApi>(`novedades/solicitudes/${idSolicitud}/cambiar-estado/`, {
      estado_solicitud: estado,
    });
  }

  private notificar(doc: string, tipo: string, mensaje: string): Observable<boolean> {
    return this.api
      .crear('comun/notificaciones/', { numero_documento: doc, tipo, mensaje, leido: false })
      .pipe(
        map(() => true),
        catchError(() => of(false)),
      );
  }
}
