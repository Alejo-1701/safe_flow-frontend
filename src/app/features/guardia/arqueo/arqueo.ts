import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { ArqueoResultado, Pago, Turno } from '../../../core/models/guardia.model';
import { AuthService } from '../../../core/services/auth.service';
import { GuardiaService } from '../../../core/services/guardia.service';

interface CategoriaRecaudo {
  id: string;
  nombre: string;
  icono: string;
  tono: 'info' | 'ok';
  unidades: number;
  monto: number;
}

type EstadoDiferencia = 'ok' | 'faltante' | 'sobrante';

@Component({
  selector: 'app-arqueo',
  standalone: true,
  imports: [FormsModule, SidebarComponent],
  templateUrl: './arqueo.html',
  styleUrls: ['./arqueo.scss']
})
export class ArqueoComponent implements OnInit {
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

  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly mensajeError = signal('');
  readonly mensajeOk = signal('');
  readonly turnoActual = signal<Turno | null>(null);
  readonly resultadoArqueo = signal<ArqueoResultado | null>(null);

  /* ---------- Totales ---------- */
  readonly totalEfectivo = signal(0);
  readonly totalDigital = signal(0);
  readonly totalGeneral = computed(() => this.totalEfectivo() + this.totalDigital());

  readonly categorias = signal<CategoriaRecaudo[]>([
    { id: 'carros', nombre: 'Carros', icono: 'directions_car', tono: 'info', unidades: 0, monto: 0 },
    { id: 'motos', nombre: 'Motos', icono: 'two_wheeler', tono: 'ok', unidades: 0, monto: 0 }
  ]);

  readonly subtotal = computed(() =>
    this.categorias().reduce((suma, categoria) => suma + categoria.monto, 0)
  );

  /* ---------- Validación de efectivo ---------- */
  readonly montoFisicoTexto = signal('');
  readonly confirmado = signal(false);

  private readonly montoFisico = computed(
    () => parseFloat(this.montoFisicoTexto()) || 0
  );

  readonly diferencia = computed(() => {
    if (this.montoFisicoTexto() === '') {
      return 0;
    }

    return Math.round((this.montoFisico() - this.totalEfectivo()) * 100) / 100;
  });

  readonly estadoDiferencia = computed<EstadoDiferencia>(() => {
    const valor = this.diferencia();

    if (valor === 0) {
      return 'ok';
    }

    return valor < 0 ? 'faltante' : 'sobrante';
  });

  readonly iconoDiferencia = computed(() => {
    const iconos: Record<EstadoDiferencia, string> = {
      ok: 'check_circle',
      faltante: 'error',
      sobrante: 'warning'
    };

    return iconos[this.estadoDiferencia()];
  });

  readonly puedeConfirmar = computed(
    () => this.montoFisicoTexto() !== '' && !this.confirmado() && !this.guardando()
  );

  ngOnInit(): void {
    this.cargarResumen();
  }

  /* ---------- Carga desde el backend ---------- */
  private cargarResumen(): void {
    this.cargando.set(true);
    this.mensajeError.set('');

    this.guardiaService.turnoAbiertoActual().subscribe({
      next: (turno) => {
        this.turnoActual.set(turno);
        if (!turno) {
          this.mensajeError.set('No se encontró un turno abierto para el guardia.');
          this.cargando.set(false);
          return;
        }

        this.guardiaService.pagos({ id_turno: turno.id_turno }).subscribe({
          next: (pagos) => {
            this.aplicarPagos(pagos);
            this.cargando.set(false);
          },
          error: (error) => {
            this.mensajeError.set(this.mensajeDeError(error));
            this.cargando.set(false);
          }
        });
      },
      error: (error) => {
        this.mensajeError.set(this.mensajeDeError(error));
        this.cargando.set(false);
      }
    });
  }

  private aplicarPagos(pagos: Pago[]): void {
    let efectivo = 0;
    let digital = 0;
    let carros = 0;
    let montoCarros = 0;
    let motos = 0;
    let montoMotos = 0;

    for (const pago of pagos) {
      const monto = Number(pago.monto_total) || 0;
      const metodo = (pago.metodo_pago ?? '').toLowerCase();

      if (metodo === 'efectivo') {
        efectivo += monto;
      } else {
        digital += monto;
      }

      const tipo = (pago.tipo_vehiculo ?? '').toLowerCase();
      if (tipo.includes('moto')) {
        motos += 1;
        montoMotos += monto;
      } else {
        carros += 1;
        montoCarros += monto;
      }
    }

    this.totalEfectivo.set(efectivo);
    this.totalDigital.set(digital);
    this.categorias.set([
      { id: 'carros', nombre: 'Carros', icono: 'directions_car', tono: 'info', unidades: carros, monto: montoCarros },
      { id: 'motos', nombre: 'Motos', icono: 'two_wheeler', tono: 'ok', unidades: motos, monto: montoMotos }
    ]);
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
    return 'No se pudo cargar el resumen de recaudos.';
  }

  /* ---------- Formato ---------- */
  formatoMonto(valor: number): string {
    return '$ ' + valor.toLocaleString('en-US');
  }

  formatoDiferencia(valor: number): string {
    const absoluto = Math.abs(valor).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

    return (valor < 0 ? '-' : '') + '$ ' + absoluto;
  }

  /* ---------- Acciones y Modales ---------- */
  onMontoInput(event: Event): void {
    const input = event.target as HTMLInputElement;

    const [entero, ...resto] = input.value.replace(/[^\d.]/g, '').split('.');
    const limpio = resto.length
      ? `${entero}.${resto.join('').slice(0, 2)}`
      : entero;

    input.value = limpio;
    this.montoFisicoTexto.set(limpio);
    this.confirmado.set(false);
    this.resultadoArqueo.set(null);
  }

  confirmarCierre(): void {
    if (!this.puedeConfirmar()) {
      return;
    }

    const turno = this.turnoActual();
    if (!turno) {
      this.mensajeError.set('No hay un turno abierto para arquear.');
      return;
    }

    this.guardando.set(true);
    this.mensajeError.set('');

    this.guardiaService
      .arqueoTurno({
        id_turno: turno.id_turno,
        recaudo_fisico: this.montoFisico().toFixed(2),
        observaciones: ''
      })
      .subscribe({
        next: (resultado) => {
          this.confirmado.set(true);
          this.guardando.set(false);
          this.resultadoArqueo.set(resultado);
          this.mensajeOk.set(
            `Turno ${turno.id_turno} arqueado: ${resultado.estado}.`
          );
          this.turnoActual.set({ ...turno, estado: resultado.estado });
        },
        error: (error) => {
          this.guardando.set(false);
          this.mensajeError.set(this.mensajeDeError(error));
        }
      });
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
