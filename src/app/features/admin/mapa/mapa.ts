import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { StatCardComponent } from '@shared/components/stat-card/stat-card';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import { ParqueaderoApi, VehiculoApi } from '../../../core/models/admin-api.model';
import { etiquetaApartamento, horaCorta, mensajeDeError } from '../../../core/services/admin-api-service';
import { MapaAdminService, MapaDatos } from '../../../core/services/mapa-admin-service';

type EstadoCelda = 'libre' | 'asignado' | 'ocupado';

export interface VehiculoCelda {
  placa: string;
  tipo: string;
  linea: string;
  propietarioNombre: string;
  unidad: string;
  horaEntrada?: string;
}

export interface ParkingSlot {
  numero: string;
  tipo: 'CARRO' | 'MOTO';
  estado: EstadoCelda;
  vehiculo?: VehiculoCelda;
}

@Component({
  selector: 'app-mapa',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, StatCardComponent, EstadoCargaComponent],
  templateUrl: './mapa.html',
  styleUrls: ['./mapa.scss'],
})
export class MapaComponent implements OnInit {
  private readonly mapaService = inject(MapaAdminService);
  private readonly router = inject(Router);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  cargando = true;
  error: string | null = null;

  carSlots: ParkingSlot[] = [];
  motoSlots: ParkingSlot[] = [];

  readonly pageSize = 8;
  currentCarPage = 1;
  currentMotoPage = 1;

  isDetailModalOpen = false;
  selectedSpace: ParkingSlot | null = null;
  searchQuery = '';

  ngOnInit(): void {
    this.cargarMapa();
  }

  cargarMapa(): void {
    this.cargando = true;
    this.error = null;

    this.mapaService.cargarMapa().subscribe({
      next: (datos) => {
        this.construirCeldas(datos);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.error = mensajeDeError(err, 'No se pudo cargar el mapa de parqueo');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  /**
   * Estado de cada celda:
   * - ocupado: hay un registro de acceso sin salida en la celda (o el backend la marca "Ocupado").
   * - asignado: la celda pertenece a un apartamento pero su vehículo está fuera.
   * - libre: sin asignación ni vehículo dentro.
   */
  private construirCeldas(datos: MapaDatos): void {
    const apartamentos = new Map(datos.apartamentos.map((a) => [a.id_apartamento, a]));
    const vehiculos = new Map(datos.vehiculos.map((v) => [v.placa.toUpperCase(), v]));
    const registroPorCelda = new Map(
      datos.registrosActivos.filter((r) => r.celda_asignada).map((r) => [r.celda_asignada!.toUpperCase(), r]),
    );

    // Documentos relacionados con cada apartamento: propietario y residentes.
    const aptoPorDoc = new Map<string, number>();
    for (const apto of datos.apartamentos) aptoPorDoc.set(apto.doc_propietario, apto.id_apartamento);
    for (const res of datos.residentes) aptoPorDoc.set(res.numero_documento, res.id_apartamento);

    const docsPorApto = new Map<number, string[]>();
    for (const [doc, idApto] of aptoPorDoc) {
      docsPorApto.set(idApto, [...(docsPorApto.get(idApto) ?? []), doc]);
    }

    const unidadDe = (doc: string): string => {
      const apto = apartamentos.get(aptoPorDoc.get(doc) ?? -1);
      return apto ? etiquetaApartamento(apto) : 'Visitante / Sin unidad';
    };

    const ordenadas = [...datos.parqueaderos].sort((a, b) =>
      a.id_parqueadero.localeCompare(b.id_parqueadero, 'es', { numeric: true }),
    );

    const carros: ParkingSlot[] = [];
    const motos: ParkingSlot[] = [];

    for (const celda of ordenadas) {
      const codigo = celda.id_parqueadero.toUpperCase();
      const esMoto = celda.tipo_celda.toLowerCase().includes('moto');
      const registro = registroPorCelda.get(codigo);
      const slot: ParkingSlot = { numero: celda.id_parqueadero, tipo: esMoto ? 'MOTO' : 'CARRO', estado: 'libre' };

      if (registro || celda.estado.toLowerCase() === 'ocupado') {
        slot.estado = 'ocupado';
        const vehiculo = registro ? vehiculos.get(registro.placa.toUpperCase()) : undefined;
        slot.vehiculo = this.aVehiculoCelda(
          vehiculo,
          registro?.placa ?? 'Sin registro',
          vehiculo ? unidadDe(vehiculo.doc_propietario) : this.unidadAsignada(celda),
          registro ? horaCorta(registro.hora_entrada) : undefined,
        );
      } else if (celda.id_apto_asignado) {
        slot.estado = 'asignado';
        const vehiculo = this.vehiculoDelApartamento(celda, docsPorApto, datos.vehiculos, esMoto);
        const apto = apartamentos.get(celda.id_apto_asignado);
        slot.vehiculo = this.aVehiculoCelda(vehiculo, vehiculo?.placa ?? 'Sin vehículo', this.unidadAsignada(celda));
        if (!vehiculo && apto?.propietario_nombre) {
          slot.vehiculo.propietarioNombre = apto.propietario_nombre;
        }
      }

      (esMoto ? motos : carros).push(slot);
    }

    this.carSlots = carros;
    this.motoSlots = motos;
    this.ajustarPaginas();
  }

  private unidadAsignada(celda: ParqueaderoApi): string {
    return celda.id_apto_asignado ? celda.apartamento_detalle : 'Visitantes';
  }

  /** Primer vehículo del tipo de la celda que pertenece a alguien del apartamento. */
  private vehiculoDelApartamento(
    celda: ParqueaderoApi,
    docsPorApto: Map<number, string[]>,
    vehiculos: VehiculoApi[],
    esMoto: boolean,
  ): VehiculoApi | undefined {
    const docs = new Set(docsPorApto.get(celda.id_apto_asignado!) ?? []);
    return vehiculos.find(
      (v) => docs.has(v.doc_propietario) && v.clase_vehiculo.toLowerCase().includes('moto') === esMoto,
    );
  }

  private aVehiculoCelda(
    vehiculo: VehiculoApi | undefined,
    placa: string,
    unidad: string,
    horaEntrada?: string,
  ): VehiculoCelda {
    return {
      placa: placa.toUpperCase(),
      tipo: vehiculo?.clase_vehiculo ?? 'Vehículo',
      linea: vehiculo ? `${vehiculo.linea} (${vehiculo.color})` : '',
      propietarioNombre: vehiculo?.propietario_nombre ?? 'Sin propietario registrado',
      unidad,
      horaEntrada,
    };
  }

  // ==========================================================================
  // Búsqueda, estadísticas y paginación
  // ==========================================================================

  private coincide(slot: ParkingSlot): boolean {
    const q = this.searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      slot.numero.toLowerCase().includes(q) ||
      (slot.vehiculo?.placa.toLowerCase().includes(q) ?? false) ||
      (slot.vehiculo?.unidad.toLowerCase().includes(q) ?? false)
    );
  }

  get filteredCarSlots(): ParkingSlot[] {
    return this.carSlots.filter((s) => this.coincide(s));
  }

  get filteredMotoSlots(): ParkingSlot[] {
    return this.motoSlots.filter((s) => this.coincide(s));
  }

  get visibleCarSlots(): ParkingSlot[] {
    const inicio = (this.currentCarPage - 1) * this.pageSize;
    return this.filteredCarSlots.slice(inicio, inicio + this.pageSize);
  }

  get visibleMotoSlots(): ParkingSlot[] {
    const inicio = (this.currentMotoPage - 1) * this.pageSize;
    return this.filteredMotoSlots.slice(inicio, inicio + this.pageSize);
  }

  get totalCarPages(): number {
    return Math.ceil(this.filteredCarSlots.length / this.pageSize) || 1;
  }

  get totalMotoPages(): number {
    return Math.ceil(this.filteredMotoSlots.length / this.pageSize) || 1;
  }

  /** Celdas no libres (con vehículo dentro o asignadas). */
  get occupiedCarsCount(): number {
    return this.carSlots.filter((s) => s.estado !== 'libre').length;
  }

  get occupiedMotosCount(): number {
    return this.motoSlots.filter((s) => s.estado !== 'libre').length;
  }

  get libresCount(): number {
    return [...this.carSlots, ...this.motoSlots].filter((s) => s.estado === 'libre').length;
  }

  get vehiculosDentroCount(): number {
    return [...this.carSlots, ...this.motoSlots].filter((s) => s.estado === 'ocupado').length;
  }

  prevCarPage(): void {
    if (this.currentCarPage > 1) this.currentCarPage--;
  }

  nextCarPage(): void {
    if (this.currentCarPage < this.totalCarPages) this.currentCarPage++;
  }

  prevMotoPage(): void {
    if (this.currentMotoPage > 1) this.currentMotoPage--;
  }

  nextMotoPage(): void {
    if (this.currentMotoPage < this.totalMotoPages) this.currentMotoPage++;
  }

  onSearchChange(): void {
    this.currentCarPage = 1;
    this.currentMotoPage = 1;
  }

  private ajustarPaginas(): void {
    this.currentCarPage = Math.min(this.currentCarPage, this.totalCarPages);
    this.currentMotoPage = Math.min(this.currentMotoPage, this.totalMotoPages);
  }

  // ==========================================================================
  // Interacción
  // ==========================================================================

  goToSolicitudes(): void {
    void this.router.navigate(['/admin/solicitudes']);
  }

  /** Celda libre: ir a asignarla desde solicitudes. Ocupada/asignada: ver detalle. */
  onSpaceClick(space: ParkingSlot): void {
    if (space.estado === 'libre') {
      this.goToSolicitudes();
      return;
    }
    this.selectedSpace = space;
    this.isDetailModalOpen = true;
  }

  closeDetailModal(): void {
    this.isDetailModalOpen = false;
    this.selectedSpace = null;
  }
}
