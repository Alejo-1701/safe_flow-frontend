import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';

import { ApartamentoApi, EmpresaVigilanciaApi } from '../models/admin-api.model';
import { ConfiguracionConjuntoApi, TorreApi } from '../models/conjunto.model';
import { RegistroUsuarioEntrada, RegistroUsuarioRespuesta } from '../models/registro.model';
import { AdminApiService } from './admin-api-service';
import { ConjuntoService } from './conjunto.service';

export interface CatalogosRegistro {
  empresas: EmpresaVigilanciaApi[];
  apartamentos: ApartamentoApi[];
  torres: TorreApi[];
  config: ConfiguracionConjuntoApi | null;
}

@Injectable({ providedIn: 'root' })
export class RegistroUsuarioService {
  private readonly api = inject(AdminApiService);
  private readonly conjunto = inject(ConjuntoService);

  /** Datos para llenar el formulario: empresas, apartamentos y reglas del conjunto. */
  cargarCatalogos(): Observable<CatalogosRegistro> {
    return forkJoin({
      empresas: this.api.listar<EmpresaVigilanciaApi>('personas/empresas/'),
      apartamentos: this.api.listar<ApartamentoApi>('infraestructura/apartamentos/'),
      torres: this.conjunto.listarTorres(),
      config: this.conjunto.obtenerConfiguracion(),
    });
  }

  /** Registro atómico: si algo falla en el backend, no se crea nada. */
  registrar(datos: RegistroUsuarioEntrada): Observable<RegistroUsuarioRespuesta> {
    return this.api.crear<RegistroUsuarioRespuesta>('usuarios/registro/', datos);
  }
}
