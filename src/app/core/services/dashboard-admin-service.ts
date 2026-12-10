import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';

import {
  AutorizacionVisitaApi,
  IncidenteApi,
  PagoApi,
  ParqueaderoApi,
  RegistroAccesoApi,
  SolicitudApi,
} from '../models/admin-api.model';
import { AdminApiService } from './admin-api-service';
import { DirectorioResidentes, ResidentesAdminService } from './residentes-admin-service';

export interface DashboardDatos {
  directorio: DirectorioResidentes;
  parqueaderos: ParqueaderoApi[];
  registros: RegistroAccesoApi[];
  visitasHoy: AutorizacionVisitaApi[];
  pagos: PagoApi[];
  incidentes: IncidenteApi[];
  solicitudes: SolicitudApi[];
}

/**
 * Datos del dashboard de administración. Registrar y editar residentes se
 * delega en `ResidentesAdminService` para no duplicar esa lógica.
 */
@Injectable({ providedIn: 'root' })
export class DashboardAdminService {
  private readonly api = inject(AdminApiService);
  private readonly residentes = inject(ResidentesAdminService);

  cargarDashboard(fechaHoyIso: string): Observable<DashboardDatos> {
    return forkJoin({
      directorio: this.residentes.cargarDirectorio(),
      parqueaderos: this.api.listar<ParqueaderoApi>('infraestructura/parqueaderos/'),
      registros: this.api.listar<RegistroAccesoApi>('accesos/registros-acceso/'),
      visitasHoy: this.api.listar<AutorizacionVisitaApi>('visitas/autorizaciones/', {
        fecha_programada: fechaHoyIso,
      }),
      pagos: this.api.listar<PagoApi>('financiero/pagos/'),
      incidentes: this.api.listar<IncidenteApi>('novedades/incidentes/'),
      solicitudes: this.api.listar<SolicitudApi>('novedades/solicitudes/'),
    });
  }
}
