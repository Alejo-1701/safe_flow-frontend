import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { ParkingSyncService, VisitorParkingSlot } from '@shared/services/parking-sync.service';
import { Parqueadero, RegistroAcceso } from '../../../core/models/guardia.model';
import { GuardiaService } from '../../../core/services/guardia.service';

@Component({
  selector: 'app-visitor-parking-map',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './visitor-parking-map.html',
  styleUrls: ['./visitor-parking-map.scss']
})
export class VisitorParkingMapComponent implements OnInit, OnDestroy {
  /**
   * - 'guardia': Permite hacer clic en espacios libres para registrar placas y liberar celdas.
   * - 'residente': Muestra la disponibilidad en tiempo real ocultando las placas por privacidad.
   */
  @Input() mode: 'guardia' | 'residente' = 'residente';

  private readonly parkingSync = inject(ParkingSyncService);
  private readonly guardiaService = inject(GuardiaService);

  private sub?: Subscription;
  private backendActivo = false;
  private registrosPorCelda = new Map<string, RegistroAcceso>();

  slots: VisitorParkingSlot[] = [];

  // Control de Modal de Registro (Solo para Guardia)
  isModalOpen = false;
  selectedSlot: VisitorParkingSlot | null = null;
  placaInput = '';

  ngOnInit(): void {
    // El panel de guardia usa el backend; la vista del residente mantiene el
    // almacenamiento local existente para no alterar su flujo.
    if (this.mode === 'guardia') {
      this.cargarDesdeBackend();
    } else {
      this.suscribirAlmacenamientoLocal();
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  /**
   * Espacios de cada zona.
   *
   * Se filtran en el componente y NO con `[hidden]` en la plantilla: el
   * atributo `hidden` solo aplica `display: none` mientras ninguna regla de
   * autor cambie el `display`, y `.visitor-cell` usa `display: flex`. Con
   * `[hidden]` cada grilla terminaba renderizando los 11 espacios, con los
   * ids y los iconos duplicados entre zonas.
   */
  get carSlots(): VisitorParkingSlot[] {
    return this.slots.filter(slot => slot.tipo === 'CARRO');
  }

  get motoSlots(): VisitorParkingSlot[] {
    return this.slots.filter(slot => slot.tipo === 'MOTO');
  }

  onSlotClick(slot: VisitorParkingSlot): void {
    // Modo residente: la vista es informativa y no debe modificar nada.
    if (this.mode !== 'guardia') {
      return;
    }

    if (slot.estado === 'libre') {
      this.selectedSlot = slot;
      this.placaInput = '';
      this.isModalOpen = true;
      return;
    }

    if (!confirm(`¿El vehículo ${slot.placa ?? ''} ha salido del parqueadero de visitantes?`)) {
      return;
    }

    if (this.backendActivo) {
      this.liberarCeldaBackend(slot);
    } else {
      this.parkingSync.liberarEspacio(slot.id);
    }
  }

  // Limita, quita caracteres especiales y convierte a mayúsculas automáticamente (Formato Colombia: 6 caracteres)
  onPlacaInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const valorLimpio = input.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
    this.placaInput = valorLimpio;
    input.value = valorLimpio;
  }

  confirmarIngreso(): void {
    if (!this.placaInput.trim() || this.placaInput.length !== 6) {
      alert('La placa en Colombia debe contener exactamente 6 caracteres (ej: ABC123 o XYZ12A).');
      return;
    }

    if (this.backendActivo) {
      this.registrarIngresoBackend();
      return;
    }

    if (this.selectedSlot) {
      const exito = this.parkingSync.registrarIngresoVisitante(this.selectedSlot.id, this.placaInput);
      if (exito) {
        alert(`Vehículo ${this.placaInput} asignado con éxito a la celda ${this.selectedSlot.id}`);
        this.cerrarModal();
      } else {
        alert('Error al asignar el espacio.');
      }
    }
  }

  cerrarModal(): void {
    this.isModalOpen = false;
    this.selectedSlot = null;
    this.placaInput = '';
  }

  /* ---------- Sincronización con el backend ---------- */
  private cargarDesdeBackend(): void {
    forkJoin({
      celdas: this.guardiaService.parqueaderos(),
      registros: this.guardiaService.registrosAcceso({ en_parqueadero: true })
    })
      .pipe(
        catchError(() => {
          // Si el backend no está disponible, el mapa sigue operando con el
          // almacenamiento local para no dejar la vista vacía.
          this.backendActivo = false;
          this.suscribirAlmacenamientoLocal();
          return of(null);
        })
      )
      .subscribe((datos) => {
        if (!datos) {
          return;
        }

        this.backendActivo = true;
        this.registrosPorCelda = new Map(
          datos.registros
            .filter((registro) => !!registro.celda_asignada)
            .map((registro) => [registro.celda_asignada as string, registro])
        );
        this.slots = datos.celdas
          .filter((celda) => this.esCeldaDeVisitantes(celda))
          .map((celda) => this.slotDesdeCelda(celda));
      });
  }

  private esCeldaDeVisitantes(celda: Parqueadero): boolean {
    return (
      celda.id_apto_asignado === null &&
      celda.estado.toLowerCase() !== 'mantenimiento'
    );
  }

  private slotDesdeCelda(celda: Parqueadero): VisitorParkingSlot {
    const registro = this.registrosPorCelda.get(celda.id_parqueadero);
    const tipo = celda.tipo_celda.toLowerCase().includes('moto') ? 'MOTO' : 'CARRO';
    const ocupado = !!registro || celda.estado.toLowerCase() === 'ocupado';

    return {
      id: celda.id_parqueadero,
      numero: 0,
      tipo,
      estado: ocupado ? 'ocupado' : 'libre',
      placa: registro?.placa,
      horaIngreso: registro?.hora_entrada?.slice(0, 5)
    };
  }

  private registrarIngresoBackend(): void {
    this.guardiaService.turnoAbiertoActual().subscribe({
      next: (turno) => {
        if (!turno) {
          alert('No hay un turno abierto para registrar el ingreso.');
          return;
        }

        this.guardiaService.ingreso(this.placaInput, turno.id_turno).subscribe({
          next: (resultado) => {
            alert(`Vehículo ${this.placaInput} asignado a la celda ${resultado.celda_asignada}.`);
            this.cerrarModal();
            this.cargarDesdeBackend();
          },
          error: (error) => alert(this.mensajeDeError(error))
        });
      },
      error: (error) => alert(this.mensajeDeError(error))
    });
  }

  private liberarCeldaBackend(slot: VisitorParkingSlot): void {
    const registro = this.registrosPorCelda.get(slot.id);
    if (!registro) {
      alert('No se encontró un registro abierto para esa celda.');
      return;
    }

    this.guardiaService.salida(registro.id_registro).subscribe({
      next: () => this.cargarDesdeBackend(),
      error: (error) => alert(this.mensajeDeError(error))
    });
  }

  private suscribirAlmacenamientoLocal(): void {
    this.sub?.unsubscribe();
    this.sub = this.parkingSync.slots$.subscribe(data => {
      // Forzamos la nueva referencia de arreglo para que Angular redibuje la pantalla de inmediato
      this.slots = [...data];
    });
  }

  private mensajeDeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const detalle = error.error?.detail;
      if (typeof detalle === 'string') {
        return detalle;
      }
      if (error.status === 0) {
        return 'No se pudo conectar con el servidor.';
      }
    }
    return 'No se pudo completar la operación en el parqueadero.';
  }
}
