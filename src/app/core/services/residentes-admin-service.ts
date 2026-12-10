import { Injectable, inject } from '@angular/core';
import { Observable, catchError, concat, forkJoin, map, of, switchMap, tap, throwError, toArray } from 'rxjs';

import {
  ApartamentoApi,
  PerfilApi,
  PersonaApi,
  PersonaCorreoApi,
  PersonaTelefonoApi,
  ResidenteApi,
  RolApi,
  VehiculoApi,
} from '../models/admin-api.model';
import { AdminApiService, nombreCompleto } from './admin-api-service';

/** Residente con todos sus datos relacionados, listo para mostrarse. */
export interface ResidenteDirectorio {
  documento: string;
  persona: PersonaApi | undefined;
  nombre: string;
  apartamento: ApartamentoApi | undefined;
  /** Primer teléfono registrado o cadena vacía. */
  telefono: string;
  /** Primer correo registrado o cadena vacía. */
  email: string;
  placas: string[];
  /** `null` cuando la persona no tiene perfil de acceso al sistema. */
  perfilActivo: boolean | null;
}

export interface DirectorioResidentes {
  residentes: ResidenteDirectorio[];
  apartamentos: ApartamentoApi[];
  vehiculos: VehiculoApi[];
  roles: RolApi[];
}

export interface NuevoResidente {
  tipoDocumento: string;
  numDocumento: string;
  primerNombre: string;
  segundoNombre: string;
  primerApellido: string;
  segundoApellido: string;
  email: string;
  telefono: string;
  idApartamento: number;
  idRolResidente: number;
}

/** Cambio de un contacto: se crea el nuevo y luego se elimina el anterior. */
export interface CambioContacto {
  anterior: string;
  nuevo: string;
}

export interface CambiosResidente {
  documento: string;
  persona?: Pick<PersonaApi, 'primer_nombre' | 'segundo_nombre' | 'primer_apellido' | 'segundo_apellido'>;
  idApartamento?: number;
  correo?: CambioContacto;
  telefono?: CambioContacto;
  perfilActivo?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ResidentesAdminService {
  private readonly api = inject(AdminApiService);

  /** Carga residentes con su persona, unidad, contactos, vehículos y perfil. */
  cargarDirectorio(): Observable<DirectorioResidentes> {
    return forkJoin({
      residentes: this.api.listar<ResidenteApi>('personas/residentes/'),
      personas: this.api.listar<PersonaApi>('personas/personas/'),
      apartamentos: this.api.listar<ApartamentoApi>('infraestructura/apartamentos/'),
      vehiculos: this.api.listar<VehiculoApi>('vehiculos/'),
      telefonos: this.api.listar<PersonaTelefonoApi>('personas/telefonos/'),
      correos: this.api.listar<PersonaCorreoApi>('personas/correos/'),
      perfiles: this.api.listar<PerfilApi>('usuarios/perfiles/'),
      roles: this.api.listar<RolApi>('personas/roles/'),
    }).pipe(
      map((datos) => {
        const personas = new Map(datos.personas.map((p) => [p.num_documento, p]));
        const apartamentos = new Map(datos.apartamentos.map((a) => [a.id_apartamento, a]));
        const perfiles = new Map(datos.perfiles.map((p) => [p.doc_persona, p.estado_perfil]));
        const telefonos = primeroPorDocumento(datos.telefonos, (t) => t.telefono);
        const correos = primeroPorDocumento(datos.correos, (c) => c.email);

        const placas = new Map<string, string[]>();
        for (const vehiculo of datos.vehiculos) {
          const lista = placas.get(vehiculo.doc_propietario) ?? [];
          lista.push(vehiculo.placa.toUpperCase());
          placas.set(vehiculo.doc_propietario, lista);
        }

        const residentes = datos.residentes.map((r): ResidenteDirectorio => {
          const persona = personas.get(r.numero_documento);
          return {
            documento: r.numero_documento,
            persona,
            nombre: nombreCompleto(persona) || `Documento ${r.numero_documento}`,
            apartamento: apartamentos.get(r.id_apartamento),
            telefono: telefonos.get(r.numero_documento) ?? '',
            email: correos.get(r.numero_documento) ?? '',
            placas: placas.get(r.numero_documento) ?? [],
            perfilActivo: perfiles.has(r.numero_documento)
              ? perfiles.get(r.numero_documento) === true
              : null,
          };
        });

        residentes.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

        return {
          residentes,
          apartamentos: [...datos.apartamentos].sort(compararApartamentos),
          vehiculos: datos.vehiculos,
          roles: datos.roles,
        };
      }),
    );
  }

  /**
   * Crea persona, residente, correo y teléfono. Si un paso falla, elimina lo
   * que alcanzó a crear para no dejar registros a medias.
   */
  registrarResidente(datos: NuevoResidente): Observable<void> {
    const doc = datos.numDocumento;
    const creados: string[] = [];

    const persona: PersonaApi = {
      num_documento: doc,
      tipo_documento: datos.tipoDocumento,
      primer_nombre: datos.primerNombre,
      segundo_nombre: datos.segundoNombre || null,
      primer_apellido: datos.primerApellido,
      segundo_apellido: datos.segundoApellido,
      id_rol: datos.idRolResidente,
      nit_empresa: null,
    };

    return this.api.crear('personas/personas/', persona).pipe(
      tap(() => creados.push(`personas/personas/${doc}/`)),
      switchMap(() =>
        this.api.crear('personas/residentes/', { numero_documento: doc, id_apartamento: datos.idApartamento }),
      ),
      tap(() => creados.push(`personas/residentes/${doc}/`)),
      switchMap(() => (datos.email ? this.crearCorreo(doc, datos.email) : of(null))),
      tap(() => datos.email && creados.push(rutaCorreo(doc, datos.email))),
      switchMap(() => (datos.telefono ? this.crearTelefono(doc, datos.telefono) : of(null))),
      map(() => undefined),
      catchError((error) => this.api.revertirCreaciones(creados).pipe(switchMap(() => throwError(() => error)))),
    );
  }

  /** Aplica los cambios en orden; se detiene en el primero que falle. */
  actualizarResidente(cambios: CambiosResidente): Observable<void> {
    const doc = cambios.documento;
    const pasos: Observable<unknown>[] = [];

    if (cambios.persona) {
      pasos.push(this.api.actualizar(`personas/personas/${doc}/`, cambios.persona));
    }
    if (cambios.idApartamento !== undefined) {
      pasos.push(this.api.actualizar(`personas/residentes/${doc}/`, { id_apartamento: cambios.idApartamento }));
    }
    if (cambios.correo) {
      pasos.push(
        this.reemplazarContacto(cambios.correo, (v) => this.crearCorreo(doc, v), (v) => rutaCorreo(doc, v)),
      );
    }
    if (cambios.telefono) {
      pasos.push(
        this.reemplazarContacto(cambios.telefono, (v) => this.crearTelefono(doc, v), (v) => rutaTelefono(doc, v)),
      );
    }
    if (cambios.perfilActivo !== undefined) {
      pasos.push(this.api.actualizar(`usuarios/perfiles/${doc}/`, { estado_perfil: cambios.perfilActivo }));
    }

    return pasos.length === 0 ? of(undefined) : concat(...pasos).pipe(toArray(), map(() => undefined));
  }

  private crearCorreo(doc: string, email: string): Observable<unknown> {
    return this.api.crear('personas/correos/', { doc_persona: doc, email });
  }

  private crearTelefono(doc: string, telefono: string): Observable<unknown> {
    return this.api.crear('personas/telefonos/', { doc_persona: doc, telefono });
  }

  /**
   * El backend no permite editar un contacto (su identidad es la pareja
   * documento + valor): primero se crea el nuevo y después se elimina el
   * anterior, así un fallo nunca deja a la persona sin contacto.
   */
  private reemplazarContacto(
    cambio: CambioContacto,
    crear: (valor: string) => Observable<unknown>,
    ruta: (valor: string) => string,
  ): Observable<unknown> {
    const { anterior, nuevo } = cambio;
    if (anterior === nuevo) return of(null);

    const crearNuevo$ = nuevo ? crear(nuevo) : of(null);
    const borrarAnterior$ = anterior ? this.api.eliminar(ruta(anterior)) : of(null);
    return crearNuevo$.pipe(switchMap(() => borrarAnterior$));
  }
}

function rutaCorreo(doc: string, email: string): string {
  return `personas/correos/${doc}/${encodeURIComponent(email)}/`;
}

function rutaTelefono(doc: string, telefono: string): string {
  return `personas/telefonos/${doc}/${encodeURIComponent(telefono)}/`;
}

function primeroPorDocumento<T extends { doc_persona: string }>(
  registros: T[],
  valor: (registro: T) => string,
): Map<string, string> {
  const resultado = new Map<string, string>();
  for (const registro of registros) {
    if (!resultado.has(registro.doc_persona)) {
      resultado.set(registro.doc_persona, valor(registro));
    }
  }
  return resultado;
}

/** Orden natural: Torre A-101, A-102, ..., B-101. */
export function compararApartamentos(a: ApartamentoApi, b: ApartamentoApi): number {
  return (
    a.torre.localeCompare(b.torre, 'es', { numeric: true }) ||
    a.numero_apto.localeCompare(b.numero_apto, 'es', { numeric: true })
  );
}
