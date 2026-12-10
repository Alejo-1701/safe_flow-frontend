import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { finalize } from 'rxjs';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge';
import { PropietarioService } from '../../../core/services/propietario.service';
import { InquilinoPropietario } from '../../../core/models/propietario.model';

@Component({
  selector: 'app-gestionar-inquilinos',
  standalone: true,
  imports: [CommonModule, RouterModule, StatusBadgeComponent],
  templateUrl: './gestionar-inquilinos.component.html',
  styleUrls: ['./gestionar-inquilinos.component.scss']
})
export class GestionarInquilinosComponent implements OnInit {
  inquilinos: InquilinoPropietario[] = [];
  cargando = false;
  error = '';

  constructor(
    private readonly propietarioService: PropietarioService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.cargando = true;
    this.propietarioService.misInquilinos()
      .pipe(finalize(() => { this.cargando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (data) => { this.inquilinos = data ?? []; },
        error: () => { this.error = 'No se pudieron cargar los inquilinos.'; },
      });
  }
}
