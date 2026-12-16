import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

import { FormFieldComponent, FieldConfig } from '../../../../shared/components/form-field/form-field';
import { AdminApiService, mensajeDeError } from '../../../../core/services/admin-api-service';
import { AuthService } from '../../../../core/services/auth.service';

/**
 * "Registrar Nuevo Vehículo" como modal del Portal Residente.
 *
 * Recoge los datos básicos del vehículo y lo registra en el backend
 * asociado al documento del usuario autenticado.
 */
@Component({
  selector: 'app-modal-registro-vehiculo',
  standalone: true,
  imports: [CommonModule, FormFieldComponent],
  templateUrl: './modal-registro-vehiculo.html',
  styleUrl: './modal-registro-vehiculo.scss',
})
export class ModalRegistroVehiculoComponent {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);

  @Input() open = false;
  @Output() cerrado = new EventEmitter<void>();
  @Output() registrado = new EventEmitter<void>();

  readonly guardando = signal(false);
  readonly mensajeError = signal('');
  readonly mensajeOk = signal('');

  vehicleFields: FieldConfig[] = [
    {
      key: 'plate',
      label: 'Número de Placa',
      type: 'text',
      placeholder: 'ABC123',
      maxLength: 10,
    },
    {
      key: 'type',
      label: 'Tipo de Vehículo',
      type: 'select',
      value: 'Carro',
      options: [
        { label: 'Carro', value: 'Carro' },
        { label: 'Moto', value: 'Moto' },
        { label: 'Camioneta', value: 'Camioneta' },
        { label: 'Bicicleta', value: 'Bicicleta' },
      ],
      uppercase: false,
    },
    {
      key: 'brand',
      label: 'Marca / Línea',
      type: 'text',
      placeholder: 'ej. Toyota Corolla',
      uppercase: false,
    },
    {
      key: 'model',
      label: 'Modelo (año)',
      type: 'text',
      placeholder: 'ej. 2024',
      maxLength: 4,
      uppercase: false,
    },
    {
      key: 'color',
      label: 'Color',
      type: 'text',
      placeholder: 'ej. Blanco',
      uppercase: false,
    },
  ];

  /** Valor del campo "Color" que alimenta el indicador de la derecha. */
  readonly colorPreview = signal('');

  onFormInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (target?.id !== 'color') {
      return;
    }
    this.colorPreview.set(this.toCssColor(target.value));
  }

  onRegisterVehicle(payload: {
    plate?: string;
    type?: string;
    brand?: string;
    model?: string;
    color?: string;
  }): void {
    const doc = this.auth.session()?.numDocumento;
    if (!doc) {
      this.mensajeError.set('No se encontró la sesión del usuario.');
      return;
    }

    const placa = (payload.plate ?? '').trim().toUpperCase();
    const clase = (payload.type ?? 'Carro').trim();
    const marcaLinea = (payload.brand ?? '').trim();
    const modeloAnio = this.parseModelo(payload.model);
    const color = (payload.color ?? '').trim() || 'No especificado';

    if (!placa) {
      this.mensajeError.set('La placa es obligatoria.');
      return;
    }

    const cuerpo = {
      placa,
      numero_chasis: this.generarChasis(placa),
      tipo: clase,
      linea: marcaLinea || clase,
      modelo: modeloAnio,
      cilindraje: 0,
      color,
      servicio: 'Particular',
      clase_vehiculo: this.mapClaseVehiculo(clase),
      doc_propietario: doc,
    };

    this.guardando.set(true);
    this.mensajeError.set('');
    this.mensajeOk.set('');

    this.api.crear('vehiculos/', cuerpo).subscribe({
      next: () => {
        this.guardando.set(false);
        this.mensajeOk.set(`Vehículo ${placa} registrado correctamente.`);
        this.registrado.emit();
        // Cierra el modal tras un breve momento para que el usuario vea el éxito.
        setTimeout(() => {
          this.mensajeOk.set('');
          this.colorPreview.set('');
          this.cerrado.emit();
        }, 800);
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.mensajeError.set(mensajeDeError(error, 'No se pudo registrar el vehículo'));
      },
    });
  }

  /** Cierra el modal (botón "Cancelar" del formulario). */
  onCancel(): void {
    if (this.guardando()) return;
    this.mensajeError.set('');
    this.mensajeOk.set('');
    this.cerrado.emit();
  }

  private parseModelo(valor: unknown): number {
    const n = Number.parseInt(String(valor ?? '').trim(), 10);
    if (Number.isFinite(n) && n >= 1900 && n <= 2100) return n;
    return new Date().getFullYear();
  }

  private mapClaseVehiculo(tipo: string): string {
    const normalizado = tipo.toLowerCase();
    if (normalizado.includes('moto')) return 'Motocicleta';
    if (normalizado.includes('camioneta')) return 'Camioneta';
    if (normalizado.includes('bicicleta')) return 'Bicicleta';
    return 'Automovil';
  }

  private generarChasis(placa: string): string {
    const sufijo = Date.now().toString(36).toUpperCase().slice(-8);
    return `CH-${placa}-${sufijo}`.slice(0, 30);
  }

  private toCssColor(value: string): string {
    const color = value.trim().slice(0, 40);
    if (/url\s*\(/i.test(color)) {
      return '';
    }
    return /^[a-zA-Z#][a-zA-Z0-9#(),.%\s-]*$/.test(color) ? color : '';
  }
}
