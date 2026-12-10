import { Component, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';

let siguienteId = 0;

@Component({
  standalone: true,
  imports: [CommonModule],
  selector: 'app-modal',
  styleUrl: './modal.scss',
  templateUrl: './modal.html',
})
export class Modal implements OnInit, OnDestroy {
  @Input() title: string = '';
  /** Texto principal del diálogo. También se puede proyectar contenido con <ng-content>. */
  @Input() message: string = '';
  @Input() type: 'success' | 'error' = 'success';
  @Input() buttonText: string = 'Continuar';

  @Output() close = new EventEmitter<void>();

  // DOCUMENT en lugar del global `document`: funciona también durante el render en servidor (SSR).
  private readonly document = inject(DOCUMENT);

  private readonly id = siguienteId++;
  readonly tituloId = `modal-titulo-${this.id}`;
  readonly mensajeId = `modal-mensaje-${this.id}`;

  ngOnInit() {
    this.document.body.style.overflow = 'hidden';
  }

  ngOnDestroy() {
    this.document.body.style.overflow = '';
  }

  /** Escape cierra el diálogo, como espera cualquier usuario de teclado. */
  @HostListener('document:keydown.escape')
  onClose() {
    this.close.emit();
  }
}
