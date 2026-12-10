import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';

import {
  ApartamentoApi,
  ParqueaderoApi,
  RegistroAccesoApi,
  ResidenteApi,
  VehiculoApi,
} from '../models/admin-api.model';
import { AdminApiService } from './admin-api-service';

export interface MapaDatos {
  parqueaderos: ParqueaderoApi[];
  apartamentos: ApartamentoApi[];
  vehiculos: VehiculoApi[];
  residentes: ResidenteApi[];
  /** Registros sin salida: vehículos que están dentro del conjunto. */
  registrosActivos: RegistroAccesoApi[];
}

@Injectable({ providedIn: 'root' })
export class MapaAdminService {
  private readonly api = inject(AdminApiService);

  cargarMapa(): Observable<MapaDatos> {
    return forkJoin({
      parqueaderos: this.api.listar<ParqueaderoApi>('infraestructura/parqueaderos/'),
      apartamentos: this.api.listar<ApartamentoApi>('infraestructura/apartamentos/'),
      vehiculos: this.api.listar<VehiculoApi>('vehiculos/'),
      residentes: this.api.listar<ResidenteApi>('personas/residentes/'),
      registrosActivos: this.api.listar<RegistroAccesoApi>('accesos/registros-acceso/', {
        en_parqueadero: true,
      }),
    });
  }
}
