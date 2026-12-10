import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { Modal } from '../../../../shared/components/modal/modal';
import { PropietarioService } from '../../../../core/services/propietario.service';
import { PersonaBusqueda } from '../../../../core/models/propietario.model';

@Component({
  selector: 'app-asignar-inquilino',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, Modal],
  templateUrl: './asignar-inquilino.component.html',
  styleUrls: ['./asignar-inquilino.component.scss']
})
export class AsignarInquilinoComponent implements OnInit {
  unidadNombre = '';
  idApartamento = 0;
  documento = '';
  residenteEncontrado: PersonaBusqueda | null = null;
  buscando = false;
  guardando = false;
  mensajeError = '';
  showSuccessModal = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private readonly propietarioService: PropietarioService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.unidadNombre = this.route.snapshot.queryParams['unidad'] || 'Unidad';
    this.idApartamento = Number(this.route.snapshot.paramMap.get('id')) || 0;
  }

  buscarResidente(): void {
    if (!this.documento.trim()) return;
    this.buscando = true;
    this.mensajeError = '';
    this.residenteEncontrado = null;
    this.propietarioService.buscarPersona(this.documento)
      .pipe(finalize(() => { this.buscando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (p) => { this.residenteEncontrado = p; },
        error: (err) => {
          this.mensajeError = err?.status === 404
            ? 'Residente no encontrado. Verifique el número de documento.'
            : 'No se pudo realizar la búsqueda.';
        },
      });
  }

  volver(): void { this.router.navigate(['/propietario']); }
  cancelar(): void { this.volver(); }

  confirmar(): void {
    if (!this.residenteEncontrado || !this.idApartamento) return;
    this.guardando = true;
    this.mensajeError = '';
    this.propietarioService.asignarResidente(this.residenteEncontrado.num_documento, this.idApartamento)
      .pipe(finalize(() => { this.guardando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: () => { this.showSuccessModal = true; },
        error: (err) => {
          this.mensajeError = err?.error?.detail || 'No se pudo asignar el residente.';
        },
      });
  }

  cerrarModalExito(): void {
    this.showSuccessModal = false;
    this.router.navigate(['/propietario']);
  }
}
