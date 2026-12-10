import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';

import { AutorizacionVisita, fechaLocalISO, Pago, RegistroAcceso, Turno } from '../../core/models/guardia.model';
import { AuthService } from '../../core/services/auth.service';
import { GuardiaService } from '../../core/services/guardia.service';

// Componentes compartidos y locales
import { PanelLateralComponent } from './panel-lateral';
import { CierreTurnoComponent } from './cierre-turno';
import { CardWidgetComponent } from '../../shared/components/card-widget/card-widget.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge';
import { SidebarComponent } from '../../shared/components/sidebar/sidebar';
import { VisitorParkingMapComponent } from '../../shared/components/visitor-parking-map/visitor-parking-map';

type EstadoVisita = 'aprobado' | 'pendiente' | 'rechazado';
export type TipoBadge = 'success' | 'warning' | 'danger';

export interface AlertaCritica {
  titulo: string;
  detalle: string;
}

interface VisitanteActivo {
  id: number;
  placa: string;
  apartamento: string;
  nombre: string;
  horaIngreso: string;
  estado: EstadoVisita;
  tiempo: string;
  valor: number | null;
}

export interface VisitantePorAutorizar {
  id: number;
  nombre: string;
  ubicacion: string;
  cita?: string;
  estado: 'autorizado' | 'pendiente';
  placa?: string;
}

interface Cobro {
  placa: string;
  tiempo: string;
  valor: number;
  horaPago: string;
}

@Component({
  selector: 'app-guardia',
  standalone: true,
  imports: [
    CommonModule,
    PanelLateralComponent,
    CierreTurnoComponent,
    CardWidgetComponent,
    StatusBadgeComponent,
    SidebarComponent,
    VisitorParkingMapComponent
  ],
  templateUrl: './guardia.html',
  styleUrls: ['./guardia.scss']
})
export class GuardiaComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly guardiaService = inject(GuardiaService);

  private readonly sesion = this.authService.session();

  /* ---------- Datos del guardia ---------- */
  readonly guardia = {
    nombre: this.sesion?.nombreCompleto ?? 'Guardia',
    nombres: this.sesion?.nombreCompleto ?? 'Guardia',
    apellidos: '',
    telefono: '',
    email: '',
    cargo: 'Guarda de seguridad',
    turno: 'Turno A',
    avatarUrl: ''
  };

  // Elementos de navegación para el Sidebar compartido
  readonly navItems = [
    { label: 'Dashboard', route: '/guardia', icon: 'dashboard' },
    { label: 'Recaudos', route: '/guardia/arqueo', icon: 'payments' },
    { label: 'Visitantes', route: '/guardia/historial-visitantes', icon: 'groups' }
  ];

  readonly iniciales = this.guardia.nombre
    .split(' ')
    .map(parte => parte[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  /* ---------- Estado de la vista y Modales ---------- */
  readonly ultimaSync = signal('—');
  readonly busqueda = signal('');
  readonly busquedaInvalida = signal(false);
  readonly modalCierreAbierto = signal(false);

  readonly cargando = signal(false);
  readonly abriendoTurno = signal(false);
  readonly mensajeError = signal('');
  readonly mensajeOk = signal('');
  readonly turnoActual = signal<Turno | null>(null);
  readonly alertas = signal<AlertaCritica[]>([]);
  readonly porAutorizar = signal<VisitantePorAutorizar[]>([]);
  readonly visitantes = signal<VisitanteActivo[]>([]);
  readonly cobros = signal<Cobro[]>([]);

  ngOnInit(): void {
    this.cargarDatos();
  }

  /* ---------- Helpers de presentación ---------- */
  tipoBadge(estado: EstadoVisita): TipoBadge {
    const mapa: Record<EstadoVisita, TipoBadge> = {
      aprobado: 'success',
      pendiente: 'warning',
      rechazado: 'danger'
    };
    return mapa[estado];
  }

  etiquetaEstado(estado: EstadoVisita): string {
    const mapa: Record<EstadoVisita, string> = {
      aprobado: 'Aprobado',
      pendiente: 'Pendiente',
      rechazado: 'Rechazado'
    };
    return mapa[estado];
  }

  tipoBadgeAutorizacion(estado: 'autorizado' | 'pendiente'): TipoBadge {
    return estado === 'autorizado' ? 'success' : 'warning';
  }

  formatearValor(valor: number | null): string {
    if (valor === null) {
      return '—';
    }
    return '$' + valor.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  private horaActual(): string {
    return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  private horaCorta(hora: string | null | undefined): string {
    return hora ? hora.slice(0, 5) : '--:--';
  }

  private minutosEntre(
    fechaInicio: string,
    horaInicio: string,
    fechaFin?: string | null,
    horaFin?: string | null
  ): number {
    const inicio = new Date(`${fechaInicio}T${horaInicio}`).getTime();
    const fin = fechaFin && horaFin ? new Date(`${fechaFin}T${horaFin}`).getTime() : Date.now();
    return Math.max(0, Math.floor((fin - inicio) / 60000));
  }

  private formatearTiempo(minutos: number): string {
    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;
    return `${horas}h ${resto.toString().padStart(2, '0')}m`;
  }

  private mostrarError(error: unknown, respaldo: string): void {
    let mensaje = respaldo;
    if (error instanceof HttpErrorResponse) {
      const detalle = error.error?.detail ?? error.error?.non_field_errors?.[0];
      if (typeof detalle === 'string') {
        mensaje = detalle;
      } else if (error.status === 0) {
        mensaje = 'No se pudo conectar con el servidor.';
      }
    }
    this.mensajeError.set(mensaje);
    this.mensajeOk.set('');
  }

  /* ---------- Carga de datos del backend ---------- */
  cargarDatos(): void {
    this.cargando.set(true);
    this.mensajeError.set('');

    this.guardiaService.turnoAbiertoActual().subscribe({
      next: (turno) => {
        this.turnoActual.set(turno);
        this.cargarDatosDependientes(turno);
      },
      error: (error) => {
        this.mostrarError(error, 'No se pudo cargar el turno del guardia.');
        this.cargarDatosDependientes(null);
      }
    });
  }

  abrirTurno(): void {
    const sesion = this.authService.session();
    if (!sesion?.numDocumento) {
      this.mostrarError(null, 'No se encontró la sesión del guardia.');
      return;
    }

    const ahora = new Date();
    const inicio = ahora.toTimeString().slice(0, 8);
    const finDate = new Date(ahora.getTime() + 8 * 60 * 60 * 1000);
    const fin = finDate.toTimeString().slice(0, 8);

    this.abriendoTurno.set(true);
    this.mensajeError.set('');
    this.guardiaService.abrirTurno({
      num_documento_guardia: sesion.numDocumento,
      fecha_turno: fechaLocalISO(),
      hora_inicio: inicio,
      hora_fin: fin,
      estado: 'abierto',
      recaudo_fisico: '0.00',
      observaciones: 'Turno abierto desde el panel de guardia.',
    }).subscribe({
      next: (turno) => {
        this.turnoActual.set(turno);
        this.mensajeOk.set(`Turno #${turno.id_turno} abierto correctamente.`);
        this.abriendoTurno.set(false);
        this.cargarDatos();
      },
      error: (error) => {
        this.abriendoTurno.set(false);
        this.mostrarError(error, 'No se pudo abrir el turno.');
      },
    });
  }

  private cargarDatosDependientes(turno: Turno | null): void {
    const hoy = fechaLocalISO();

    forkJoin({
      registros: this.guardiaService
        .registrosAcceso({ en_parqueadero: true, id_turno: turno?.id_turno })
        .pipe(catchError(() => of([] as RegistroAcceso[]))),
      autorizaciones: this.guardiaService
        .autorizaciones({ fecha_programada: hoy })
        .pipe(catchError(() => of([] as AutorizacionVisita[]))),
      pagos: (turno
        ? this.guardiaService.pagos({ id_turno: turno.id_turno })
        : of([] as Pago[])
      ).pipe(catchError(() => of([] as Pago[]))),
      incidentes: this.guardiaService
        .incidentes()
        .pipe(catchError(() => of([])))
    }).subscribe({
      next: ({ registros, autorizaciones, pagos, incidentes }) => {
        this.visitantes.set(registros.map((registro) => this.mapearVisitante(registro)));
        this.porAutorizar.set(autorizaciones.map((autorizacion) => this.mapearAutorizacion(autorizacion)));
        this.cobros.set(pagos.map((pago) => this.mapearCobro(pago)).reverse());
        this.alertas.set(
          incidentes.slice(0, 4).map((incidente) => ({
            titulo: `Incidente #${incidente.id_incidente}`,
            detalle: incidente.descripcion
          }))
        );
        this.ultimaSync.set(this.horaActual());
        this.cargando.set(false);
      },
      error: (error) => {
        this.mostrarError(error, 'No se pudieron cargar los datos del panel.');
        this.cargando.set(false);
      }
    });
  }

  private mapearVisitante(registro: RegistroAcceso): VisitanteActivo {
    const minutos = this.minutosEntre(registro.fecha_entrada, registro.hora_entrada);
    return {
      id: registro.id_registro,
      placa: registro.placa,
      apartamento: registro.celda_asignada ? `Celda ${registro.celda_asignada}` : '—',
      nombre: registro.vehiculo_detalle ?? 'Vehículo registrado',
      horaIngreso: this.horaCorta(registro.hora_entrada),
      estado: 'aprobado',
      tiempo: this.formatearTiempo(minutos),
      valor: null
    };
  }

  private mapearAutorizacion(autorizacion: AutorizacionVisita): VisitantePorAutorizar {
    return {
      id: autorizacion.id_autorizacion,
      nombre: autorizacion.visitante_nombre ?? `Documento ${autorizacion.doc_visitante}`,
      ubicacion: autorizacion.residente_nombre
        ? `Residente: ${autorizacion.residente_nombre}`
        : `Documento ${autorizacion.doc_residente}`,
      cita: autorizacion.fecha_programada,
      estado: 'autorizado',
      placa: autorizacion.placa_vehiculo ?? undefined
    };
  }

  private mapearCobro(pago: Pago): Cobro {
    const minutos =
      pago.fecha_entrada && pago.hora_entrada
        ? this.minutosEntre(pago.fecha_entrada, pago.hora_entrada, pago.fecha_caja, pago.hora_salida ?? pago.hora_caja)
        : 0;

    return {
      placa: pago.placa ?? '—',
      tiempo: pago.fecha_entrada ? this.formatearTiempo(minutos) : '—',
      valor: Number(pago.monto_total) || 0,
      horaPago: this.horaCorta(pago.hora_caja)
    };
  }

  /* ---------- Cabecera / Acciones de Sesión y Modales ---------- */
  cerrarSesion(): void {
    this.modalCierreAbierto.set(true);
  }

  cerrarModalCierre(): void {
    this.modalCierreAbierto.set(false);
  }

  confirmarCierreSesion(): void {
    this.modalCierreAbierto.set(false);
    this.authService.logout();
  }

  /* ---------- Manual de barreras ---------- */
  abrirBarrera(tipo: 'entrada' | 'salida'): void {
    console.info(`Solicitud de apertura de barrera de ${tipo}`);
  }

  /* ---------- Visitantes por autorizar ---------- */
  permitirPaso(visitante: VisitantePorAutorizar): void {
    const turno = this.turnoActual();
    if (!turno) {
      this.mostrarError(null, 'No hay un turno abierto para registrar el ingreso.');
      return;
    }
    if (!visitante.placa) {
      this.mostrarError(null, 'La autorización no tiene un vehículo asociado. Registre el ingreso manualmente.');
      return;
    }

    this.guardiaService.ingreso(visitante.placa, turno.id_turno).subscribe({
      next: (resultado) => {
        this.mensajeError.set('');
        this.mensajeOk.set(resultado.mensaje || `Ingreso registrado en la celda ${resultado.celda_asignada}.`);
        this.porAutorizar.update(lista => lista.filter(v => v.id !== visitante.id));
        this.cargarDatos();
      },
      error: (error) => this.mostrarError(error, 'No se pudo registrar el ingreso del visitante.')
    });
  }

  llamar(visitante: VisitantePorAutorizar): void {
    console.info(`Llamando al residente de ${visitante.ubicacion}`);
  }

  denegar(visitante: VisitantePorAutorizar): void {
    this.porAutorizar.update(lista => lista.filter(v => v.id !== visitante.id));
  }

  verHistorialVisitantes(): void {
    this.router.navigate(['/guardia/historial-visitantes']);
  }

  /* ---------- Módulo de acceso rápido ---------- */
  onBuscar(event: Event): void {
    this.busqueda.set((event.target as HTMLInputElement).value);
    this.busquedaInvalida.set(false);
  }

  registrarEntrada(): void {
    const termino = this.busqueda().trim().toUpperCase();
    if (!termino) {
      this.busquedaInvalida.set(true);
      return;
    }

    const turno = this.turnoActual();
    if (!turno) {
      this.mostrarError(null, 'No hay un turno abierto para registrar el ingreso.');
      return;
    }

    this.busquedaInvalida.set(false);
    this.guardiaService.ingreso(termino, turno.id_turno).subscribe({
      next: (resultado) => {
        this.mensajeError.set('');
        this.mensajeOk.set(resultado.mensaje || `Ingreso registrado en la celda ${resultado.celda_asignada}.`);
        this.busqueda.set('');
        this.cargarDatos();
      },
      error: (error) => {
        this.busquedaInvalida.set(true);
        this.mostrarError(error, 'No se pudo registrar la entrada.');
      }
    });
  }

  registrarSalida(): void {
    const termino = this.busqueda().trim().toUpperCase();
    const visitante = this.visitantes().find(v => v.placa === termino);

    if (!visitante) {
      this.busquedaInvalida.set(true);
      return;
    }

    this.cerrarRegistro(visitante);
    this.busqueda.set('');
  }

  /* ---------- Monitor de visitantes ---------- */
  actualizarLista(): void {
    this.cargarDatos();
  }

  cobrar(visitante: VisitanteActivo): void {
    this.cerrarRegistro(visitante);
  }

  private cerrarRegistro(visitante: VisitanteActivo): void {
    this.guardiaService.salida(visitante.id).subscribe({
      next: () => {
        this.mensajeError.set('');
        this.mensajeOk.set(`Salida registrada para ${visitante.placa}.`);
        this.visitantes.update(lista => lista.filter(v => v.id !== visitante.id));
        this.cargarDatos();
      },
      error: (error) => this.mostrarError(error, 'No se pudo registrar la salida del vehículo.')
    });
  }

  masAcciones(visitante: VisitanteActivo): void {
    console.info(`Más acciones para ${visitante.placa}`);
  }

  /* ---------- Cierre de turno y cobros ---------- */
  realizarArqueo(): void {
    this.router.navigate(['/guardia/arqueo']);
  }

  verTodosCobros(): void {
    this.router.navigate(['/guardia/arqueo']);
  }
}
