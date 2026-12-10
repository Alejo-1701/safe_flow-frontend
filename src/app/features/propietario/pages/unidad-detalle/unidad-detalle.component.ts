import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs';
import { NavbarComponent } from '../../../../shared/components/navbar/navbar';
import { Modal } from '../../../../shared/components/modal/modal';
import { AuthService } from '../../../../core/services/auth.service';
import { PropietarioService } from '../../../../core/services/propietario.service';
import { ApartamentoPropietario, ResidenteResumen } from '../../../../core/models/propietario.model';

@Component({
  selector: 'app-unidad-detalle',
  standalone: true,
  imports: [CommonModule, RouterModule, NavbarComponent, Modal],
  templateUrl: './unidad-detalle.component.html',
  styleUrls: ['./unidad-detalle.component.scss']
})
export class UnidadDetalleComponent implements OnInit {
  unidad: ApartamentoPropietario | null = null;
  showInhabilitarModal = false;
  cargando = false;
  error = '';
  userName = '';
  procesando = false;

  constructor(
    private route: ActivatedRoute,
    private readonly authService: AuthService,
    private readonly propietarioService: PropietarioService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.userName = this.authService.session()?.nombreCompleto ?? '';
    this.cargar();
  }

  cargar(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id) { this.error = 'Unidad no válida.'; return; }
    this.cargando = true;
    this.error = '';
    this.propietarioService.apartamento(id)
      .pipe(finalize(() => { this.cargando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (u) => { this.unidad = u; },
        error: () => { this.error = 'No se pudo cargar la unidad.'; },
      });
  }

  get nombreUnidad(): string {
    if (!this.unidad) return '';
    return `Torre ${this.unidad.torre} - Apt ${this.unidad.numero_apto}`;
  }

  get ocupado(): boolean {
    return (this.unidad?.residentes?.length ?? 0) > 0;
  }

  get residentePrincipal(): ResidenteResumen | null {
    return this.unidad?.residentes?.[0] ?? null;
  }

  inhabilitarInquilino(): void {
    if (!this.residentePrincipal) return;
    this.showInhabilitarModal = true;
  }

  confirmarInhabilitacion(): void {
    const r = this.residentePrincipal;
    if (!r || !this.unidad) { this.showInhabilitarModal = false; return; }
    this.procesando = true;
    this.propietarioService.desasignarResidente(r.num_documento, this.unidad.id_apartamento)
      .pipe(finalize(() => { this.procesando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: () => { this.showInhabilitarModal = false; this.cargar(); },
        error: () => { this.showInhabilitarModal = false; this.error = 'No se pudo desasignar el residente.'; },
      });
  }
}
