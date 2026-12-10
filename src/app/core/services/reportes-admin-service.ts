import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';

import {
  ApartamentoApi,
  IncidenteApi,
  NotificacionApi,
  NuevaNotificacion,
  PersonaApi,
  PersonaTelefonoApi,
  ResidenteApi,
} from '../models/admin-api.model';
import { AdminApiService } from './admin-api-service';

export interface ReportesDatos {
  incidentes: IncidenteApi[];
  personas: PersonaApi[];
  residentes: ResidenteApi[];
  apartamentos: ApartamentoApi[];
  telefonos: PersonaTelefonoApi[];
}

@Injectable({ providedIn: 'root' })
export class ReportesAdminService {
  private readonly api = inject(AdminApiService);

  cargarReportes(): Observable<ReportesDatos> {
    return forkJoin({
      incidentes: this.api.listar<IncidenteApi>('novedades/incidentes/'),
      personas: this.api.listar<PersonaApi>('personas/personas/'),
      residentes: this.api.listar<ResidenteApi>('personas/residentes/'),
      apartamentos: this.api.listar<ApartamentoApi>('infraestructura/apartamentos/'),
      telefonos: this.api.listar<PersonaTelefonoApi>('personas/telefonos/'),
    });
  }

  /** La citación queda como notificación para el destinatario en SafeFlow. */
  enviarCitacion(notificacion: NuevaNotificacion): Observable<NotificacionApi> {
    return this.api.crear<NotificacionApi>('comun/notificaciones/', { leido: false, ...notificacion });
  }
}
