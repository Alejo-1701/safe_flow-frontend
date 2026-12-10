import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { ButtonComponent } from '@shared/components/button/button';
import { StatCardComponent } from '@shared/components/stat-card/stat-card';
import { StatusBadgeComponent } from '@shared/components/status-badge/status-badge';
import { Modal } from '@shared/components/modal/modal';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import { ApartamentoApi, RegistroAccesoApi } from '../../../core/models/admin-api.model';
import {
  descargarCsv,
  documentoValido,
  emailValido,
  etiquetaApartamento,
  fechaHoyIso,
  formatearCOP,
  aNumero,
  horaCorta,
  iniciales,
  mensajeDeError,
  sumarDiasIso,
  telefonoValido,
} from '../../../core/services/admin-api-service';
import { DashboardAdminService, DashboardDatos } from '../../../core/services/dashboard-admin-service';
import { CambiosResidente, ResidentesAdminService } from '../../../core/services/residentes-admin-service';

type TipoAcceso = 'RESIDENTE' | 'VISITANTE';
type EstadoAcceso = 'ACTIVO' | 'INACTIVO' | 'SIN ACCESO';

interface ActivityItem {
  placa: string;
  tipo: TipoAcceso;
  fechaEntrada?: string;
  horaEntrada: string;
  horaSalida?: string;
}

interface UserAccessItem {
  documento: string;
  unidad: string;
  idApartamento: number | null;
  estado: EstadoAcceso;
  ultimoAcceso: string;
  residenteNombre: string;
  residenteEmail: string;
  residenteIniciales: string;
  telefono: string;
}

interface ResidentForm {
  tipoDocumento: string;
  numDocumento: string;
  primerNombre: string;
  segundoNombre: string;
  primerApellido: string;
  segundoApellido: string;
  email: string;
  telefono: string;
  torre: string;
  idApartamento: number | null;
}

interface Feedback {
  title: string;
  message: string;
  type: 'success' | 'error';
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    SidebarComponent,
    ButtonComponent,
    StatCardComponent,
    StatusBadgeComponent,
    Modal,
    EstadoCargaComponent,
  ],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.scss'],
})
export class DashboardComponent implements OnInit {
  private readonly dashboardService = inject(DashboardAdminService);
  private readonly residentesService = inject(ResidentesAdminService);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  cargando = true;
  error: string | null = null;
  guardando = false;
  feedback = signal<Feedback | null>(null);

  searchTerm = '';
  currentPage = 1;
  readonly pageSize = 5;

  metrics = {
    ocupacion: '0%',
    ocupacionTrend: '',
    recaudo: formatearCOP(0),
    recaudoTrend: '',
    alertas: '0',
    alertasTrend: '',
    alertasTrendType: 'positive' as 'positive' | 'negative',
    visitantes: '0',
    visitantesTrend: '',
  };

  recentActivity: ActivityItem[] = [];
  fullHistory: ActivityItem[] = [];
  usersList: UserAccessItem[] = [];

  apartamentos: ApartamentoApi[] = [];
  torresDisponibles: string[] = [];
  private idRolResidente: number | null = null;

  isHistoryModalOpen = false;
  isRegisterModalOpen = false;
  isSuccessModalOpen = false;
  isUserDetailModalOpen = false;

  newResident: ResidentForm = this.getEmptyResidentForm();
  selectedUser: UserAccessItem | null = null;
  private usuarioOriginal: UserAccessItem | null = null;

  ngOnInit(): void {
    this.cargarDatos();
  }

  cargarDatos(): void {
    this.cargando = true;
    this.error = null;

    this.dashboardService.cargarDashboard(fechaHoyIso()).subscribe({
      next: (datos) => {
        this.procesarDatos(datos);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.error = mensajeDeError(err, 'No se pudo cargar el dashboard');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  // ==========================================================================
  // Procesamiento de datos
  // ==========================================================================

  private procesarDatos(datos: DashboardDatos): void {
    const hoy = fechaHoyIso();
    const { directorio } = datos;

    this.apartamentos = directorio.apartamentos;
    this.torresDisponibles = [...new Set(directorio.apartamentos.map((a) => a.torre))];
    this.idRolResidente =
      directorio.roles.find((r) => r.nombre_rol.toLowerCase() === 'residente')?.id_rol ?? null;

    // Un vehículo es "de residente" si su dueño vive o es propietario en el conjunto.
    const docsDelConjunto = new Set<string>([
      ...directorio.residentes.map((r) => r.documento),
      ...directorio.apartamentos.map((a) => a.doc_propietario),
    ]);
    const placasResidentes = new Set(
      directorio.vehiculos.filter((v) => docsDelConjunto.has(v.doc_propietario)).map((v) => v.placa.toUpperCase()),
    );
    const tipoDe = (placa: string): TipoAcceso =>
      placasResidentes.has(placa.toUpperCase()) ? 'RESIDENTE' : 'VISITANTE';

    // --- KPI: ocupación ---
    const total = datos.parqueaderos.length;
    const ocupadas = datos.parqueaderos.filter((p) => p.estado.toLowerCase() === 'ocupado').length;
    this.metrics.ocupacion = `${total ? Math.round((ocupadas / total) * 100) : 0}%`;
    this.metrics.ocupacionTrend = `${ocupadas} de ${total} celdas ocupadas`;

    // --- KPI: recaudo de hoy ---
    const pagosHoy = datos.pagos.filter((p) => p.fecha_caja === hoy);
    this.metrics.recaudo = formatearCOP(pagosHoy.reduce((suma, p) => suma + aNumero(p.monto_total), 0));
    this.metrics.recaudoTrend = `${pagosHoy.length} ${pagosHoy.length === 1 ? 'pago' : 'pagos'} hoy`;

    // --- KPI: alertas (incidentes de la última semana) ---
    const haceUnaSemana = sumarDiasIso(hoy, -7);
    const incidentesSemana = datos.incidentes.filter((i) => i.fecha_incidente >= haceUnaSemana).length;
    const solicitudesPendientes = datos.solicitudes.filter((s) => s.estado_solicitud === 'Pendiente').length;
    this.metrics.alertas = String(incidentesSemana);
    this.metrics.alertasTrend = `Incidentes 7 días · ${solicitudesPendientes} solicitudes pendientes`;
    this.metrics.alertasTrendType = incidentesSemana > 0 ? 'negative' : 'positive';

    // --- KPI: visitantes ---
    const visitantesDentro = datos.registros.filter((r) => r.en_parqueadero && tipoDe(r.placa) === 'VISITANTE');
    this.metrics.visitantes = String(datos.visitasHoy.length);
    this.metrics.visitantesTrend = `Programados hoy · ${visitantesDentro.length} dentro ahora`;

    // --- Actividad ---
    const registros = [...datos.registros].sort((a, b) => b.id_registro - a.id_registro);
    this.fullHistory = registros.map((r) => this.aActividad(r, tipoDe(r.placa)));
    this.recentActivity = this.fullHistory.slice(0, 6);

    // --- Directorio de residentes ---
    const ultimoIngreso = new Map<string, string>();
    for (const registro of registros) {
      const placa = registro.placa.toUpperCase();
      if (!ultimoIngreso.has(placa)) {
        ultimoIngreso.set(placa, `${registro.fecha_entrada} ${horaCorta(registro.hora_entrada)}`);
      }
    }

    this.usersList = directorio.residentes.map((r) => ({
      documento: r.documento,
      unidad: r.apartamento ? etiquetaApartamento(r.apartamento) : 'Sin unidad',
      idApartamento: r.apartamento?.id_apartamento ?? null,
      estado: r.perfilActivo === null ? 'SIN ACCESO' : r.perfilActivo ? 'ACTIVO' : 'INACTIVO',
      ultimoAcceso: r.placas.map((p) => ultimoIngreso.get(p)).find(Boolean) ?? 'Sin registros',
      residenteNombre: r.nombre,
      residenteEmail: r.email || 'Sin correo',
      residenteIniciales: iniciales(r.nombre),
      telefono: r.telefono,
    }));

    if (this.currentPage > this.totalPages) {
      this.currentPage = 1;
    }
  }

  private aActividad(registro: RegistroAccesoApi, tipo: TipoAcceso): ActivityItem {
    return {
      placa: registro.placa.toUpperCase(),
      tipo,
      fechaEntrada: registro.fecha_entrada,
      horaEntrada: horaCorta(registro.hora_entrada),
      horaSalida: registro.hora_salida ? horaCorta(registro.hora_salida) : 'En parqueadero',
    };
  }

  // ==========================================================================
  // Tabla de usuarios: búsqueda y paginación
  // ==========================================================================

  get filteredUsersList(): UserAccessItem[] {
    const term = this.searchTerm.toLowerCase().trim();
    if (!term) return this.usersList;
    return this.usersList.filter(
      (user) =>
        user.residenteNombre.toLowerCase().includes(term) ||
        user.unidad.toLowerCase().includes(term) ||
        user.residenteEmail.toLowerCase().includes(term) ||
        user.documento.includes(term),
    );
  }

  get totalPages(): number {
    return Math.ceil(this.filteredUsersList.length / this.pageSize) || 1;
  }

  get paginatedUsersList(): UserAccessItem[] {
    const inicio = (this.currentPage - 1) * this.pageSize;
    return this.filteredUsersList.slice(inicio, inicio + this.pageSize);
  }

  get paginationText(): string {
    const total = this.filteredUsersList.length;
    if (total === 0) return 'Mostrando 0 residentes';
    const inicio = (this.currentPage - 1) * this.pageSize + 1;
    const fin = Math.min(this.currentPage * this.pageSize, total);
    return `Mostrando ${inicio} a ${fin} de ${total} residentes`;
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) this.currentPage++;
  }

  prevPage(): void {
    if (this.currentPage > 1) this.currentPage--;
  }

  onSearchChange(): void {
    this.currentPage = 1;
  }

  // ==========================================================================
  // Historial
  // ==========================================================================

  openHistoryModal(): void {
    this.isHistoryModalOpen = true;
  }

  closeHistoryModal(): void {
    this.isHistoryModalOpen = false;
  }

  // ==========================================================================
  // Registro de residente
  // ==========================================================================

  aptosDeTorre(torre: string): ApartamentoApi[] {
    return this.apartamentos.filter((a) => a.torre === torre);
  }

  onTorreChange(): void {
    this.newResident.idApartamento = null;
  }

  registerResident(): void {
    this.newResident = this.getEmptyResidentForm();
    this.isRegisterModalOpen = true;
  }

  closeRegisterModal(): void {
    if (this.guardando) return;
    this.isRegisterModalOpen = false;
  }

  submitRegisterResident(): void {
    const form = this.newResident;
    const error = this.validarRegistro(form);
    if (error) {
      this.mostrarFeedback('Revise el formulario', error, 'error');
      return;
    }

    this.guardando = true;
    this.residentesService
      .registrarResidente({
        tipoDocumento: form.tipoDocumento,
        numDocumento: form.numDocumento.trim(),
        primerNombre: form.primerNombre.trim(),
        segundoNombre: form.segundoNombre.trim(),
        primerApellido: form.primerApellido.trim(),
        segundoApellido: form.segundoApellido.trim(),
        email: form.email.trim(),
        telefono: form.telefono.trim(),
        idApartamento: form.idApartamento!,
        idRolResidente: this.idRolResidente!,
      })
      .subscribe({
        next: () => {
          this.guardando = false;
          this.isRegisterModalOpen = false;
          this.isSuccessModalOpen = true;
          this.cargarDatos();
        },
        error: (err: unknown) => {
          this.guardando = false;
          this.mostrarFeedback('No se registró el residente', mensajeDeError(err, 'Error al registrar'), 'error');
        },
      });
  }

  private validarRegistro(form: ResidentForm): string | null {
    if (!this.idRolResidente) return 'No existe el rol "Residente" en el sistema.';
    if (!documentoValido(form.numDocumento)) return 'El documento debe tener entre 5 y 10 dígitos.';
    if (this.usersList.some((u) => u.documento === form.numDocumento.trim())) {
      return 'Ya existe un residente con ese documento.';
    }
    if (!form.primerNombre.trim() || !form.primerApellido.trim() || !form.segundoApellido.trim()) {
      return 'Complete el primer nombre y los dos apellidos.';
    }
    if (!emailValido(form.email)) return 'Ingrese un correo electrónico válido.';
    if (!telefonoValido(form.telefono)) return 'El teléfono debe tener entre 7 y 14 dígitos.';
    if (!form.idApartamento) return 'Seleccione la torre y el apartamento.';
    return null;
  }

  closeSuccessModal(): void {
    this.isSuccessModalOpen = false;
  }

  // ==========================================================================
  // Detalle y edición de residente
  // ==========================================================================

  openUserDetail(user: UserAccessItem): void {
    this.usuarioOriginal = user;
    this.selectedUser = {
      ...user,
      residenteEmail: user.residenteEmail === 'Sin correo' ? '' : user.residenteEmail,
    };
    this.isUserDetailModalOpen = true;
  }

  closeUserDetail(): void {
    if (this.guardando) return;
    this.isUserDetailModalOpen = false;
    this.selectedUser = null;
    this.usuarioOriginal = null;
  }

  updateResident(): void {
    const editado = this.selectedUser;
    const original = this.usuarioOriginal;
    if (!editado || !original) return;

    const email = editado.residenteEmail.trim();
    const telefono = editado.telefono.trim();
    if (email && !emailValido(email)) {
      this.mostrarFeedback('Revise el formulario', 'Ingrese un correo electrónico válido.', 'error');
      return;
    }
    if (telefono && !telefonoValido(telefono)) {
      this.mostrarFeedback('Revise el formulario', 'El teléfono debe tener entre 7 y 14 dígitos.', 'error');
      return;
    }

    const emailOriginal = original.residenteEmail === 'Sin correo' ? '' : original.residenteEmail;
    const cambios: CambiosResidente = { documento: original.documento };
    if (editado.idApartamento && editado.idApartamento !== original.idApartamento) {
      cambios.idApartamento = editado.idApartamento;
    }
    if (email !== emailOriginal) cambios.correo = { anterior: emailOriginal, nuevo: email };
    if (telefono !== original.telefono) cambios.telefono = { anterior: original.telefono, nuevo: telefono };
    if (original.estado !== 'SIN ACCESO' && editado.estado !== original.estado) {
      cambios.perfilActivo = editado.estado === 'ACTIVO';
    }

    this.guardando = true;
    this.residentesService.actualizarResidente(cambios).subscribe({
      next: () => {
        this.guardando = false;
        this.closeUserDetail();
        this.mostrarFeedback('Cambios guardados', 'La información del residente se actualizó correctamente.', 'success');
        this.cargarDatos();
      },
      error: (err: unknown) => {
        this.guardando = false;
        this.mostrarFeedback('No se guardaron los cambios', mensajeDeError(err, 'Error al actualizar'), 'error');
        // Algunos pasos pudieron aplicarse antes del error: se recarga lo real.
        this.cargarDatos();
      },
    });
  }

  // ==========================================================================
  // Acciones generales
  // ==========================================================================

  exportData(): void {
    descargarCsv(
      'residentes_accesos',
      ['Documento', 'Residente', 'Unidad', 'Estado', 'Último acceso', 'Correo', 'Teléfono'],
      this.filteredUsersList.map((u) => [
        u.documento,
        u.residenteNombre,
        u.unidad,
        u.estado,
        u.ultimoAcceso,
        u.residenteEmail,
        u.telefono,
      ]),
    );
  }

  closeFeedback(): void {
    this.feedback.set(null);
  }

  private mostrarFeedback(title: string, message: string, type: Feedback['type']): void {
    this.feedback.set({ title, message, type });
    this.cdr.markForCheck();
  }

  private getEmptyResidentForm(): ResidentForm {
    return {
      tipoDocumento: 'CC',
      numDocumento: '',
      primerNombre: '',
      segundoNombre: '',
      primerApellido: '',
      segundoApellido: '',
      email: '',
      telefono: '',
      torre: this.torresDisponibles[0] ?? '',
      idApartamento: null,
    };
  }
}
