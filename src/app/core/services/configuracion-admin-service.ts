import { Injectable, inject } from '@angular/core';
import { Observable, concat, forkJoin, map, of, toArray } from 'rxjs';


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
import { RegistroUsuarioEntrada } from '../models/registro.model';
import { AdminApiService } from './admin-api-service';
import { RegistroUsuarioService } from './registro-usuario.service';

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
  private readonly registro = inject(RegistroUsuarioService);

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
   * Crea persona, perfil de acceso y el registro de guarda o administrador en
   * una sola transacción del backend: si un paso falla, no queda nada creado.
   */
  registrarPersonal(datos: NuevoPersonal): Observable<void> {
    const cuerpo: RegistroUsuarioEntrada = {
      rol: datos.rol === 'GUARDA' ? 'GUARDA' : 'ADMINISTRADOR',
      num_documento: datos.numDocumento,
      tipo_documento: 'CC',
      primer_nombre: datos.primerNombre,
      segundo_nombre: datos.segundoNombre,
      primer_apellido: datos.primerApellido,
      segundo_apellido: datos.segundoApellido,
      contrasenia: datos.contrasenia,
      ...(datos.rol === 'GUARDA' ? { nit_empresa: datos.empresa?.nit ?? '' } : {}),
    };
    return this.registro.registrar(cuerpo).pipe(map(() => undefined));
  }

}
