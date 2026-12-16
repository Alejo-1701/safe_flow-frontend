import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { Modal } from '@shared/components/modal/modal';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import { ConjuntoConfigComponent } from './conjunto/conjunto-config';
import { EmpresaVigilanciaApi } from '../../../core/models/admin-api.model';
import {
  aNumero,
  documentoValido,
  formatearCOP,
  horaCorta,
  iniciales,
  mensajeDeError,
  nombreCompleto,
} from '../../../core/services/admin-api-service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfiguracionAdminService, ConfiguracionDatos } from '../../../core/services/configuracion-admin-service';

type RolPersonal = 'ADMIN' | 'GUARDA';

export interface TarifaItem {
  idTarifa: number;
  tipoVehiculo: string;
  tarifaMinuto: number;
  valorGuardado: number;
  acta: string;
}

export interface UsuarioPersonal {
  cedula: string;
  nombre: string;
  iniciales: string;
  rol: RolPersonal;
  detalle: string;
  /** `null` cuando la persona no tiene perfil de acceso. */
  activo: boolean | null;
  esSesionActual: boolean;
}

interface NotificacionItem {
  tipo: string;
  mensaje: string;
  fecha: string;
  destinatario: string;
}

interface TurnoResumen {
  estado: string;
  fecha: string;
  guarda: string;
  horario: string;
}

interface NuevoUsuarioForm {
  primerNombre: string;
  segundoNombre: string;
  primerApellido: string;
  segundoApellido: string;
  cedula: string;
  rol: RolPersonal;
  nitEmpresa: string;
  password: string;
}

interface Feedback {
  title: string;
  message: string;
  type: 'success' | 'error';
}

@Component({
  selector: 'app-configuracion',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, Modal, EstadoCargaComponent, ConjuntoConfigComponent],
  templateUrl: './configuracion.html',
  styleUrls: ['./configuracion.scss'],
})
export class ConfiguracionComponent implements OnInit {
  /** Formato colombiano ($ 1.200) en el template; el pipe `number` usaría en-US. */
  readonly cop = formatearCOP;
  private readonly configService = inject(ConfiguracionAdminService);
  private readonly auth = inject(AuthService);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  cargando = true;
  error: string | null = null;
  guardando = false;
  procesandoUsuario: string | null = null;
  feedback = signal<Feedback | null>(null);

  tarifas: TarifaItem[] = [];
  isEditingTariffs = false;

  notificacionesRecientes: NotificacionItem[] = [];
  ultimoTurno: TurnoResumen | null = null;
  turnosPorConciliar = 0;
  arqueosConciliados = 0;

  usuariosPersonal: UsuarioPersonal[] = [];
  empresas: EmpresaVigilanciaApi[] = [];
  private idRolPorTipo: Partial<Record<RolPersonal, number>> = {};

  isNewUserModalOpen = false;
  nuevoUsuarioForm: NuevoUsuarioForm = this.formularioVacio();

  ngOnInit(): void {
    this.cargarConfiguracion();
  }

  cargarConfiguracion(): void {
    this.cargando = true;
    this.error = null;

    this.configService.cargarConfiguracion().subscribe({
      next: (datos) => {
        this.procesarDatos(datos);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.error = mensajeDeError(err, 'No se pudo cargar la configuración');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  private procesarDatos(datos: ConfiguracionDatos): void {
    const personas = new Map(datos.personas.map((p) => [p.num_documento, p]));
    const asambleas = new Map(datos.asambleas.map((a) => [a.id_asamblea, a]));

    // --- Tarifas ---
    this.isEditingTariffs = false;
    this.tarifas = datos.tarifas
      .map((t) => {
        const valor = aNumero(t.valor_minuto);
        const asamblea = asambleas.get(t.id_asamblea);
        return {
          idTarifa: t.id_tarifa,
          tipoVehiculo: t.tipo_vehiculo,
          tarifaMinuto: valor,
          valorGuardado: valor,
          acta: !asamblea
            ? `Asamblea #${t.id_asamblea}`
            : /^acta/i.test(asamblea.numero_acta)
              ? asamblea.numero_acta
              : `Acta ${asamblea.numero_acta}`,
        };
      })
      .sort((a, b) => a.tipoVehiculo.localeCompare(b.tipoVehiculo));

    // --- Notificaciones recientes ---
    this.notificacionesRecientes = [...datos.notificaciones]
      .sort((a, b) => b.fecha_creacion.localeCompare(a.fecha_creacion))
      .slice(0, 4)
      .map((n) => ({
        tipo: n.tipo,
        mensaje: n.mensaje,
        fecha: n.fecha_creacion.substring(0, 16).replace('T', ' '),
        destinatario: nombreCompleto(personas.get(n.numero_documento)) || n.numero_documento,
      }));

    // --- Turnos y arqueos ---
    const turnos = [...datos.turnos].sort(
      (a, b) => b.fecha_turno.localeCompare(a.fecha_turno) || b.hora_inicio.localeCompare(a.hora_inicio),
    );
    const ultimo = turnos[0];
    this.ultimoTurno = ultimo
      ? {
          estado: ultimo.estado,
          fecha: ultimo.fecha_turno,
          guarda: ultimo.guardia_nombre || ultimo.num_documento_guardia,
          horario: `${horaCorta(ultimo.hora_inicio)} - ${horaCorta(ultimo.hora_fin)}`,
        }
      : null;
    this.turnosPorConciliar = turnos.filter((t) => t.estado === 'Cerrado').length;
    this.arqueosConciliados = turnos.filter((t) => t.estado === 'Cuadrado' || t.estado === 'Descuadre detectado').length;

    // --- Roles del personal ---
    const normalizar = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    this.idRolPorTipo = {};
    for (const rol of datos.roles) {
      const nombre = normalizar(rol.nombre_rol);
      if (nombre.startsWith('administrador')) this.idRolPorTipo.ADMIN = rol.id_rol;
      if (nombre.startsWith('guard')) this.idRolPorTipo.GUARDA = rol.id_rol;
    }

    // --- Personal (administradores y guardas) ---
    this.empresas = [...datos.empresas].sort((a, b) => a.nombre_empresa.localeCompare(b.nombre_empresa));
    const perfiles = new Map(datos.perfiles.map((p) => [p.doc_persona, p.estado_perfil]));
    const guardias = new Map(datos.guardias.map((g) => [g.numero_documento, g]));
    const admins = new Map(datos.administradores.map((a) => [a.numero_documento, a]));
    const docSesion = this.auth.session()?.numDocumento ?? '';

    const documentos = new Set<string>([...guardias.keys(), ...admins.keys()]);
    for (const p of datos.personas) {
      if (p.id_rol === this.idRolPorTipo.ADMIN || p.id_rol === this.idRolPorTipo.GUARDA) documentos.add(p.num_documento);
    }

    this.usuariosPersonal = [...documentos]
      .map((doc): UsuarioPersonal => {
        const persona = personas.get(doc);
        const esAdmin = admins.has(doc) || persona?.id_rol === this.idRolPorTipo.ADMIN;
        const nombre = nombreCompleto(persona) || `Documento ${doc}`;
        return {
          cedula: doc,
          nombre,
          iniciales: iniciales(nombre),
          rol: esAdmin ? 'ADMIN' : 'GUARDA',
          detalle: esAdmin
            ? `Administración desde ${admins.get(doc)?.inicio_gestion ?? '—'}`
            : guardias.get(doc)?.empresa || 'Sin empresa asignada',
          activo: perfiles.has(doc) ? perfiles.get(doc) !== false : null,
          esSesionActual: doc === docSesion,
        };
      })
      .sort((a, b) => a.rol.localeCompare(b.rol) || a.nombre.localeCompare(b.nombre));
  }

  // ==========================================================================
  // Tarifas
  // ==========================================================================

  private get tarifasModificadas(): TarifaItem[] {
    return this.tarifas.filter((t) => t.tarifaMinuto !== t.valorGuardado);
  }

  toggleTariffEdit(): void {
    if (this.isEditingTariffs) {
      this.guardarTarifas();
    } else {
      this.isEditingTariffs = true;
    }
  }

  private guardarTarifas(): void {
    const invalida = this.tarifas.find((t) => !Number.isFinite(t.tarifaMinuto) || t.tarifaMinuto <= 0);
    if (invalida) {
      this.mostrarFeedback('Tarifa no válida', `El valor por minuto de ${invalida.tipoVehiculo} debe ser mayor que cero.`, 'error');
      return;
    }

    const cambios = this.tarifasModificadas;
    if (cambios.length === 0) {
      this.isEditingTariffs = false;
      this.mostrarFeedback('Sin cambios', 'Las tarifas no se modificaron.', 'success');
      return;
    }

    this.guardando = true;
    this.configService
      .actualizarTarifas(cambios.map((t) => ({ idTarifa: t.idTarifa, valorMinuto: t.tarifaMinuto })))
      .subscribe({
        next: () => {
          this.guardando = false;
          this.isEditingTariffs = false;
          for (const t of cambios) t.valorGuardado = t.tarifaMinuto;
          this.mostrarFeedback('Tarifas actualizadas', `Se guardaron ${cambios.length} tarifa(s).`, 'success');
        },
        error: (err: unknown) => {
          this.guardando = false;
          this.mostrarFeedback('No se guardaron las tarifas', mensajeDeError(err, 'Error al guardar'), 'error');
          // Algunas pudieron guardarse antes del error: se recarga el estado real.
          this.cargarConfiguracion();
        },
      });
  }

  cancelChanges(): void {
    this.cargarConfiguracion();
  }

  saveGlobalConfiguration(): void {
    if (this.tarifasModificadas.length === 0) {
      this.isEditingTariffs = false;
      this.mostrarFeedback('Sin cambios', 'No hay cambios pendientes por guardar.', 'success');
      return;
    }
    this.guardarTarifas();
  }

  // ==========================================================================
  // Personal
  // ==========================================================================

  toggleUserStatus(user: UsuarioPersonal): void {
    if (user.esSesionActual) {
      this.mostrarFeedback('Acción no permitida', 'No puede inhabilitar su propio usuario.', 'error');
      return;
    }
    if (user.activo === null) {
      this.mostrarFeedback('Sin perfil de acceso', `${user.nombre} no tiene un perfil para iniciar sesión.`, 'error');
      return;
    }

    const nuevoEstado = !user.activo;
    this.procesandoUsuario = user.cedula;
    this.configService.cambiarEstadoPerfil(user.cedula, nuevoEstado).subscribe({
      next: () => {
        this.procesandoUsuario = null;
        user.activo = nuevoEstado;
        this.mostrarFeedback(
          nuevoEstado ? 'Usuario habilitado' : 'Usuario inhabilitado',
          `${user.nombre} ${nuevoEstado ? 'ya puede' : 'ya no puede'} iniciar sesión.`,
          'success',
        );
      },
      error: (err: unknown) => {
        this.procesandoUsuario = null;
        this.mostrarFeedback('No se cambió el estado', mensajeDeError(err, 'Error al actualizar el perfil'), 'error');
      },
    });
  }

  openNewUserModal(): void {
    this.nuevoUsuarioForm = this.formularioVacio();
    this.isNewUserModalOpen = true;
  }

  closeNewUserModal(): void {
    if (this.guardando) return;
    this.isNewUserModalOpen = false;
  }

  registrarNuevoUsuario(): void {
    const f = this.nuevoUsuarioForm;
    const errorValidacion = this.validarNuevoUsuario(f);
    if (errorValidacion) {
      this.mostrarFeedback('Revise el formulario', errorValidacion, 'error');
      return;
    }

    const idRol = this.idRolPorTipo[f.rol];
    if (idRol === undefined) {
      this.mostrarFeedback('Rol no disponible', 'El rol seleccionado no existe en el sistema.', 'error');
      return;
    }

    this.guardando = true;
    this.configService
      .registrarPersonal({
        numDocumento: f.cedula.trim(),
        primerNombre: f.primerNombre.trim(),
        segundoNombre: f.segundoNombre.trim(),
        primerApellido: f.primerApellido.trim(),
        segundoApellido: f.segundoApellido.trim(),
        rol: f.rol,
        idRol,
        contrasenia: f.password,
        empresa: f.rol === 'GUARDA' ? this.empresas.find((e) => e.nit === f.nitEmpresa) : undefined,
      })
      .subscribe({
        next: () => {
          this.guardando = false;
          this.isNewUserModalOpen = false;
          this.mostrarFeedback('Usuario registrado', `${f.primerNombre} ${f.primerApellido} ya puede iniciar sesión.`, 'success');
          this.cargarConfiguracion();
        },
        error: (err: unknown) => {
          this.guardando = false;
          this.mostrarFeedback('No se registró el usuario', mensajeDeError(err, 'Error al registrar'), 'error');
        },
      });
  }

  private validarNuevoUsuario(f: NuevoUsuarioForm): string | null {
    if (!f.primerNombre.trim() || !f.primerApellido.trim() || !f.segundoApellido.trim()) {
      return 'Primer nombre, primer apellido y segundo apellido son obligatorios.';
    }
    if (!documentoValido(f.cedula.trim())) return 'La cédula debe tener entre 5 y 10 dígitos.';
    if (this.usuariosPersonal.some((u) => u.cedula === f.cedula.trim())) return 'Ya existe personal con esa cédula.';
    if (f.rol === 'GUARDA' && !f.nitEmpresa) return 'Seleccione la empresa de vigilancia del guarda.';
    if (f.password.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    if (/^\d+$/.test(f.password)) return 'La contraseña no puede ser solo números.';
    return null;
  }

  closeFeedback(): void {
    this.feedback.set(null);
  }

  private mostrarFeedback(title: string, message: string, type: Feedback['type']): void {
    this.feedback.set({ title, message, type });
    this.cdr.markForCheck();
  }

  private formularioVacio(): NuevoUsuarioForm {
    return {
      primerNombre: '',
      segundoNombre: '',
      primerApellido: '',
      segundoApellido: '',
      cedula: '',
      rol: 'GUARDA',
      nitEmpresa: '',
      password: '',
    };
  }
}
