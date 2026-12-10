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
    }
  }

  userName = '';
  docPropietario = '';
  primerNombre = '';
  segundoNombre = '';
  primerApellido = '';
  segundoApellido = '';
  showUpdateModal = false;
  showSuccessModal = false;
  cargando = false;
  error = '';

  propiedades: ApartamentoPropietario[] = [];
  residentesResumen: { nombre: string; apt: string }[] = [];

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
    if (rs.length === 1) return `Residente: ${rs[0].nombre_completo}`;
    return `Residentes: ${rs.map(r => r.nombre_completo).join(', ')}`;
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
