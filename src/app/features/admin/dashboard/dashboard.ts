import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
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
  horaCorta,
  iniciales,
  mensajeDeError,
  sumarDiasIso,
  telefonoValido,
} from '../../../core/services/admin-api-service';
import { DashboardAdminService, DashboardDatos } from '../../../core/services/dashboard-admin-service';
import { CambiosResidente, ResidentesAdminService } from '../../../core/services/residentes-admin-service';
import {
  EventoBitacora,
  TipoAcceso,
  conteoPorHora,
  construirBitacora,
  horaActual,
  promedioRecaudo,
  serieRecaudo,
  sumarRecaudo,
  tiempoRelativo,
  trazoSparkline,
  variacionPorcentual,
} from './dashboard-metricas';

type EstadoAcceso = 'ACTIVO' | 'INACTIVO' | 'SIN ACCESO';
type FiltroUsuarios = 'TODOS' | 'ACTIVOS' | 'INACTIVOS' | 'SIN_ACCESO' | 'SIN_VEHICULO';

interface HistoryItem {
  placa: string;
  tipo: TipoAcceso;
  fechaEntrada: string;
  horaEntrada: string;
  horaSalida: string;
}

interface VehiculoResumen {
  placa: string;
  esMoto: boolean;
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
  vehiculos: VehiculoResumen[];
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

/** Comparativa de un KPI: texto ya formateado y si es buena o mala noticia. */
interface Comparativa {
  valor: string;
  texto: string;
  tono: 'positivo' | 'negativo' | 'neutral';
}

const FORMATO_FECHA_LARGA = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, SidebarComponent, Modal, EstadoCargaComponent],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.scss'],
})
export class DashboardComponent implements OnInit {
  private readonly dashboardService = inject(DashboardAdminService);
  private readonly residentesService = inject(ResidentesAdminService);
  private readonly destroyRef = inject(DestroyRef);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  private readonly buscador = viewChild<ElementRef<HTMLInputElement>>('buscador');

  cargando = true;
  error: string | null = null;
  guardando = false;
  /** Se vuelve `true` con la primera carga exitosa: antes no se muestran ceros falsos. */
  hayDatos = false;
  feedback = signal<Feedback | null>(null);

  // --- Estado de sincronización ("Actualizado hace...") ---
  private readonly ultimaCarga = signal<Date | null>(null);
  private readonly ahora = signal(new Date());
  readonly sincronizado = computed(() => this.ultimaCarga() !== null);
  readonly textoActualizacion = computed(() => {
    const ultima = this.ultimaCarga();
    return ultima ? `Actualizado ${tiempoRelativo(ultima, this.ahora())}` : 'Sin sincronizar';
  });

  fechaLarga = FORMATO_FECHA_LARGA.format(new Date());
  private hoyIso = fechaHoyIso();
  private ayerIso = sumarDiasIso(this.hoyIso, -1);

  searchTerm = '';
  filtroUsuarios: FiltroUsuarios = 'TODOS';
  currentPage = 1;
  readonly pageSize = 6;
  readonly bitacoraVisible = 6;

  // --- KPIs ---
  ocupacion = { porcentaje: 0, ocupadas: 0, total: 0, libresCarro: 0, libresMoto: 0 };
  recaudo = {
    hoy: formatearCOP(0),
    pagosHoy: 0,
    comparativa: null as Comparativa | null,
    sparkline: null as { linea: string; area: string } | null,
  };
  alertas = { incidentesSemana: 0, solicitudesPendientes: 0 };
  visitantes = {
    ingresosHoy: 0,
    programados: 0,
    dentro: 0,
    comparativa: null as Comparativa | null,
    porHora: [] as number[],
    maxHora: 1,
    horaActual: new Date().getHours(),
  };

  bitacora: EventoBitacora[] = [];
  fullHistory: HistoryItem[] = [];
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

  constructor() {
    // Solo en el navegador: un setInterval en SSR mantendría vivo el render del servidor.
    afterNextRender(() => {
      const reloj = setInterval(() => this.ahora.set(new Date()), 15_000);
      this.destroyRef.onDestroy(() => clearInterval(reloj));
    });
  }

  ngOnInit(): void {
    this.cargarDatos();
  }

  /** Ctrl + K (o Cmd + K) enfoca el buscador desde cualquier parte de la pantalla. */
  @HostListener('document:keydown', ['$event'])
  onAtajoTeclado(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.buscador()?.nativeElement.focus();
      this.buscador()?.nativeElement.select();
    }
  }

  cargarDatos(): void {
    this.cargando = true;
    this.error = null;

    this.dashboardService.cargarDashboard(fechaHoyIso()).subscribe({
      next: (datos) => {
        this.procesarDatos(datos);
        this.hayDatos = true;
        this.cargando = false;
        this.ultimaCarga.set(new Date());
        this.ahora.set(new Date());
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
    const ayer = sumarDiasIso(hoy, -1);
    const ahora = new Date();
    const horaLimite = horaActual(ahora);
    const { directorio } = datos;

    this.fechaLarga = FORMATO_FECHA_LARGA.format(ahora);
    this.hoyIso = hoy;
    this.ayerIso = ayer;
    this.apartamentos = directorio.apartamentos;
    this.torresDisponibles = [...new Set(directorio.apartamentos.map((a) => a.torre))];
    this.idRolResidente =
      directorio.roles.find((r) => r.nombre_rol.toLowerCase() === 'residente')?.id_rol ?? null;

    // --- Índices para cruzar placas, personas y apartamentos ---
    const aptoPorDocumento = new Map<string, ApartamentoApi>();
    for (const apto of directorio.apartamentos) aptoPorDocumento.set(apto.doc_propietario, apto);
    // Quien vive en el apartamento tiene prioridad sobre el propietario.
    for (const r of directorio.residentes) if (r.apartamento) aptoPorDocumento.set(r.documento, r.apartamento);

    const vehiculoPorPlaca = new Map(directorio.vehiculos.map((v) => [v.placa.toUpperCase(), v]));

    // Un vehículo es "de residente" si su dueño vive o es propietario en el conjunto.
    const docsDelConjunto = new Set<string>([
      ...directorio.residentes.map((r) => r.documento),
      ...directorio.apartamentos.map((a) => a.doc_propietario),
    ]);
    const tipoDe = (placa: string): TipoAcceso => {
      const dueno = vehiculoPorPlaca.get(placa.toUpperCase())?.doc_propietario;
      return dueno && docsDelConjunto.has(dueno) ? 'RESIDENTE' : 'VISITANTE';
    };

    // Visitas de hoy: placa del visitante -> residente que lo autorizó.
    const anfitrionPorPlaca = new Map<string, string>();
    for (const visita of datos.visitasHoy) {
      if (visita.placa_vehiculo) anfitrionPorPlaca.set(visita.placa_vehiculo.toUpperCase(), visita.doc_residente);
    }

    const destinoDe = (registro: RegistroAccesoApi): string => {
      const placa = registro.placa.toUpperCase();
      const dueno = vehiculoPorPlaca.get(placa)?.doc_propietario;
      // Solo se cruza con las visitas de hoy para no atribuir mal registros de otros días.
      const anfitrion = registro.fecha_entrada === hoy ? anfitrionPorPlaca.get(placa) : undefined;
      const apto = (dueno && aptoPorDocumento.get(dueno)) || (anfitrion && aptoPorDocumento.get(anfitrion));
      return apto ? `Torre ${apto.torre} · ${apto.numero_apto}` : '—';
    };

    // --- KPI: ocupación ---
    const celdas = datos.parqueaderos;
    const esOcupada = (estado: string) => estado.toLowerCase() === 'ocupado';
    const libres = celdas.filter((p) => !esOcupada(p.estado));
    const ocupadas = celdas.length - libres.length;
    this.ocupacion = {
      porcentaje: celdas.length ? Math.round((ocupadas / celdas.length) * 100) : 0,
      ocupadas,
      total: celdas.length,
      libresCarro: libres.filter((p) => p.tipo_celda.toLowerCase() === 'carro').length,
      libresMoto: libres.filter((p) => p.tipo_celda.toLowerCase() === 'moto').length,
    };

    // --- KPI: recaudo de hoy vs. promedio de los últimos 30 días a esta hora ---
    const recaudoHoy = sumarRecaudo(datos.pagos, hoy);
    const variacionRecaudo = variacionPorcentual(
      sumarRecaudo(datos.pagos, hoy, horaLimite),
      promedioRecaudo(datos.pagos, hoy, 30, horaLimite),
    );
    this.recaudo = {
      hoy: formatearCOP(recaudoHoy),
      pagosHoy: datos.pagos.filter((p) => p.fecha_caja === hoy).length,
      comparativa:
        variacionRecaudo === null
          ? null
          : {
              valor: `${variacionRecaudo > 0 ? '+' : ''}${variacionRecaudo}%`,
              texto: 'vs. promedio a esta hora',
              tono: variacionRecaudo > 0 ? 'positivo' : variacionRecaudo < 0 ? 'negativo' : 'neutral',
            },
      sparkline: trazoSparkline(serieRecaudo(datos.pagos, hoy, 14), 200, 44),
    };

    // --- KPI: alertas (incidentes de la última semana) ---
    const haceUnaSemana = sumarDiasIso(hoy, -7);
    this.alertas = {
      incidentesSemana: datos.incidentes.filter((i) => i.fecha_incidente >= haceUnaSemana).length,
      solicitudesPendientes: datos.solicitudes.filter((s) => s.estado_solicitud === 'Pendiente').length,
    };

    // --- KPI: visitantes (ingresos vehiculares) ---
    const deVisitante = datos.registros.filter((r) => tipoDe(r.placa) === 'VISITANTE');
    const ingresosHoy = deVisitante.filter((r) => r.fecha_entrada === hoy);
    const ingresosAyerAEstaHora = deVisitante.filter(
      (r) => r.fecha_entrada === ayer && r.hora_entrada <= horaLimite,
    ).length;
    const diferencia = ingresosHoy.filter((r) => r.hora_entrada <= horaLimite).length - ingresosAyerAEstaHora;
    const porHora = conteoPorHora(ingresosHoy.map((r) => r.hora_entrada));
    this.visitantes = {
      ingresosHoy: ingresosHoy.length,
      programados: datos.visitasHoy.length,
      dentro: deVisitante.filter((r) => r.en_parqueadero).length,
      // Con pocos visitantes un porcentaje engaña (1 → 2 = "+100%"): se muestra la diferencia absoluta.
      comparativa: {
        valor: diferencia === 0 ? 'Igual' : `${diferencia > 0 ? '+' : ''}${diferencia}`,
        texto: diferencia === 0 ? 'que ayer a esta hora' : 'vs. ayer a esta hora',
        tono: 'neutral',
      },
      porHora,
      maxHora: Math.max(1, ...porHora),
      horaActual: ahora.getHours(),
    };

    // --- Bitácora y historial ---
    this.bitacora = construirBitacora(datos.registros, tipoDe, destinoDe);
    const registros = [...datos.registros].sort((a, b) => b.id_registro - a.id_registro);
    this.fullHistory = registros.map((r) => ({
      placa: r.placa.toUpperCase(),
      tipo: tipoDe(r.placa),
      fechaEntrada: r.fecha_entrada,
      horaEntrada: horaCorta(r.hora_entrada),
      horaSalida: r.hora_salida ? horaCorta(r.hora_salida) : 'En parqueadero',
    }));

    // --- Directorio de residentes ---
    const ultimoIngreso = new Map<string, string>();
    for (const registro of registros) {
      const placa = registro.placa.toUpperCase();
      if (!ultimoIngreso.has(placa)) {
        ultimoIngreso.set(placa, this.etiquetaFecha(registro.fecha_entrada, hoy, ayer, registro.hora_entrada));
      }
    }

    this.usersList = directorio.residentes.map((r) => ({
      documento: r.documento,
      unidad: r.apartamento ? etiquetaApartamento(r.apartamento) : 'Sin unidad',
      idApartamento: r.apartamento?.id_apartamento ?? null,
      estado: r.perfilActivo === null ? 'SIN ACCESO' : r.perfilActivo ? 'ACTIVO' : 'INACTIVO',
      ultimoAcceso: r.placas.map((p) => ultimoIngreso.get(p.toUpperCase())).find(Boolean) ?? 'Sin registros',
      residenteNombre: r.nombre,
      residenteEmail: r.email || 'Sin correo',
      residenteIniciales: iniciales(r.nombre),
      telefono: r.telefono,
      vehiculos: r.placas.map((placa) => ({
        placa: placa.toUpperCase(),
        esMoto: /moto/i.test(vehiculoPorPlaca.get(placa.toUpperCase())?.clase_vehiculo ?? ''),
      })),
    }));

    if (this.currentPage > this.totalPages) {
      this.currentPage = 1;
    }
  }

  /** En la bitácora, los movimientos que no son de hoy llevan su día para no confundirlos. */
  etiquetaDia(fecha: string): string {
    if (fecha === this.hoyIso) return '';
    if (fecha === this.ayerIso) return 'Ayer';
    const [, mes, dia] = fecha.split('-');
    return `${dia}/${mes}`;
  }

  /** "Hoy 14:14", "Ayer 18:45" o "12/11/2026 10:15" (formato colombiano). */
  private etiquetaFecha(fecha: string, hoy: string, ayer: string, hora: string): string {
    const [anio, mes, diaMes] = fecha.split('-');
    const dia = fecha === hoy ? 'Hoy' : fecha === ayer ? 'Ayer' : `${diaMes}/${mes}/${anio}`;
    return `${dia} ${horaCorta(hora)}`;
  }

  // ==========================================================================
  // Búsqueda global: filtra la bitácora y el directorio a la vez
  // ==========================================================================

  private get termino(): string {
    return this.searchTerm.toLowerCase().trim();
  }

  get bitacoraFiltrada(): EventoBitacora[] {
    const term = this.termino;
    const eventos = term
      ? this.bitacora.filter((e) => e.placa.toLowerCase().includes(term) || e.destino.toLowerCase().includes(term))
      : this.bitacora;
    return eventos.slice(0, this.bitacoraVisible);
  }

  private coincideBusqueda(user: UserAccessItem, term: string): boolean {
    return (
      user.residenteNombre.toLowerCase().includes(term) ||
      user.unidad.toLowerCase().includes(term) ||
      user.residenteEmail.toLowerCase().includes(term) ||
      user.documento.includes(term) ||
      user.vehiculos.some((v) => v.placa.toLowerCase().includes(term))
    );
  }

  private cumpleFiltro(user: UserAccessItem, filtro: FiltroUsuarios): boolean {
    switch (filtro) {
      case 'ACTIVOS':
        return user.estado === 'ACTIVO';
      case 'INACTIVOS':
        return user.estado === 'INACTIVO';
      case 'SIN_ACCESO':
        return user.estado === 'SIN ACCESO';
      case 'SIN_VEHICULO':
        return user.vehiculos.length === 0;
      default:
        return true;
    }
  }

  /** Cuántos residentes hay en cada pestaña (respetando la búsqueda). */
  conteoFiltro(filtro: FiltroUsuarios): number {
    const term = this.termino;
    return this.usersList.filter((u) => (!term || this.coincideBusqueda(u, term)) && this.cumpleFiltro(u, filtro))
      .length;
  }

  readonly filtros: { id: FiltroUsuarios; etiqueta: string }[] = [
    { id: 'TODOS', etiqueta: 'Todos' },
    { id: 'ACTIVOS', etiqueta: 'Activos' },
    { id: 'INACTIVOS', etiqueta: 'Inactivos' },
    { id: 'SIN_ACCESO', etiqueta: 'Sin acceso' },
    { id: 'SIN_VEHICULO', etiqueta: 'Sin vehículo' },
  ];

  cambiarFiltro(filtro: FiltroUsuarios): void {
    this.filtroUsuarios = filtro;
    this.currentPage = 1;
  }

  get filteredUsersList(): UserAccessItem[] {
    const term = this.termino;
    return this.usersList.filter(
      (u) => (!term || this.coincideBusqueda(u, term)) && this.cumpleFiltro(u, this.filtroUsuarios),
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
    if (total === 0) return 'Sin resultados';
    const inicio = (this.currentPage - 1) * this.pageSize + 1;
    const fin = Math.min(this.currentPage * this.pageSize, total);
    return `Mostrando ${inicio}–${fin} de ${total} residentes`;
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

  limpiarBusqueda(): void {
    this.searchTerm = '';
    this.currentPage = 1;
    this.buscador()?.nativeElement.focus();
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
      ['Documento', 'Residente', 'Unidad', 'Estado', 'Vehículos', 'Último acceso', 'Correo', 'Teléfono'],
      this.filteredUsersList.map((u) => [
        u.documento,
        u.residenteNombre,
        u.unidad,
        u.estado,
        u.vehiculos.map((v) => v.placa).join(' / '),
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
