import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Aviso de carga o de error para las pantallas que consultan el backend.
 *
 * Uso:
 *   <app-estado-carga [cargando]="cargando" [error]="error" (reintentar)="cargar()" />
 *
 * No se muestra nada cuando no hay carga ni error.
 */
@Component({
  selector: 'app-estado-carga',
  standalone: true,
  templateUrl: './estado-carga.html',
  styleUrls: ['./estado-carga.scss'],
})
export class EstadoCargaComponent {
  @Input() cargando = false;
  @Input() error: string | null = null;
  @Input() textoCarga = 'Cargando información...';

  @Output() reintentar = new EventEmitter<void>();
}
