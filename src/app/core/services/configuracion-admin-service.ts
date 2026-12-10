import { Injectable, inject } from '@angular/core';
import { Observable, catchError, concat, forkJoin, map, of, switchMap, tap, throwError, toArray } from 'rxjs';


import {
  AdministradorApi,
  AsambleaApi,
  EmpresaVigilanciaApi,
  GuardiaSeguridadApi,
  NotificacionApi,
  PerfilApi,
  PersonaApi,
  RolApi,
  TarifaApi,
  TurnoApi,
} from '../models/admin-api.model';
import { AdminApiService, fechaHoyIso } from './admin-api-service';

export interface ConfiguracionDatos {
  tarifas: TarifaApi[];
  asambleas: AsambleaApi[];
  roles: RolApi[];
  personas: PersonaApi[];
  perfiles: PerfilApi[];
  empresas: EmpresaVigilanciaApi[];
  guardias: GuardiaSeguridadApi[];
  administradores: AdministradorApi[];
  notificaciones: NotificacionApi[];
  turnos: TurnoApi[];
}

export interface NuevoPersonal {
  numDocumento: string;
  primerNombre: string;
  segundoNombre: string;
  primerApellido: string;
  segundoApellido: string;
  rol: 'GUARDA' | 'ADMIN';
  idRol: number;
  contrasenia: string;
  /** Solo para guardas. */
  empresa?: EmpresaVigilanciaApi;
}

@Injectable({ providedIn: 'root' })
export class ConfiguracionAdminService {
  private readonly api = inject(AdminApiService);

  cargarConfiguracion(): Observable<ConfiguracionDatos> {
    return forkJoin({
      tarifas: this.api.listar<TarifaApi>('financiero/tarifas/'),
      asambleas: this.api.listar<AsambleaApi>('infraestructura/asambleas/'),
      roles: this.api.listar<RolApi>('personas/roles/'),
      personas: this.api.listar<PersonaApi>('personas/personas/'),
      perfiles: this.api.listar<PerfilApi>('usuarios/perfiles/'),
      empresas: this.api.listar<EmpresaVigilanciaApi>('personas/empresas/'),
      guardias: this.api.listar<GuardiaSeguridadApi>('personas/guardias/'),
      administradores: this.api.listar<AdministradorApi>('personas/administradores/'),
      notificaciones: this.api.listar<NotificacionApi>('comun/notificaciones/'),
      turnos: this.api.listar<TurnoApi>('accesos/turnos/'),
    });
  }

  /** Guarda el valor por minuto de cada tarifa modificada, una tras otra. */
  actualizarTarifas(cambios: { idTarifa: number; valorMinuto: number }[]): Observable<void> {
    if (cambios.length === 0) return of(undefined);
    const pasos = cambios.map((c) =>
      this.api.actualizar(`financiero/tarifas/${c.idTarifa}/`, { valor_minuto: c.valorMinuto.toFixed(2) }),
    );
    return concat(...pasos).pipe(toArray(), map(() => undefined));
  }

  cambiarEstadoPerfil(docPersona: string, activo: boolean): Observable<PerfilApi> {
    return this.api.actualizar<PerfilApi>(`usuarios/perfiles/${docPersona}/`, { estado_perfil: activo });
  }

  /**
   * Crea persona, perfil de acceso y el registro de guarda o administrador.
   * Si un paso falla (por ejemplo, contraseña débil), elimina lo creado.
   */
  registrarPersonal(datos: NuevoPersonal): Observable<void> {
    const doc = datos.numDocumento;
    const creados: string[] = [];

    const persona: PersonaApi = {
      num_documento: doc,
      tipo_documento: 'CC',
      primer_nombre: datos.primerNombre,
      segundo_nombre: datos.segundoNombre || null,
      primer_apellido: datos.primerApellido,
      segundo_apellido: datos.segundoApellido,
      id_rol: datos.idRol,
      nit_empresa: datos.rol === 'GUARDA' ? (datos.empresa?.nit ?? null) : null,
    };

    const registroRol$ =
      datos.rol === 'GUARDA'
        ? this.api.crear('personas/guardias/', {
            numero_documento: doc,
            empresa: datos.empresa?.nombre_empresa ?? '',
          })
        : this.api.crear('personas/administradores/', {
            numero_documento: doc,
            rol: 'Administrador',
            inicio_gestion: fechaHoyIso(),
            fin_gestion: null,
          });

    return this.api.crear('personas/personas/', persona).pipe(
      tap(() => creados.push(`personas/personas/${doc}/`)),
      switchMap(() =>
        this.api.crear('usuarios/perfiles/', {
          doc_persona: doc,
          contrasenia: datos.contrasenia,
          estado_perfil: true,
        }),
      ),
      tap(() => creados.push(`usuarios/perfiles/${doc}/`)),
      switchMap(() => registroRol$),
      map(() => undefined),
      catchError((error) => this.api.revertirCreaciones(creados).pipe(switchMap(() => throwError(() => error)))),
    );
  }
}
