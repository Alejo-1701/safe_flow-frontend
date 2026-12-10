import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { RegistroAcceso } from '../../../core/models/guardia.model';
import { AuthService } from '../../../core/services/auth.service';
import { GuardiaService } from '../../../core/services/guardia.service';
import { DetalleModalComponent } from './detalle-modal';

export interface RegistroVisitante {
  id: number;
  fecha: string;
  entrada: string;
  salida: string;
  placa: string;
  visitante: string;
  iniciales: string;
  avatarColor: string;
  destino: string;
  tipo: 'Residente' | 'Visitante' | 'Delivery' | 'Servicios';
  estado: 'En Predio' | 'Finalizado' | 'Rechazado';
  documento: string;
}

@Component({
  selector: 'app-historial-visitantes',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, DetalleModalComponent],
  templateUrl: './historial-visitantes.html',
  styleUrls: ['./historial-visitantes.scss']
})
export class HistorialVisitantesComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly guardiaService = inject(GuardiaService);
  private readonly sesion = this.authService.session();

  /* ---------- Datos del guardia y navegación para el Sidebar compartido ---------- */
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

  guardiaEditando = { ...this.guardia };

  readonly navItems = [
    { label: 'Dashboard', route: '/guardia', icon: 'dashboard' },
    { label: 'Recaudos', route: '/guardia/arqueo', icon: 'payments' },
    { label: 'Visitantes', route: '/guardia/historial-visitantes', icon: 'groups' }
  ];

  /* ---------- Modales y Estados ---------- */
  readonly modalActualizarAbierto = signal(false);
  readonly modalCierreAbierto = signal(false);

  readonly busqueda = signal('');
  readonly fechaSeleccionada = signal('');
  readonly tipoSeleccionado = signal('Todos');
  readonly estadoSeleccionado = signal('Todos');
  readonly pagina = signal(1);
  readonly registrosPorPagina = 10;

  readonly cargando = signal(false);
  readonly mensajeError = signal('');

  readonly registros = signal<RegistroVisitante[]>([]);

  readonly registrosFiltrados = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const fecha = this.fechaSeleccionada();
    const tipo = this.tipoSeleccionado();
    const estado = this.estadoSeleccionado();

    return this.registros().filter(registro => {
      const coincideTexto =
        !texto ||
        registro.placa.toLowerCase().includes(texto) ||
        registro.visitante.toLowerCase().includes(texto) ||
        registro.documento.toLowerCase().includes(texto) ||
        registro.destino.toLowerCase().includes(texto);

      const coincideFecha = !fecha || registro.fecha === fecha;
      const coincideTipo = tipo === 'Todos' || registro.tipo === tipo;
      const coincideEstado =
        estado === 'Todos' || registro.estado === estado;

      return (
        coincideTexto &&
        coincideFecha &&
        coincideTipo &&
        coincideEstado
      );
    });
  });

  readonly totalPaginas = computed(() =>
    Math.max(
      1,
      Math.ceil(
        this.registrosFiltrados().length / this.registrosPorPagina
      )
    )
  );

  readonly registrosVisibles = computed(() => {
    const paginaActual = Math.min(this.pagina(), this.totalPaginas());
    const inicio = (paginaActual - 1) * this.registrosPorPagina;

    return this.registrosFiltrados().slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  });

  readonly desde = computed(() =>
    this.registrosFiltrados().length === 0
      ? 0
      : (this.pagina() - 1) * this.registrosPorPagina + 1
  );

  readonly hasta = computed(() =>
    Math.min(
      this.pagina() * this.registrosPorPagina,
      this.registrosFiltrados().length
    )
  );

  readonly registroDetalle = signal<RegistroVisitante | null>(null);

  ngOnInit(): void {
    this.cargarRegistros();
  }

  /* ---------- Carga desde el backend ---------- */
  cargarRegistros(): void {
    this.cargando.set(true);
    this.mensajeError.set('');

    this.guardiaService.registrosAcceso().subscribe({
      next: (registros) => {
        this.registros.set(registros.map((registro) => this.mapearRegistro(registro)));
        this.cargando.set(false);
      },
      error: (error) => {
        this.mensajeError.set(this.mensajeDeError(error));
        this.cargando.set(false);
      }
    });
  }

  private mapearRegistro(registro: RegistroAcceso): RegistroVisitante {
    const nombre = registro.vehiculo_detalle ?? `Vehículo ${registro.placa}`;
    return {
      id: registro.id_registro,
      fecha: registro.fecha_entrada,
      entrada: registro.hora_entrada.slice(0, 5),
      salida: registro.hora_salida ? registro.hora_salida.slice(0, 5) : '--:--',
      placa: registro.placa,
      visitante: nombre,
      iniciales: this.iniciales(nombre),
      avatarColor: this.colorAvatar(registro.placa),
      destino: registro.celda_asignada ? `Celda ${registro.celda_asignada}` : 'Sin celda',
      tipo: 'Visitante',
      estado: registro.en_parqueadero ? 'En Predio' : 'Finalizado',
      documento: '—'
    };
  }

  private iniciales(nombre: string): string {
    return nombre
      .split(' ')
      .filter((parte) => parte.length > 0)
      .slice(0, 2)
      .map((parte) => parte[0])
      .join('')
      .toUpperCase();
  }

  private colorAvatar(placa: string): string {
    const colores = ['blue', 'green', 'purple', 'gray'];
    const suma = placa
      .split('')
      .reduce((total, caracter) => total + caracter.charCodeAt(0), 0);
    return colores[suma % colores.length];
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
    return 'No se pudo cargar el historial de visitantes.';
  }

  cambiarBusqueda(valor: string): void {
    this.busqueda.set(valor);
    this.pagina.set(1);
  }

  cambiarFecha(valor: string): void {
    this.fechaSeleccionada.set(valor);
    this.pagina.set(1);
  }

  seleccionarTipo(tipo: string): void {
    this.tipoSeleccionado.set(tipo);
    this.pagina.set(1);
  }

  seleccionarEstado(estado: string): void {
    this.estadoSeleccionado.set(estado);
    this.pagina.set(1);
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.totalPaginas()) {
      this.pagina.set(pagina);
    }
  }

  verDetalle(registro: RegistroVisitante): void {
    this.registroDetalle.set(registro);
  }

  cerrarDetalle(): void {
    this.registroDetalle.set(null);
  }

  exportarReporte(): void {
    const encabezados = [
      'Fecha',
      'Entrada',
      'Salida',
      'Placa',
      'Visitante',
      'Documento',
      'Destino',
      'Tipo',
      'Estado'
    ];

    const filas = this.registrosFiltrados().map(registro => [
      registro.fecha,
      registro.entrada,
      registro.salida,
      registro.placa,
      registro.visitante,
      registro.documento,
      registro.destino,
      registro.tipo,
      registro.estado
    ]);

    const csv = [encabezados, ...filas]
      .map(fila =>
        fila
          .map(valor =>
            '"' + String(valor).replace(/"/g, '""') + '"'
          )
          .join(',')
      )
      .join('\n');

    const archivo = new Blob(['\ufeff' + csv], {
      type: 'text/csv;charset=utf-8;'
    });

    const url = URL.createObjectURL(archivo);
    const enlace = document.createElement('a');

    enlace.href = url;
    enlace.download = 'historial-visitantes-safeflow.csv';
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();

    URL.revokeObjectURL(url);
  }

  actualizarDatos(): void {
    this.guardiaEditando = { ...this.guardia };
    this.modalActualizarAbierto.set(true);
  }

  cerrarModalActualizar(): void {
    this.modalActualizarAbierto.set(false);
  }

  guardarCambios(): void {
    this.guardia.nombres = this.guardiaEditando.nombres;
    this.guardia.apellidos = this.guardiaEditando.apellidos;
    this.guardia.nombre = `${this.guardiaEditando.nombres} ${this.guardiaEditando.apellidos}`.trim();
    this.guardia.telefono = this.guardiaEditando.telefono;
    this.guardia.email = this.guardiaEditando.email;

    this.modalActualizarAbierto.set(false);
  }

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
}
