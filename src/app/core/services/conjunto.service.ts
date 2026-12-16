import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';

import {
  ConfiguracionConjuntoApi,
  ConfiguracionConjuntoEntrada,
  GenerarTorresEntrada,
  GenerarTorresRespuesta,
  TorreApi,
} from '../models/conjunto.model';
import { AdminApiService } from './admin-api-service';

const CONFIGURACION = 'infraestructura/configuracion/';
const TORRES = 'infraestructura/torres/';

@Injectable({ providedIn: 'root' })
export class ConjuntoService {
  private readonly api = inject(AdminApiService);

  /** `null` cuando el conjunto aún no se ha configurado (el backend responde 404). */
  obtenerConfiguracion(): Observable<ConfiguracionConjuntoApi | null> {
    return this.api.obtener<ConfiguracionConjuntoApi>(CONFIGURACION).pipe(
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse && error.status === 404 ? of(null) : throwError(() => error),
      ),
    );
  }

  /** Guarda la configuración; el backend crea las celdas que falten para los cupos. */
  guardarConfiguracion(datos: ConfiguracionConjuntoEntrada): Observable<ConfiguracionConjuntoApi> {
    return this.api.reemplazar<ConfiguracionConjuntoApi>(CONFIGURACION, datos);
  }

  listarTorres(): Observable<TorreApi[]> {
    return this.api.listar<TorreApi>(TORRES);
  }

  /** Crea las torres que falten hasta `cantidad`; no modifica las existentes. */
  generarTorres(datos: GenerarTorresEntrada): Observable<GenerarTorresRespuesta> {
    return this.api.crear<GenerarTorresRespuesta>(`${TORRES}generar/`, datos);
  }

  actualizarTorre(idTorre: number, datos: Pick<TorreApi, 'num_pisos' | 'aptos_por_piso'>): Observable<TorreApi> {
    return this.api.actualizar<TorreApi>(`${TORRES}${idTorre}/`, datos);
  }

  eliminarTorre(idTorre: number): Observable<void> {
    return this.api.eliminar(`${TORRES}${idTorre}/`);
  }
}
