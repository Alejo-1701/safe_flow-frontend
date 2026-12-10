import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';

import {
  ArqueoRespuestaApi,
  PagoApi,
  RecaudoApi,
  RegistroAccesoApi,
  TurnoApi,
  VehiculoApi,
} from '../models/admin-api.model';
import { AdminApiService } from './admin-api-service';

export interface RecaudosDatos {
  pagos: PagoApi[];
  recaudos: RecaudoApi[];
  turnos: TurnoApi[];
  registros: RegistroAccesoApi[];
  vehiculos: VehiculoApi[];
}

@Injectable({ providedIn: 'root' })
export class RecaudosAdminService {
  private readonly api = inject(AdminApiService);

  cargarRecaudos(): Observable<RecaudosDatos> {
    return forkJoin({
      pagos: this.api.listar<PagoApi>('financiero/pagos/'),
      recaudos: this.api.listar<RecaudoApi>('financiero/recaudos/'),
      turnos: this.api.listar<TurnoApi>('accesos/turnos/'),
      registros: this.api.listar<RegistroAccesoApi>('accesos/registros-acceso/'),
      vehiculos: this.api.listar<VehiculoApi>('vehiculos/'),
    });
  }

  /**
   * `POST /financiero/pagos/arqueo-turno/`: el backend suma los pagos en
   * efectivo del turno, los compara con el recaudo físico y deja el turno en
   * "Cuadrado" o "Descuadre detectado".
   */
  conciliarArqueo(idTurno: number, recaudoFisico: number, observaciones?: string): Observable<ArqueoRespuestaApi> {
    return this.api.crear<ArqueoRespuestaApi>('financiero/pagos/arqueo-turno/', {
      id_turno: idTurno,
      recaudo_fisico: recaudoFisico.toFixed(2),
      ...(observaciones ? { observaciones } : {}),
    });
  }
}
