import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { StatCardComponent } from '@shared/components/stat-card/stat-card';
import { Modal } from '@shared/components/modal/modal';
import { RegistroUsuarioComponent } from './registro-usuario/registro-usuario';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import { ApartamentoApi } from '../../../core/models/admin-api.model';
import { emailValido, iniciales, mensajeDeError, telefonoValido } from '../../../core/services/admin-api-service';
import {
  CambiosResidente,
  ResidenteDirectorio,
  ResidentesAdminService,
} from '../../../core/services/residentes-admin-service';

export interface ResidentItem {
  documento: string;
  nombre: string;
  iniciales: string;
  /** Torre tal como está en la base ("A"). */
  torre: string;
  apto: string;
  idApartamento: number | null;
  vehiculos: string[];
  telefono: string;
  email: string;
  primerNombre: string;
  segundoNombre: string;
  primerApellido: string;
  segundoApellido: string;
}

interface Feedback {
  title: string;
  message: string;
  type: 'success' | 'error';
}

@Component({
  selector: 'app-residentes',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, StatCardComponent, Modal, EstadoCargaComponent, RegistroUsuarioComponent],
  templateUrl: './residentes.html',
  styleUrls: ['./residentes.scss'],
})
export class ResidentesComponent implements OnInit {
  private readonly residentesService = inject(ResidentesAdminService);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  cargando = true;
  error: string | null = null;
  guardando = false;
  feedback = signal<Feedback | null>(null);
  readonly registroAbierto = signal(false);

  searchTerm = '';
  selectedTorre = 'TODAS';
  selectedApto = 'TODOS';
  torresDisponibles: string[] = [];
  apartamentos: ApartamentoApi[] = [];

  currentPage = 1;
  readonly pageSize = 6;

  residentsList: ResidentItem[] = [];
  totalResidentesCount = '0';

  isDetailModalOpen = false;
  isEditing = false;
  selectedResident: ResidentItem | null = null;
  editableResident: ResidentItem | null = null;

  ngOnInit(): void {
    this.cargarResidentes();
  }

  cargarResidentes(): void {
    this.cargando = true;
    this.error = null;

    this.residentesService.cargarDirectorio().subscribe({
      next: (directorio) => {
        this.apartamentos = directorio.apartamentos;
        this.torresDisponibles = [...new Set(directorio.apartamentos.map((a) => a.torre))];
        this.residentsList = directorio.residentes.map((r) => this.aItem(r));
        this.totalResidentesCount = this.residentsList.length.toLocaleString('es-CO');
        if (this.currentPage > this.totalPages) this.currentPage = 1;
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.error = mensajeDeError(err, 'No se pudo cargar el directorio de residentes');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  private aItem(r: ResidenteDirectorio): ResidentItem {
    return {
      documento: r.documento,
      nombre: r.nombre,
      iniciales: iniciales(r.nombre),
      torre: r.apartamento?.torre ?? '',
      apto: r.apartamento?.numero_apto ?? '',
      idApartamento: r.apartamento?.id_apartamento ?? null,
      vehiculos: r.placas,
      telefono: r.telefono,
      email: r.email,
      primerNombre: r.persona?.primer_nombre ?? '',
      segundoNombre: r.persona?.segundo_nombre ?? '',
      primerApellido: r.persona?.primer_apellido ?? '',
      segundoApellido: r.persona?.segundo_apellido ?? '',
    };
  }

  // ==========================================================================
  // Filtros y paginación
  // ==========================================================================

  /** Apartamentos del filtro: si hay torre elegida, solo los de esa torre. */
  get aptosDisponibles(): string[] {
    const aptos = this.apartamentos
      .filter((a) => this.selectedTorre === 'TODAS' || a.torre === this.selectedTorre)
      .map((a) => a.numero_apto);
    return [...new Set(aptos)];
  }

  get filteredResidents(): ResidentItem[] {
    const term = this.searchTerm.toLowerCase().trim();
    return this.residentsList.filter((res) => {
      const coincideBusqueda =
        !term ||
        res.nombre.toLowerCase().includes(term) ||
        res.apto.toLowerCase().includes(term) ||
        res.telefono.includes(term) ||
        res.documento.includes(term) ||
        res.vehiculos.some((placa) => placa.toLowerCase().includes(term));
      const coincideTorre = this.selectedTorre === 'TODAS' || res.torre === this.selectedTorre;
      const coincideApto = this.selectedApto === 'TODOS' || res.apto === this.selectedApto;
      return coincideBusqueda && coincideTorre && coincideApto;
    });
  }

  get totalPages(): number {
    return Math.ceil(this.filteredResidents.length / this.pageSize) || 1;
  }

  get paginatedResidents(): ResidentItem[] {
    const inicio = (this.currentPage - 1) * this.pageSize;
    return this.filteredResidents.slice(inicio, inicio + this.pageSize);
  }

  get paginationText(): string {
    const total = this.filteredResidents.length;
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

  onTorreFilterChange(): void {
    this.selectedApto = 'TODOS';
    this.currentPage = 1;
  }

  // ==========================================================================
  // Detalle y edición
  // ==========================================================================

  aptosDeTorre(torre: string): ApartamentoApi[] {
    return this.apartamentos.filter((a) => a.torre === torre);
  }

  onEditTorreChange(): void {
    if (this.editableResident) {
      this.editableResident.idApartamento = this.aptosDeTorre(this.editableResident.torre)[0]?.id_apartamento ?? null;
    }
  }

  viewDetail(resident: ResidentItem): void {
    this.selectedResident = resident;
    this.editableResident = { ...resident, vehiculos: [...resident.vehiculos] };
    this.isEditing = false;
    this.isDetailModalOpen = true;
  }

  enableEditMode(): void {
    this.isEditing = true;
  }

  cancelEdit(): void {
    this.isEditing = false;
    if (this.selectedResident) {
      this.editableResident = { ...this.selectedResident, vehiculos: [...this.selectedResident.vehiculos] };
    }
  }

  saveResidentChanges(): void {
    const editado = this.editableResident;
    const original = this.selectedResident;
    if (!editado || !original) return;

    const error = this.validarEdicion(editado);
    if (error) {
      this.mostrarFeedback('Revise el formulario', error, 'error');
      return;
    }

    const cambios: CambiosResidente = { documento: original.documento };
    const persona = {
      primer_nombre: editado.primerNombre.trim(),
      segundo_nombre: editado.segundoNombre.trim() || null,
      primer_apellido: editado.primerApellido.trim(),
      segundo_apellido: editado.segundoApellido.trim(),
    };
    const nombreCambio =
      persona.primer_nombre !== original.primerNombre ||
      (persona.segundo_nombre ?? '') !== original.segundoNombre ||
      persona.primer_apellido !== original.primerApellido ||
      persona.segundo_apellido !== original.segundoApellido;
    if (nombreCambio) cambios.persona = persona;

    if (editado.idApartamento && editado.idApartamento !== original.idApartamento) {
      cambios.idApartamento = editado.idApartamento;
    }
    const telefono = editado.telefono.trim();
    const email = editado.email.trim();
    if (telefono !== original.telefono) cambios.telefono = { anterior: original.telefono, nuevo: telefono };
    if (email !== original.email) cambios.correo = { anterior: original.email, nuevo: email };

    this.guardando = true;
    this.residentesService.actualizarResidente(cambios).subscribe({
      next: () => {
        this.guardando = false;
        this.closeDetailModal();
        this.mostrarFeedback('Cambios guardados', 'La información del residente se actualizó correctamente.', 'success');
        this.cargarResidentes();
      },
      error: (err: unknown) => {
        this.guardando = false;
        this.mostrarFeedback('No se guardaron los cambios', mensajeDeError(err, 'Error al actualizar'), 'error');
        this.cargarResidentes();
      },
    });
  }

  private validarEdicion(r: ResidentItem): string | null {
    if (!r.primerNombre.trim() || !r.primerApellido.trim() || !r.segundoApellido.trim()) {
      return 'Complete el primer nombre y los dos apellidos.';
    }
    if (!r.telefono.trim()) return 'El teléfono es obligatorio.';
    if (!telefonoValido(r.telefono)) return 'El teléfono debe tener entre 7 y 14 dígitos.';
    if (r.email.trim() && !emailValido(r.email)) return 'Ingrese un correo electrónico válido.';
    if (!r.idApartamento) return 'Seleccione el apartamento.';
    return null;
  }

  closeDetailModal(): void {
    if (this.guardando) return;
    this.isDetailModalOpen = false;
    this.isEditing = false;
    this.selectedResident = null;
    this.editableResident = null;
  }

  closeFeedback(): void {
    this.feedback.set(null);
  }

  private mostrarFeedback(title: string, message: string, type: Feedback['type']): void {
    this.feedback.set({ title, message, type });
    this.cdr.markForCheck();
  }
}
