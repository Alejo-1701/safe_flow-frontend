import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { finalize } from 'rxjs';
import { NavbarComponent } from '../../../../shared/components/navbar/navbar';
import { StatCardComponent } from '../../../../shared/components/stat-card/stat-card';
import { CardWidgetComponent } from '../../../../shared/components/card-widget/card-widget.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { Modal } from '../../../../shared/components/modal/modal';
import { AuthService } from '../../../../core/services/auth.service';
import { PropietarioService } from '../../../../core/services/propietario.service';
import { ApartamentoPropietario } from '../../../../core/models/propietario.model';
import { Residencia } from '../../../../core/models/user.model';

@Component({
  selector: 'app-propietario-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, NavbarComponent, StatCardComponent, CardWidgetComponent, StatusBadgeComponent, Modal, FormsModule],
  templateUrl: './propietario-dashboard.component.html',
  styleUrl: './propietario-dashboard.component.scss'
})
export class PropietarioDashboardComponent implements OnInit {
  constructor(
    public router: Router,
    private cdr: ChangeDetectorRef,
    private readonly authService: AuthService,
    private readonly propietarioService: PropietarioService,
  ) {
    const user = this.authService.session();
    if (user) {
      this.userName = user.nombreCompleto;
      this.docPropietario = user.numDocumento;
      this.residencia = user.esResidente ? user.residencia : null;
    }
  }

  userName = '';
  docPropietario = '';
  /** Apartamento donde vive el propietario, si además es residente. */
  residencia: Residencia | null = null;
  primerNombre = '';
  segundoNombre = '';
  primerApellido = '';
  segundoApellido = '';
  showUpdateModal = false;
  showSuccessModal = false;
  cargando = false;
  error = '';

  propiedades: ApartamentoPropietario[] = [];
  residentesResumen: { nombre: string; apt: string; esUsted: boolean }[] = [];

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    if (!this.docPropietario) {
      this.error = 'No se encontró la sesión del propietario.';
      return;
    }
    this.cargando = true;
    this.error = '';
    this.propietarioService.misApartamentos(this.docPropietario)
      .pipe(finalize(() => { this.cargando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (data) => {
          this.propiedades = data ?? [];
          this.residentesResumen = this.propiedades.flatMap((p) =>
            (p.residentes || []).map((r) => ({
              nombre: r.nombre_completo,
              apt: `Torre ${p.torre} - ${p.numero_apto}`,
              esUsted: r.num_documento === this.docPropietario,
            }))
          );
        },
        error: () => {
          this.error = 'No se pudieron cargar las propiedades.';
          this.propiedades = [];
          this.residentesResumen = [];
        },
      });
  }

  get propiedadesPreview(): ApartamentoPropietario[] {
    return this.propiedades.slice(0, 2);
  }

  /** La residencia solo se puede abrir si es uno de sus apartamentos ya cargados. */
  get residenciaEsPropia(): boolean {
    const id = this.residencia?.id_apartamento;
    return id !== undefined && this.propiedades.some((p) => p.id_apartamento === id);
  }

  verResidencia(): void {
    if (this.residencia && this.residenciaEsPropia) {
      this.router.navigate(['/propietario/unidad', this.residencia.id_apartamento]);
    }
  }

  get totalPropiedades(): number {
    return this.propiedades.length;
  }

  nombreUnidad(p: ApartamentoPropietario): string {
    return `Torre ${p.torre} - Apt ${p.numero_apto}`;
  }

  ocupado(p: ApartamentoPropietario): boolean {
    return (p.residentes?.length ?? 0) > 0;
  }

  residenteLabel(p: ApartamentoPropietario): string {
    const rs = p.residentes || [];
    if (rs.length === 0) return 'Sin residente asignado';
    const nombres = rs.map((r) =>
      r.num_documento === this.docPropietario ? `${r.nombre_completo} (usted)` : r.nombre_completo,
    );
    if (nombres.length === 1) return `Residente: ${nombres[0]}`;
    return `Residentes: ${nombres.join(', ')}`;
  }

  private capitalize(text: string): string {
    if (!text) return '';
    return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  }

  abrirModalActualizacion() {
    const partes = this.userName.split(' ');
    this.primerNombre = this.capitalize(partes[0] || '');
    this.primerApellido = this.capitalize(partes[1] || '');
    this.segundoNombre = '';
    this.segundoApellido = '';
    this.showUpdateModal = true;
  }

  cerrarModalActualizacion() { this.showUpdateModal = false; }

  guardarDatos() {
    this.primerNombre = this.capitalize(this.primerNombre);
    this.segundoNombre = this.capitalize(this.segundoNombre);
    this.primerApellido = this.capitalize(this.primerApellido);
    this.segundoApellido = this.capitalize(this.segundoApellido);
    this.userName = `${this.primerNombre} ${this.primerApellido}`.trim();
    this.showUpdateModal = false;
    this.showSuccessModal = true;
    this.cdr.detectChanges();
  }

  cerrarModalExito() { this.showSuccessModal = false; }

  onAdministrarInquilinos(): void {
    this.router.navigate(['/propietario/gestionar-inquilinos']);
  }
}
