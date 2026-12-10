import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { Modal } from '@shared/components/modal/modal';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import { EstadoSolicitudApi, ParqueaderoApi, VehiculoApi } from '../../../core/models/admin-api.model';
import {
  diasDesde,
  etiquetaApartamento,
  mensajeDeError,
  nombreCompleto,
} from '../../../core/services/admin-api-service';
import { compararApartamentos } from '../../../core/services/residentes-admin-service';
import { SolicitudesAdminService, SolicitudesDatos } from '../../../core/services/solicitudes-admin-service';

type Categoria = 'CARRO' | 'MOTO';
type FiltroEstado = 'TODOS' | EstadoSolicitudApi;

interface AptoOpcion {
  id: number;
  etiqueta: string;
}

/**
 * Solicitud de parqueadero (`novedades/solicitudes`). El backend no enlaza
 * la solicitud con un vehículo ni con un apartamento: se deducen del
 * documento del solicitante (sus vehículos y su apartamento de residencia
 * o de propiedad).
 */
export interface SolicitudItem {
  id: number;
  posicion: number | null;
  docResidente: string;
  residenteNombre: string;
  torreApto: string;
  apartamentos: AptoOpcion[];
  descripcion: string;
  tipoVehiculo: string;
  marcaVehiculo: string;
  placaVehiculo: string;
  categoriaEspacio: Categoria | null;
  fechaSolicitud: string;
  diasEspera: number;
  estado: EstadoSolicitudApi;
  telefono: string;
}

interface CeldaLibre {
  numero: string;
  tipo: string;
}

interface Feedback {
  title: string;
  message: string;
  type: 'success' | 'error';
}

@Component({
  selector: 'app-solicitudes',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, Modal, EstadoCargaComponent],
  templateUrl: './solicitudes.html',
  styleUrls: ['./solicitudes.scss'],
})
export class SolicitudesComponent implements OnInit {
  private readonly solicitudesService = inject(SolicitudesAdminService);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  cargando = true;
  error: string | null = null;
  guardando = false;
  feedback = signal<Feedback | null>(null);

  solicitudes: SolicitudItem[] = [];
  private celdasLibres: CeldaLibre[] = [];
  clasesVehiculo: string[] = [];

  searchQuery = '';
  filtroEstado: FiltroEstado = 'Pendiente';
  filtroTipoVehiculo = 'TODOS';

  isActionMenuOpenId: number | null = null;
  isAsignarModalOpen = false;
  isPerfilModalOpen = false;
  isRechazoModalOpen = false;
  selectedSolicitud: SolicitudItem | null = null;
  selectedEspacioCelda = '';
  selectedAptoId: number | null = null;

  ngOnInit(): void {
    this.cargarSolicitudes();
  }

  cargarSolicitudes(): void {
    this.cargando = true;
    this.error = null;

    this.solicitudesService.cargarSolicitudes().subscribe({
      next: (datos) => {
        this.procesarDatos(datos);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.error = mensajeDeError(err, 'No se pudieron cargar las solicitudes');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  private procesarDatos(datos: SolicitudesDatos): void {
    const personas = new Map(datos.personas.map((p) => [p.num_documento, p]));
    const apartamentos = [...datos.apartamentos].sort(compararApartamentos);

    const telefonos = new Map<string, string>();
    for (const t of datos.telefonos) if (!telefonos.has(t.doc_persona)) telefonos.set(t.doc_persona, t.telefono);

    const vehiculosPorDoc = new Map<string, VehiculoApi[]>();
    for (const v of datos.vehiculos) {
      const lista = vehiculosPorDoc.get(v.doc_propietario) ?? [];
      lista.push(v);
      vehiculosPorDoc.set(v.doc_propietario, lista);
    }

    // Apartamento donde vive (primero) y los que tiene en propiedad.
    const aptosDe = (doc: string): AptoOpcion[] => {
      const ids = new Set<number>();
      for (const r of datos.residentes) if (r.numero_documento === doc) ids.add(r.id_apartamento);
      for (const a of apartamentos) if (a.doc_propietario === doc) ids.add(a.id_apartamento);
      return apartamentos
        .filter((a) => ids.has(a.id_apartamento))
        .map((a) => ({ id: a.id_apartamento, etiqueta: etiquetaApartamento(a) }));
    };

    // La posición en la lista de espera la da la antigüedad de las pendientes.
    const pendientesOrdenadas = datos.solicitudes
      .filter((s) => s.estado_solicitud === 'Pendiente')
      .sort((a, b) => a.fecha_solicitud.localeCompare(b.fecha_solicitud) || a.id_solicitud - b.id_solicitud);
    const posiciones = new Map(pendientesOrdenadas.map((s, i) => [s.id_solicitud, i + 1]));

    this.solicitudes = datos.solicitudes
      .map((s) => {
        const vehiculo = vehiculosPorDoc.get(s.doc_persona)?.[0];
        const aptos = aptosDe(s.doc_persona);
        return {
          id: s.id_solicitud,
          posicion: posiciones.get(s.id_solicitud) ?? null,
          docResidente: s.doc_persona,
          residenteNombre: nombreCompleto(personas.get(s.doc_persona)) || `Documento ${s.doc_persona}`,
          torreApto: aptos.map((a) => a.etiqueta).join(', ') || 'Sin apartamento',
          apartamentos: aptos,
          descripcion: s.descripcion,
          tipoVehiculo: vehiculo?.clase_vehiculo || 'Sin vehículo registrado',
          marcaVehiculo: vehiculo ? [vehiculo.linea, vehiculo.modelo].filter(Boolean).join(' ') : '',
          placaVehiculo: vehiculo?.placa ?? '',
          categoriaEspacio: vehiculo ? this.categoriaDe(vehiculo) : null,
          fechaSolicitud: s.fecha_solicitud,
          diasEspera: diasDesde(s.fecha_solicitud),
          estado: s.estado_solicitud,
          telefono: telefonos.get(s.doc_persona) ?? '',
        };
      })
      .sort((a, b) => (a.posicion ?? Infinity) - (b.posicion ?? Infinity) || b.fechaSolicitud.localeCompare(a.fechaSolicitud));

    this.clasesVehiculo = [...new Set(datos.vehiculos.map((v) => v.clase_vehiculo).filter(Boolean))].sort();
    this.celdasLibres = datos.parqueaderos
      .filter((p) => this.esCeldaLibre(p))
      .map((p) => ({ numero: p.id_parqueadero, tipo: p.tipo_celda }))
      .sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true }));
  }

  private categoriaDe(vehiculo: VehiculoApi): Categoria {
    const texto = `${vehiculo.clase_vehiculo} ${vehiculo.tipo}`.toLowerCase();
    return texto.includes('moto') ? 'MOTO' : 'CARRO';
  }

  private esCeldaLibre(p: ParqueaderoApi): boolean {
    return p.estado?.toLowerCase() === 'disponible' && p.id_apto_asignado === null;
  }

  // ==========================================================================
  // Vista
  // ==========================================================================

  get filteredSolicitudes(): SolicitudItem[] {
    const q = this.searchQuery.toLowerCase().trim();
    return this.solicitudes.filter((s) => {
      const estadoOk = this.filtroEstado === 'TODOS' || s.estado === this.filtroEstado;
      const tipoOk = this.filtroTipoVehiculo === 'TODOS' || s.tipoVehiculo === this.filtroTipoVehiculo;
      const busquedaOk =
        !q ||
        s.residenteNombre.toLowerCase().includes(q) ||
        s.placaVehiculo.toLowerCase().includes(q) ||
        s.torreApto.toLowerCase().includes(q) ||
        s.docResidente.includes(q);
      return estadoOk && tipoOk && busquedaOk;
    });
  }

  get siguienteEnTurno(): SolicitudItem | null {
    return this.solicitudes.find((s) => s.posicion === 1) ?? null;
  }

  get espaciosDisponiblesCount(): number {
    return this.celdasLibres.length;
  }

  get solicitudesEnEsperaCount(): number {
    return this.solicitudes.filter((s) => s.estado === 'Pendiente').length;
  }

  get promedioEsperaTexto(): string {
    const pendientes = this.solicitudes.filter((s) => s.estado === 'Pendiente');
    if (pendientes.length === 0) return 'Sin espera';
    const promedio = Math.round(pendientes.reduce((t, s) => t + s.diasEspera, 0) / pendientes.length);
    return promedio === 1 ? '1 Día' : `${promedio} Días`;
  }

  /** Celdas libres del tipo que necesita el vehículo (todas si no tiene vehículo). */
  get espaciosDisponiblesParaAsignar(): CeldaLibre[] {
    const categoria = this.selectedSolicitud?.categoriaEspacio;
    if (!categoria) return this.celdasLibres;
    return this.celdasLibres.filter((c) => (c.tipo.toLowerCase() === 'moto') === (categoria === 'MOTO'));
  }

  claseEstado(estado: EstadoSolicitudApi): string {
    return estado.toLowerCase();
  }

  // ==========================================================================
  // Menú de acciones
  // ==========================================================================

  toggleActionMenu(id: number, event: Event): void {
    event.stopPropagation();
    this.isActionMenuOpenId = this.isActionMenuOpenId === id ? null : id;
  }

  closeActionMenu(): void {
    this.isActionMenuOpenId = null;
  }

  openPerfilModal(item: SolicitudItem | null = this.siguienteEnTurno): void {
    if (!item) return;
    this.closeActionMenu();
    this.selectedSolicitud = item;
    this.isPerfilModalOpen = true;
  }

  closePerfilModal(): void {
    this.isPerfilModalOpen = false;
    this.selectedSolicitud = null;
  }

  contactarResidente(item: SolicitudItem): void {
    this.closeActionMenu();
    if (!item.telefono) {
      this.mostrarFeedback('Sin teléfono', `${item.residenteNombre} no tiene un teléfono registrado.`, 'error');
      return;
    }
    window.location.href = `tel:${item.telefono}`;
  }

  // ==========================================================================
  // Asignación
  // ==========================================================================

  openAsignarModal(item: SolicitudItem | null = this.siguienteEnTurno): void {
    if (!item) return;
    this.closeActionMenu();
    if (item.estado !== 'Pendiente') {
      this.mostrarFeedback('Solicitud cerrada', `La solicitud ya está ${item.estado.toLowerCase()}.`, 'error');
      return;
    }
    this.selectedSolicitud = item;
    this.selectedEspacioCelda = '';
    this.selectedAptoId = item.apartamentos[0]?.id ?? null;
    this.isAsignarModalOpen = true;
  }

  closeAsignarModal(): void {
    if (this.guardando) return;
    this.isAsignarModalOpen = false;
    this.selectedSolicitud = null;
  }

  confirmarAsignacion(): void {
    const item = this.selectedSolicitud;
    const celda = this.selectedEspacioCelda;
    const idApartamento = this.selectedAptoId;
    if (!item || !celda) return;
    if (idApartamento === null) {
      this.mostrarFeedback(
        'Falta el apartamento',
        'El solicitante no está vinculado a ningún apartamento. Regístrelo como residente antes de asignarle una celda.',
        'error',
      );
      return;
    }

    this.guardando = true;
    this.solicitudesService
      .asignarCelda({ idSolicitud: item.id, idParqueadero: celda, idApartamento, docResidente: item.docResidente })
      .subscribe({
        next: (notificado) => {
          this.guardando = false;
          this.isAsignarModalOpen = false;
          this.selectedSolicitud = null;
          this.mostrarFeedback(
            'Celda asignada',
            `Se asignó la celda ${celda} a ${item.residenteNombre}.` +
              (notificado ? ' El residente fue notificado.' : ' No se pudo notificar al residente.'),
            'success',
          );
          this.cargarSolicitudes();
        },
        error: (err: unknown) => {
          this.guardando = false;
          this.mostrarFeedback('No se completó la asignación', mensajeDeError(err, 'Error al asignar la celda'), 'error');
          // La celda pudo quedar asignada aunque fallara el cambio de estado.
          this.cargarSolicitudes();
        },
      });
  }

  // ==========================================================================
  // Rechazo
  // ==========================================================================

  rechazarSolicitud(item: SolicitudItem): void {
    this.closeActionMenu();
    if (item.estado !== 'Pendiente') {
      this.mostrarFeedback('Solicitud cerrada', `La solicitud ya está ${item.estado.toLowerCase()}.`, 'error');
      return;
    }
    this.selectedSolicitud = item;
    this.isRechazoModalOpen = true;
  }

  closeRechazoModal(): void {
    if (this.guardando) return;
    this.isRechazoModalOpen = false;
    this.selectedSolicitud = null;
  }

  confirmarRechazo(): void {
    const item = this.selectedSolicitud;
    if (!item) return;

    this.guardando = true;
    this.solicitudesService.rechazar(item.id, item.docResidente).subscribe({
      next: (notificado) => {
        this.guardando = false;
        this.isRechazoModalOpen = false;
        this.selectedSolicitud = null;
        this.mostrarFeedback(
          'Solicitud rechazada',
          `La solicitud de ${item.residenteNombre} fue rechazada.` +
            (notificado ? ' El residente fue notificado.' : ' No se pudo notificar al residente.'),
          'success',
        );
        this.cargarSolicitudes();
      },
      error: (err: unknown) => {
        this.guardando = false;
        this.mostrarFeedback('No se rechazó la solicitud', mensajeDeError(err, 'Error al rechazar'), 'error');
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
}
