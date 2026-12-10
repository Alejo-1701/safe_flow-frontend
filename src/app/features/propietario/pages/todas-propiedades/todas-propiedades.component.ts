import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { finalize } from 'rxjs';
import { NavbarComponent } from '../../../../shared/components/navbar/navbar';
import { CardWidgetComponent } from '../../../../shared/components/card-widget/card-widget.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { AuthService } from '../../../../core/services/auth.service';
import { PropietarioService } from '../../../../core/services/propietario.service';
import { ApartamentoPropietario } from '../../../../core/models/propietario.model';

@Component({
  selector: 'app-todas-propiedades',
  standalone: true,
  imports: [CommonModule, RouterModule, NavbarComponent, CardWidgetComponent, StatusBadgeComponent],
  templateUrl: './todas-propiedades.component.html',
  styleUrls: ['./todas-propiedades.component.scss']
})
export class TodasPropiedadesComponent implements OnInit {
  constructor(
    public router: Router,
    private readonly authService: AuthService,
    private readonly propietarioService: PropietarioService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  propiedades: ApartamentoPropietario[] = [];
  cargando = false;
  error = '';
  userName = '';

  ngOnInit(): void {
    const user = this.authService.session();
    this.userName = user?.nombreCompleto ?? '';
    const doc = user?.numDocumento;
    if (!doc) { this.error = 'Sesión no encontrada.'; return; }
    this.cargando = true;
    this.propietarioService.misApartamentos(doc)
      .pipe(finalize(() => { this.cargando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (data) => { this.propiedades = data ?? []; },
        error: () => { this.error = 'No se pudieron cargar las propiedades.'; },
      });
  }

  nombreUnidad(p: ApartamentoPropietario): string { return `Torre ${p.torre} - Apt ${p.numero_apto}`; }
  ocupado(p: ApartamentoPropietario): boolean { return (p.residentes?.length ?? 0) > 0; }
  residenteLabel(p: ApartamentoPropietario): string {
    const rs = p.residentes || [];
    if (rs.length === 0) return 'Sin residente asignado';
    if (rs.length === 1) return `Residente: ${rs[0].nombre_completo}`;
    return `Residentes: ${rs.map(r => r.nombre_completo).join(', ')}`;
  }
}
