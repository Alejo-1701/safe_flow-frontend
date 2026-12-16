import { Component, afterNextRender, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

import { NavbarComponent } from '../../../../shared/components/navbar/navbar';
import { VisitorAlertComponent } from '../../components/visitor-alert/visitor-alert';
import { ParkingStatusComponent } from '../../components/parking-status/parking-status';
import { PreauthorizeGuestComponent } from '../../components/preauthorize-guest/preauthorize-guest';
import { MyVehiclesComponent, ResidentVehicle } from '../../components/my-vehicles/my-vehicles';
import { MyRequestsComponent } from '../../components/my-requests/my-requests';
import { QuickAccessComponent, QuickAccessTarget } from '../../components/quick-access/quick-access';
import { RecentVisitsComponent } from '../../components/recent-visits/recent-visits';
import { NuevaSolicitudComponent } from '../../components/nueva-solicitud/nueva-solicitud';
import { ModalPerfilComponent } from '../../components/modal-perfil/modal-perfil';
import { ModalRegistroVehiculoComponent } from '../../components/modal-registro-vehiculo/modal-registro-vehiculo';
import { VisitorMapModalComponent } from '../../components/visitor-map-modal/visitor-map-modal';
import { Modal } from '../../../../shared/components/modal/modal';
import { AuthService } from '../../../../core/services/auth.service';
import { AdminApiService } from '../../../../core/services/admin-api-service';
import { VehiculoApi } from '../../../../core/models/admin-api.model';

@Component({
  selector: 'app-portal-residente',
  standalone: true,
  imports: [
    CommonModule,
    NavbarComponent,
    VisitorAlertComponent,
    ParkingStatusComponent,
    PreauthorizeGuestComponent,
    MyVehiclesComponent,
    MyRequestsComponent,
    QuickAccessComponent,
    RecentVisitsComponent,
    NuevaSolicitudComponent,
    ModalPerfilComponent,
    ModalRegistroVehiculoComponent,
    VisitorMapModalComponent,
    Modal
  ],
  templateUrl: './portal-residente.html',
  styleUrl: './portal-residente.scss',
})
export class PortalResidente {

  private readonly authService = inject(AuthService);
  private readonly api = inject(AdminApiService);

  /** Datos del residente en sesión, tomados del login. */
  readonly resident = signal({
    name: '',
    role: ''
  });

  readonly vehicles = signal<ResidentVehicle[]>([]);

  constructor() {
    afterNextRender(() => {
      const user = this.authService.session();
      if (!user) {
        return;
      }

      this.resident.set({
        name: user.nombreCompleto,
        role: this.authService.displayRole(user.rol),
      });

      this.cargarVehiculos();
    });
  }

  cargarVehiculos(): void {
    const doc = this.authService.session()?.numDocumento;
    if (!doc) return;

    this.api.listar<VehiculoApi>('vehiculos/', { doc_propietario: doc }).subscribe({
      next: (vehiculos) => {
        this.vehicles.set(
          vehiculos.map((v, index) => ({
            plate: v.placa,
            description: [v.clase_vehiculo, v.linea, v.modelo].filter(Boolean).join(' '),
            isPrimary: index === 0,
          }))
        );
      },
      error: () => {
        // Si falla la carga, mantenemos la lista actual sin romper la vista.
      },
    });
  }

  /** Estado de visibilidad del modal "Nueva Solicitud de Residente". */
  solicitudAbierta = false;

  /**
   * Modales que antes eran vistas con ruta propia ("Mi Perfil" y
   * "Registrar Nuevo Vehículo"). Ahora se abren desde el portal, así que ya
   * no hay navegación de por medio.
   */
  readonly perfilAbierto = signal(false);
  readonly vehiculoAbierto = signal(false);

  /**
   * Modal "Mapa de Parqueaderos de Visitantes". Se abre desde el acceso
   * rápido "Mapa" y muestra el mapa compartido en modo residente (solo
   * lectura: sin placas y sin interacción sobre las celdas).
   */
  readonly mapaAbierto = signal(false);

  /** Modal de mensajes de éxito/error para acciones del portal. */
  feedbackModal = signal<{ title: string; message: string; type: 'success' | 'error' } | null>(null);

  /** Router de los accesos rápidos. */
  onQuickAccess(target: QuickAccessTarget): void {
    if (target === 'mapa') {
      this.abrirMapa();
      return;
    }

    if (target === 'documentos' || target === 'reglamento') {
      this.feedbackModal.set({
        title: 'Contenido no disponible',
        message: 'Este contenido no se encuentra disponible por el momento.',
        type: 'error'
      });
    }
  }

  /** Cierra el modal de mensajes. */
  cerrarFeedback(): void {
    this.feedbackModal.set(null);
  }

  /** Resultado de aprobar al visitante en portería. */
  onApproveVisitor(): void {
    // TODO: confirmar el ingreso del visitante contra el servicio.
    this.feedbackModal.set({
      title: 'Visitante aprobado',
      message: 'La solicitud del visitante fue aprobada correctamente.',
      type: 'success'
    });
  }

  /** Resultado de rechazar al visitante en portería. */
  onRejectVisitor(): void {
    // TODO: rechazar el ingreso del visitante contra el servicio.
    this.feedbackModal.set({
      title: 'Visitante rechazado',
      message: 'La solicitud del visitante fue rechazada correctamente.',
      type: 'error'
    });
  }

  /** Abre el modal del mapa desde el acceso rápido "Mapa". */
  abrirMapa(): void {
    this.mapaAbierto.set(true);
  }

  /** Cierra el modal del mapa. */
  cerrarMapa(): void {
    this.mapaAbierto.set(false);
  }

  /** Abre el modal desde el botón "Nueva Solicitud" de `app-my-requests`. */
  abrirSolicitud(): void {
    this.solicitudAbierta = true;
  }

  /** Cierra el modal sin enviar. */
  cerrarSolicitud(): void {
    this.solicitudAbierta = false;
  }

  /**
   * TODO: enviar la solicitud al backend.
   * El payload llega completo desde el formulario; hoy solo se registra.
   * Ej: this.solicitudesService.crear(payload);
   */
  enviarSolicitud(payload: Record<string, unknown>): void {
    this.solicitudAbierta = false;
  }

  /**
   * Abre el modal "Registrar Nuevo Vehículo". Es el destino del botón
   * "+ Registrar" de la tarjeta "Mis Vehículos" (`app-my-vehicles`).
   */
  onRegisterVehicle(): void {
    this.vehiculoAbierto.set(true);
  }

  /** Cierra el modal de registro de vehículo. */
  cerrarRegistroVehiculo(): void {
    this.vehiculoAbierto.set(false);
  }

  /**
   * Abre el modal "Editar Información Personal". Es el destino del botón
   * "Actualizar Datos" y del chip de usuario de `app-navbar` (ambos emiten
   * `profileClick`).
   */
  onProfile(): void {
    this.perfilAbierto.set(true);
  }

  /** Cierra el modal de perfil. */
  cerrarPerfil(): void {
    this.perfilAbierto.set(false);
  }

  /** Cierra la sesión y vuelve a la pantalla de acceso. */
  onLogout(): void {
    this.authService.logout();
  }
}
