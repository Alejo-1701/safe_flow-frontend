import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { Modal } from '@shared/components/modal/modal';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import {
  descargarCsv,
  etiquetaApartamento,
  fechaHoyIso,
  mensajeDeError,
  nombreCompleto,
  sumarDiasIso,
} from '../../../core/services/admin-api-service';
import { ReportesAdminService, ReportesDatos } from '../../../core/services/reportes-admin-service';

type Periodo = 'TODOS' | 'SEMANA' | 'MES';

/**
 * Incidente tal como lo registra el backend (`novedades/incidentes`): solo
 * tiene remitente, descripción y fecha. Prioridad, categoría, estado y
 * bitácora no existen en la base, por eso no se muestran.
 */
export interface IncidenciaItem {
  id: string;
  rawId: number;
  fecha: string;
  remitente: string;
  docRemitente: string;
  torreApto: string;
  asunto: string;
  telefono: string;
}

interface CitacionForm {
  asunto: string;
  fechaCita: string;
  horaCita: string;
  mensaje: string;
}

interface Feedback {
  title: string;
  message: string;
  type: 'success' | 'error';
}

@Component({
  selector: 'app-reportes',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, Modal, EstadoCargaComponent],
  templateUrl: './reportes.html',
  styleUrls: ['./reportes.scss'],
})
export class ReportesComponent implements OnInit {
  private readonly reportesService = inject(ReportesAdminService);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  cargando = true;
  error: string | null = null;
  guardando = false;
  feedback = signal<Feedback | null>(null);

  incidencias: IncidenciaItem[] = [];
  totalReportesCount = 0;
  totalTrend = '';
  esteMesCount = 0;
  ultimaSemanaCount = 0;

  searchTerm = '';
  filtroPeriodo: Periodo = 'TODOS';
  currentPage = 1;
  readonly pageSize = 8;

  isActionMenuOpenId: string | null = null;
  isGestionModalOpen = false;
  isCitacionModalOpen = false;
  selectedIncidencia: IncidenciaItem | null = null;
  citacionForm: CitacionForm = this.citacionVacia();

  ngOnInit(): void {
    this.cargarReportes();
  }

  cargarReportes(): void {
    this.cargando = true;
    this.error = null;

    this.reportesService.cargarReportes().subscribe({
      next: (datos) => {
        this.procesarDatos(datos);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.error = mensajeDeError(err, 'No se pudieron cargar los reportes');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  private procesarDatos(datos: ReportesDatos): void {
    const personas = new Map(datos.personas.map((p) => [p.num_documento, p]));
    const apartamentos = new Map(datos.apartamentos.map((a) => [a.id_apartamento, a]));
    const aptoPorDoc = new Map<string, number>();
    for (const apto of datos.apartamentos) aptoPorDoc.set(apto.doc_propietario, apto.id_apartamento);
    for (const res of datos.residentes) aptoPorDoc.set(res.numero_documento, res.id_apartamento);

    const telefonos = new Map<string, string>();
    for (const t of datos.telefonos) if (!telefonos.has(t.doc_persona)) telefonos.set(t.doc_persona, t.telefono);

    this.incidencias = datos.incidentes
      .map((inc) => {
        const apto = apartamentos.get(aptoPorDoc.get(inc.doc_persona) ?? -1);
        return {
          id: `INC-${String(inc.id_incidente).padStart(3, '0')}`,
          rawId: inc.id_incidente,
          fecha: inc.fecha_incidente,
          remitente: nombreCompleto(personas.get(inc.doc_persona)) || `Documento ${inc.doc_persona}`,
          docRemitente: inc.doc_persona,
          torreApto: apto ? etiquetaApartamento(apto) : 'Personal / Zonas comunes',
          asunto: inc.descripcion,
          telefono: telefonos.get(inc.doc_persona) ?? '',
        };
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.rawId - a.rawId);

    const hoy = fechaHoyIso();
    const inicioMes = `${hoy.substring(0, 7)}-01`;
    const inicioMesAnterior = sumarDiasIso(inicioMes, -1).substring(0, 7);

    this.totalReportesCount = this.incidencias.length;
    this.esteMesCount = this.incidencias.filter((i) => i.fecha >= inicioMes).length;
    this.ultimaSemanaCount = this.incidencias.filter((i) => i.fecha >= sumarDiasIso(hoy, -6)).length;

    const mesAnterior = this.incidencias.filter((i) => i.fecha.startsWith(inicioMesAnterior)).length;
    this.totalTrend = `${mesAnterior} el mes anterior`;

    if (this.currentPage > this.totalPages) this.currentPage = 1;
  }

  // ==========================================================================
  // Filtros y paginación
  // ==========================================================================

  get filteredIncidencias(): IncidenciaItem[] {
    const hoy = fechaHoyIso();
    const desde =
      this.filtroPeriodo === 'SEMANA'
        ? sumarDiasIso(hoy, -6)
        : this.filtroPeriodo === 'MES'
          ? `${hoy.substring(0, 7)}-01`
          : '';
    const q = this.searchTerm.toLowerCase().trim();

    return this.incidencias.filter((i) => {
      const enPeriodo = !desde || i.fecha >= desde;
      const coincide =
        !q ||
        i.id.toLowerCase().includes(q) ||
        i.remitente.toLowerCase().includes(q) ||
        i.torreApto.toLowerCase().includes(q) ||
        i.asunto.toLowerCase().includes(q);
      return enPeriodo && coincide;
    });
  }

  get totalPages(): number {
    return Math.ceil(this.filteredIncidencias.length / this.pageSize) || 1;
  }

  get paginatedIncidencias(): IncidenciaItem[] {
    const inicio = (this.currentPage - 1) * this.pageSize;
    return this.filteredIncidencias.slice(inicio, inicio + this.pageSize);
  }

  onFilterChange(): void {
    this.currentPage = 1;
  }

  limpiarFiltros(): void {
    this.searchTerm = '';
    this.filtroPeriodo = 'TODOS';
    this.currentPage = 1;
  }

  prevPage(): void {
    if (this.currentPage > 1) this.currentPage--;
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) this.currentPage++;
  }

  exportarExcel(): void {
    descargarCsv(
      'reportes_incidencias',
      ['ID', 'Fecha', 'Remitente', 'Documento', 'Unidad', 'Descripción', 'Teléfono'],
      this.filteredIncidencias.map((i) => [i.id, i.fecha, i.remitente, i.docRemitente, i.torreApto, i.asunto, i.telefono]),
    );
  }

  // ==========================================================================
  // Menú de acciones
  // ==========================================================================

  toggleActionMenu(id: string, event: Event): void {
    event.stopPropagation();
    this.isActionMenuOpenId = this.isActionMenuOpenId === id ? null : id;
  }

  closeActionMenu(): void {
    this.isActionMenuOpenId = null;
  }

  openGestionModal(item: IncidenciaItem): void {
    this.closeActionMenu();
    this.selectedIncidencia = item;
    this.isGestionModalOpen = true;
  }

  closeGestionModal(): void {
    this.isGestionModalOpen = false;
    this.selectedIncidencia = null;
  }

  /** Abre el marcador del dispositivo con el teléfono del remitente. */
  contactarPorTelefono(item: IncidenciaItem): void {
    this.closeActionMenu();
    if (!item.telefono) {
      this.mostrarFeedback('Sin teléfono', `${item.remitente} no tiene un teléfono registrado.`, 'error');
      return;
    }
    window.location.href = `tel:${item.telefono}`;
  }

  // ==========================================================================
  // Citación
  // ==========================================================================

  openCitacionModal(item: IncidenciaItem): void {
    this.closeActionMenu();
    this.isGestionModalOpen = false;
    this.selectedIncidencia = item;
    this.citacionForm = {
      asunto: `Citación por reporte ${item.id}`,
      fechaCita: sumarDiasIso(fechaHoyIso(), 1),
      horaCita: '10:00',
      mensaje: `Se le cita a la oficina de administración para tratar el reporte ${item.id}: "${item.asunto}".`,
    };
    this.isCitacionModalOpen = true;
  }

  closeCitacionModal(): void {
    if (this.guardando) return;
    this.isCitacionModalOpen = false;
    this.selectedIncidencia = null;
  }

  /** Registra la citación como notificación para el remitente en SafeFlow. */
  enviarCitacion(): void {
    const item = this.selectedIncidencia;
    const form = this.citacionForm;
    if (!item) return;

    if (!form.asunto.trim() || !form.fechaCita || !form.horaCita || !form.mensaje.trim()) {
      this.mostrarFeedback('Revise el formulario', 'Complete asunto, fecha, hora y mensaje.', 'error');
      return;
    }
    if (form.fechaCita < fechaHoyIso()) {
      this.mostrarFeedback('Revise el formulario', 'La fecha de la citación no puede estar en el pasado.', 'error');
      return;
    }

    this.guardando = true;
    this.reportesService
      .enviarCitacion({
        tipo: 'Citación',
        numero_documento: item.docRemitente,
        mensaje: `${form.asunto.trim()} — ${form.fechaCita} a las ${form.horaCita}. ${form.mensaje.trim()}`,
      })
      .subscribe({
        next: () => {
          this.guardando = false;
          this.isCitacionModalOpen = false;
          this.selectedIncidencia = null;
          this.mostrarFeedback('Citación enviada', `${item.remitente} la verá en sus notificaciones de SafeFlow.`, 'success');
        },
        error: (err: unknown) => {
          this.guardando = false;
          this.mostrarFeedback('No se envió la citación', mensajeDeError(err, 'Error al enviar'), 'error');
        },
      });
  }

  closeFeedback(): void {
    this.feedback.set(null);
  }

  private mostrarFeedback(title: string, message: string, type: Feedback['type']): void {
    this.feedback.set({ title, message, type });
    this.cdr.markForCheck();
  }

  private citacionVacia(): CitacionForm {
    return { asunto: '', fechaCita: '', horaCita: '', mensaje: '' };
  }
}
