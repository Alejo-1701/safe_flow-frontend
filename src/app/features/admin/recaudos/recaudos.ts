import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { SidebarComponent } from '@shared/components/sidebar/sidebar';
import { StatCardComponent } from '@shared/components/stat-card/stat-card';
import { Modal } from '@shared/components/modal/modal';
import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import { PagoApi, RegistroAccesoApi, TurnoApi } from '../../../core/models/admin-api.model';
import {
  aNumero,
  descargarCsv,
  fechaHoyIso,
  formatearCOP,
  horaCorta,
  mensajeDeError,
  sumarDiasIso,
} from '../../../core/services/admin-api-service';
import { RecaudosAdminService, RecaudosDatos } from '../../../core/services/recaudos-admin-service';

type TrendType = 'positive' | 'negative' | 'neutral';
type Rango = 'TODOS' | 'HOY' | 'SEMANA';

export interface RecaudoItem {
  id: number;
  idTurno: number;
  fecha: string;
  fechaHora: string;
  placa: string;
  tipo: string;
  tiempo: string;
  valor: number;
  valorFormateado: string;
  metodoPago: string;
  esEfectivo: boolean;
  guarda: string;
  estado: 'Facturado' | 'Liquidado';
}

interface ArqueoPendiente {
  idTurno: number;
  tituloTurno: string;
  guardaNombre: string;
  totalEfectivo: number;
  totalDigital: number;
  totalGeneral: number;
  cantidadTransacciones: number;
  recaudoFisico: number;
}

interface Feedback {
  title: string;
  message: string;
  type: 'success' | 'error';
}

/** Estados que deja el endpoint de arqueo en el turno. */
const ESTADOS_CONCILIADOS = ['cuadrado', 'descuadre detectado'];

@Component({
  selector: 'app-recaudos',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, StatCardComponent, Modal, EstadoCargaComponent],
  templateUrl: './recaudos.html',
  styleUrls: ['./recaudos.scss'],
})
export class RecaudosComponent implements OnInit {
  private readonly recaudosService = inject(RecaudosAdminService);
  // La app no usa zone.js: tras cada respuesta HTTP hay que avisar a Angular.
  private readonly cdr = inject(ChangeDetectorRef);

  cargando = true;
  error: string | null = null;
  guardando = false;
  feedback = signal<Feedback | null>(null);

  metrics = {
    recaudoHoy: formatearCOP(0),
    recaudoHoyTrend: '',
    recaudoHoyTrendType: 'neutral' as TrendType,
    recaudoSemanal: formatearCOP(0),
    recaudoSemanalTrend: '',
    recaudoSemanalTrendType: 'neutral' as TrendType,
    transaccionesDia: '0',
    transaccionesTrend: '',
    transaccionesTrendType: 'neutral' as TrendType,
    promedioVehiculo: formatearCOP(0),
    promedioTrend: '',
  };

  selectedRango: Rango = 'TODOS';
  searchGuarda = '';
  currentPage = 1;
  readonly pageSize = 8;

  recaudos: RecaudoItem[] = [];

  /** Formato colombiano ($ 30.000) también en el template; el pipe `number` usaría en-US (30,000). */
  readonly cop = formatearCOP;
  arqueoPendiente: ArqueoPendiente | null = null;
  arqueoConciliado = false;
  ultimoArqueoTexto = '';
  isArqueoModalOpen = false;

  ngOnInit(): void {
    this.cargarRecaudos();
  }

  cargarRecaudos(): void {
    this.cargando = true;
    this.error = null;

    this.recaudosService.cargarRecaudos().subscribe({
      next: (datos) => {
        this.procesarDatos(datos);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.error = mensajeDeError(err, 'No se pudo cargar la información financiera');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  // ==========================================================================
  // Procesamiento
  // ==========================================================================

  private procesarDatos(datos: RecaudosDatos): void {
    const registros = new Map(datos.registros.map((r) => [r.id_registro, r]));
    const vehiculos = new Map(datos.vehiculos.map((v) => [v.placa.toUpperCase(), v]));
    const turnos = new Map(datos.turnos.map((t) => [t.id_turno, t]));
    const pagosFacturados = new Set(datos.recaudos.map((r) => r.id_pago));

    this.recaudos = datos.pagos
      .map((pago) => {
        const registro = registros.get(pago.id_registro);
        const placa = (registro?.placa ?? 'N/D').toUpperCase();
        const valor = aNumero(pago.monto_total);
        return {
          id: pago.id_pago,
          idTurno: pago.id_turno,
          fecha: pago.fecha_caja,
          fechaHora: `${pago.fecha_caja} ${horaCorta(pago.hora_caja)}`,
          placa,
          tipo: vehiculos.get(placa)?.clase_vehiculo ?? 'Vehículo',
          tiempo: this.duracion(registro),
          valor,
          valorFormateado: formatearCOP(valor),
          metodoPago: pago.metodo_pago.toUpperCase(),
          esEfectivo: this.esEfectivo(pago),
          guarda: this.nombreGuarda(turnos.get(pago.id_turno)),
          estado: pagosFacturados.has(pago.id_pago) ? 'Facturado' : 'Liquidado',
        } satisfies RecaudoItem;
      })
      .sort((a, b) => b.fechaHora.localeCompare(a.fechaHora) || b.id - a.id);

    this.calcularMetricas();
    this.prepararArqueo(datos.turnos, datos.pagos);
    if (this.currentPage > this.totalPages) this.currentPage = 1;
  }

  private calcularMetricas(): void {
    const hoy = fechaHoyIso();
    const ayer = sumarDiasIso(hoy, -1);
    const inicioSemana = sumarDiasIso(hoy, -6);
    const inicioSemanaAnterior = sumarDiasIso(hoy, -13);

    const sumar = (items: RecaudoItem[]) => items.reduce((total, r) => total + r.valor, 0);
    const deHoy = this.recaudos.filter((r) => r.fecha === hoy);
    const deAyer = this.recaudos.filter((r) => r.fecha === ayer);
    const semana = this.recaudos.filter((r) => r.fecha >= inicioSemana);
    const semanaAnterior = this.recaudos.filter((r) => r.fecha >= inicioSemanaAnterior && r.fecha < inicioSemana);

    this.metrics.recaudoHoy = formatearCOP(sumar(deHoy));
    [this.metrics.recaudoHoyTrend, this.metrics.recaudoHoyTrendType] = this.comparar(sumar(deHoy), sumar(deAyer), 'ayer');

    this.metrics.recaudoSemanal = formatearCOP(sumar(semana));
    [this.metrics.recaudoSemanalTrend, this.metrics.recaudoSemanalTrendType] = this.comparar(
      sumar(semana),
      sumar(semanaAnterior),
      'semana anterior',
    );

    this.metrics.transaccionesDia = String(deHoy.length);
    const diferencia = deHoy.length - deAyer.length;
    this.metrics.transaccionesTrend = `${diferencia >= 0 ? '+' : ''}${diferencia} vs. ayer`;
    this.metrics.transaccionesTrendType = diferencia > 0 ? 'positive' : diferencia < 0 ? 'negative' : 'neutral';

    const total = this.recaudos.length;
    this.metrics.promedioVehiculo = formatearCOP(total ? Math.round(sumar(this.recaudos) / total) : 0);
    this.metrics.promedioTrend = `${total} ${total === 1 ? 'pago' : 'pagos'} en total`;
  }

  private comparar(actual: number, anterior: number, periodo: string): [string, TrendType] {
    if (anterior === 0) {
      return [actual > 0 ? `Sin recaudo ${periodo}` : 'Sin movimientos', 'neutral'];
    }
    const porcentaje = ((actual - anterior) / anterior) * 100;
    const texto = `${porcentaje >= 0 ? '+' : ''}${porcentaje.toFixed(1)}% vs. ${periodo}`;
    return [texto, porcentaje > 0 ? 'positive' : porcentaje < 0 ? 'negative' : 'neutral'];
  }

  /**
   * Turno pendiente de conciliar: el guarda lo cerró ("Cerrado") y el
   * administrador aún no ejecutó el arqueo (que lo deja "Cuadrado" o
   * "Descuadre detectado").
   */
  private prepararArqueo(turnos: TurnoApi[], pagos: PagoApi[]): void {
    const recientes = [...turnos].sort(
      (a, b) => b.fecha_turno.localeCompare(a.fecha_turno) || b.id_turno - a.id_turno,
    );
    const pendiente = recientes.find((t) => t.estado.toLowerCase() === 'cerrado');
    const conciliado = recientes.find((t) => ESTADOS_CONCILIADOS.includes(t.estado.toLowerCase()));

    this.arqueoConciliado = !pendiente && !!conciliado;
    this.ultimoArqueoTexto = conciliado
      ? `Último arqueo: ${this.tituloTurno(conciliado)} — ${conciliado.estado}.`
      : '';

    if (!pendiente) {
      this.arqueoPendiente = null;
      return;
    }

    const pagosTurno = pagos.filter((p) => p.id_turno === pendiente.id_turno);
    const totalEfectivo = pagosTurno.filter((p) => this.esEfectivo(p)).reduce((t, p) => t + aNumero(p.monto_total), 0);
    const totalGeneral = pagosTurno.reduce((t, p) => t + aNumero(p.monto_total), 0);

    this.arqueoPendiente = {
      idTurno: pendiente.id_turno,
      tituloTurno: this.tituloTurno(pendiente),
      guardaNombre: this.nombreGuarda(pendiente),
      totalEfectivo,
      totalDigital: totalGeneral - totalEfectivo,
      totalGeneral,
      cantidadTransacciones: pagosTurno.length,
      recaudoFisico: aNumero(pendiente.recaudo_fisico),
    };
  }

  private tituloTurno(turno: TurnoApi): string {
    return `turno #${turno.id_turno} del ${turno.fecha_turno} (${horaCorta(turno.hora_inicio)} - ${horaCorta(turno.hora_fin)})`;
  }

  private nombreGuarda(turno: TurnoApi | undefined): string {
    if (!turno) return 'Sin turno';
    return turno.guardia_nombre ?? `Doc. ${turno.num_documento_guardia}`;
  }

  private esEfectivo(pago: PagoApi): boolean {
    return pago.metodo_pago.toLowerCase() === 'efectivo';
  }

  private duracion(registro: RegistroAccesoApi | undefined): string {
    if (!registro?.fecha_salida || !registro.hora_salida) return 'En curso';
    const inicio = new Date(`${registro.fecha_entrada}T${registro.hora_entrada}`).getTime();
    const fin = new Date(`${registro.fecha_salida}T${registro.hora_salida}`).getTime();
    const minutos = Math.round((fin - inicio) / 60_000);
    if (!Number.isFinite(minutos) || minutos < 0) return '--';
    return `${Math.floor(minutos / 60)}h ${String(minutos % 60).padStart(2, '0')}m`;
  }

  // ==========================================================================
  // Filtros y paginación
  // ==========================================================================

  get filteredRecaudos(): RecaudoItem[] {
    const hoy = fechaHoyIso();
    const desde = this.selectedRango === 'HOY' ? hoy : this.selectedRango === 'SEMANA' ? sumarDiasIso(hoy, -6) : '';
    const q = this.searchGuarda.toLowerCase().trim();

    return this.recaudos.filter((r) => {
      const enRango = !desde || r.fecha >= desde;
      const coincide =
        !q ||
        r.guarda.toLowerCase().includes(q) ||
        r.placa.toLowerCase().includes(q) ||
        r.tipo.toLowerCase().includes(q) ||
        r.metodoPago.toLowerCase().includes(q);
      return enRango && coincide;
    });
  }

  get totalPages(): number {
    return Math.ceil(this.filteredRecaudos.length / this.pageSize) || 1;
  }

  get paginatedRecaudos(): RecaudoItem[] {
    const inicio = (this.currentPage - 1) * this.pageSize;
    return this.filteredRecaudos.slice(inicio, inicio + this.pageSize);
  }

  /** Números de página para los botones del pie de tabla. */
  get paginas(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  get paginationText(): string {
    const total = this.filteredRecaudos.length;
    if (total === 0) return 'Mostrando 0 transacciones';
    const inicio = (this.currentPage - 1) * this.pageSize + 1;
    const fin = Math.min(this.currentPage * this.pageSize, total);
    return `Mostrando ${inicio} a ${fin} de ${total} transacciones`;
  }

  onFilterChange(): void {
    this.currentPage = 1;
  }

  limpiarFiltros(): void {
    this.selectedRango = 'TODOS';
    this.searchGuarda = '';
    this.currentPage = 1;
  }

  prevPage(): void {
    if (this.currentPage > 1) this.currentPage--;
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) this.currentPage++;
  }

  goToPage(pagina: number): void {
    this.currentPage = Math.min(Math.max(1, pagina), this.totalPages);
  }

  // ==========================================================================
  // Exportación
  // ==========================================================================

  exportarExcel(): void {
    this.exportar('recaudos', this.filteredRecaudos);
  }

  exportarArqueoExcel(): void {
    if (!this.arqueoPendiente) return;
    const idTurno = this.arqueoPendiente.idTurno;
    this.exportar(`arqueo_turno_${idTurno}`, this.recaudos.filter((r) => r.idTurno === idTurno));
  }

  private exportar(nombre: string, items: RecaudoItem[]): void {
    descargarCsv(
      nombre,
      ['Pago', 'Fecha / hora', 'Placa', 'Tipo', 'Tiempo', 'Valor', 'Método de pago', 'Guarda', 'Estado'],
      items.map((r) => [r.id, r.fechaHora, r.placa, r.tipo, r.tiempo, r.valor, r.metodoPago, r.guarda, r.estado]),
    );
  }

  // ==========================================================================
  // Arqueo
  // ==========================================================================

  openArqueoModal(): void {
    this.isArqueoModalOpen = true;
  }

  closeArqueoModal(): void {
    if (this.guardando) return;
    this.isArqueoModalOpen = false;
  }

  /** Ejecuta el arqueo en el backend con el recaudo físico que reportó el guarda. */
  conciliarArqueo(): void {
    const arqueo = this.arqueoPendiente;
    if (!arqueo) return;

    this.guardando = true;
    this.recaudosService.conciliarArqueo(arqueo.idTurno, arqueo.recaudoFisico).subscribe({
      next: (resultado) => {
        this.guardando = false;
        this.isArqueoModalOpen = false;
        const diferencia = aNumero(resultado.diferencia);
        this.mostrarFeedback(
          resultado.estado === 'Cuadrado' ? 'Arqueo cuadrado' : 'Descuadre detectado',
          `Efectivo en sistema: ${formatearCOP(aNumero(resultado.total_sistema))}. ` +
            `Recaudo físico: ${formatearCOP(aNumero(resultado.recaudo_fisico))}. ` +
            `Diferencia: ${formatearCOP(diferencia)}.`,
          resultado.estado === 'Cuadrado' ? 'success' : 'error',
        );
        this.cargarRecaudos();
      },
      error: (err: unknown) => {
        this.guardando = false;
        this.mostrarFeedback('No se concilió el arqueo', mensajeDeError(err, 'Error en el arqueo'), 'error');
      },
    });
  }

  closeFeedback(): void {
    this.feedback.set(null);
  }

  private mostrarFeedback(title: string, message: string, type: Feedback['type']): void {
    this.feedback.set({ title, message, type });
    this.cdr.markForCheck();
  }
}
