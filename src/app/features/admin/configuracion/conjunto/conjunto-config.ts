import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';

import { EstadoCargaComponent } from '@shared/components/estado-carga/estado-carga';
import {
  ConfiguracionConjuntoApi,
  ConfiguracionConjuntoEntrada,
  GenerarTorresEntrada,
  ResumenCupo,
  TorreApi,
} from '../../../../core/models/conjunto.model';
import { mensajeDeError } from '../../../../core/services/admin-api-service';
import { ConjuntoService } from '../../../../core/services/conjunto.service';
import { MAX_TORRES, ejemplosApto, errorCapacidad, nombreTorre, rangoTorre } from './nomenclatura';

const MAX_CUPOS = 999;

interface Aviso {
  tipo: 'ok' | 'error' | 'advertencia';
  texto: string;
}

interface EdicionTorre {
  idTorre: number;
  numPisos: number;
  aptosPorPiso: number;
}

function enteroEnRango(valor: unknown, minimo: number, maximo: number): boolean {
  return Number.isInteger(valor) && (valor as number) >= minimo && (valor as number) <= maximo;
}

/**
 * Estructura del conjunto: nomenclatura de torres y apartamentos, cupos de
 * parqueadero y torres. El backend valida todo; aquí se valida lo mismo para
 * dar respuesta inmediata y mostrar una vista previa.
 */
@Component({
  selector: 'app-conjunto-config',
  standalone: true,
  imports: [FormsModule, EstadoCargaComponent],
  templateUrl: './conjunto-config.html',
  styleUrls: ['./conjunto-config.scss'],
})
export class ConjuntoConfigComponent implements OnInit {
  private readonly servicio = inject(ConjuntoService);

  readonly cargando = signal(true);
  readonly errorCarga = signal<string | null>(null);
  readonly config = signal<ConfiguracionConjuntoApi | null>(null);
  readonly torres = signal<TorreApi[]>([]);

  readonly guardandoConfig = signal(false);
  readonly avisoConfig = signal<Aviso | null>(null);
  readonly generando = signal(false);
  readonly avisoTorres = signal<Aviso | null>(null);
  readonly edicion = signal<EdicionTorre | null>(null);
  readonly confirmandoEliminar = signal<number | null>(null);
  readonly procesandoTorre = signal<number | null>(null);

  readonly configurado = computed(() => this.config() !== null);
  readonly capacidadTotal = computed(() => this.torres().reduce((total, t) => total + t.capacidad, 0));

  form: ConfiguracionConjuntoEntrada = {
    nombre_conjunto: '',
    nomenclatura_torre: 'LETRA',
    formato_apto: 'PISO_UNIDAD',
    digitos_unidad: 2,
    cupos_carro: 0,
    cupos_moto: 0,
  };

  generar: GenerarTorresEntrada = { cantidad: 1, num_pisos: 5, aptos_por_piso: 4 };

  readonly maxCupos = MAX_CUPOS;

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.errorCarga.set(null);
    forkJoin({
      config: this.servicio.obtenerConfiguracion(),
      torres: this.servicio.listarTorres(),
    }).subscribe({
      next: ({ config, torres }) => {
        this.aplicarConfig(config);
        this.torres.set(torres);
        this.generar.cantidad = Math.max(torres.length, 1);
        this.cargando.set(false);
      },
      error: (err: unknown) => {
        this.errorCarga.set(mensajeDeError(err, 'No se pudo cargar la estructura del conjunto'));
        this.cargando.set(false);
      },
    });
  }

  // ---------------------------------------------------------------- vista previa

  get ejemploTorre(): string {
    return nombreTorre(1, this.form.nomenclatura_torre);
  }

  get ejemplosApto(): string[] {
    return ejemplosApto(this.form.formato_apto, this.form.digitos_unidad);
  }

  rango(torre: Pick<TorreApi, 'num_pisos' | 'aptos_por_piso'>): string {
    const config = this.config();
    if (!config) return '—';
    const { primero, ultimo } = rangoTorre(config.formato_apto, config.digitos_unidad, torre.num_pisos, torre.aptos_por_piso);
    return `${primero} – ${ultimo}`;
  }

  // ---------------------------------------------------------------- configuración

  get errorFormulario(): string | null {
    if (!this.form.nombre_conjunto.trim()) return 'Escriba el nombre del conjunto.';
    if (!enteroEnRango(this.form.cupos_carro, 0, MAX_CUPOS) || !enteroEnRango(this.form.cupos_moto, 0, MAX_CUPOS)) {
      return `Los cupos deben ser números enteros entre 0 y ${MAX_CUPOS}.`;
    }
    return null;
  }

  guardarConfiguracion(): void {
    if (this.errorFormulario || this.guardandoConfig()) return;
    this.guardandoConfig.set(true);
    this.avisoConfig.set(null);
    this.servicio
      .guardarConfiguracion({ ...this.form, nombre_conjunto: this.form.nombre_conjunto.trim() })
      .subscribe({
        next: (config) => {
          this.aplicarConfig(config);
          this.avisoConfig.set(this.resumenGuardado(config));
          this.guardandoConfig.set(false);
        },
        error: (err: unknown) => {
          this.avisoConfig.set({ tipo: 'error', texto: mensajeDeError(err, 'No se pudo guardar la configuración') });
          this.guardandoConfig.set(false);
        },
      });
  }

  private aplicarConfig(config: ConfiguracionConjuntoApi | null): void {
    this.config.set(config);
    if (!config) return;
    this.form = {
      nombre_conjunto: config.nombre_conjunto,
      nomenclatura_torre: config.nomenclatura_torre,
      formato_apto: config.formato_apto,
      digitos_unidad: config.digitos_unidad,
      cupos_carro: config.cupos_carro,
      cupos_moto: config.cupos_moto,
    };
  }

  private resumenGuardado(config: ConfiguracionConjuntoApi): Aviso {
    const p = config.parqueaderos;
    if (!p) return { tipo: 'ok', texto: 'Configuración guardada.' };
    const describir = (r: ResumenCupo, nombre: string) =>
      r.creadas > 0 ? `se crearon ${r.creadas} celdas de ${nombre}` : null;
    const creadas = [describir(p.carro, 'carro'), describir(p.moto, 'moto')].filter(Boolean);
    const sobrantes = [
      p.carro.sobrantes ? `${p.carro.sobrantes} de carro` : null,
      p.moto.sobrantes ? `${p.moto.sobrantes} de moto` : null,
    ].filter(Boolean);

    let texto = 'Configuración guardada';
    texto += creadas.length ? `: ${creadas.join(' y ')}.` : '.';
    if (sobrantes.length) {
      texto += ` Hay más celdas que cupos (${sobrantes.join(' y ')}). No se borran automáticamente porque pueden estar ocupadas o asignadas.`;
      return { tipo: 'advertencia', texto };
    }
    return { tipo: 'ok', texto };
  }

  // ---------------------------------------------------------------- torres

  get maxTorres(): number {
    return MAX_TORRES[this.config()?.nomenclatura_torre ?? 'NUMERO'];
  }

  get errorGenerar(): string | null {
    const config = this.config();
    if (!config) return null;
    const { cantidad, num_pisos, aptos_por_piso } = this.generar;
    if (!enteroEnRango(cantidad, 1, this.maxTorres)) return `El número de torres va de 1 a ${this.maxTorres}.`;
    if (!enteroEnRango(num_pisos, 1, 99) || !enteroEnRango(aptos_por_piso, 1, 99)) {
      return 'Pisos y apartamentos por piso van de 1 a 99.';
    }
    return errorCapacidad(config.formato_apto, config.digitos_unidad, num_pisos, aptos_por_piso);
  }

  generarTorres(): void {
    if (this.errorGenerar || this.generando()) return;
    this.generando.set(true);
    this.avisoTorres.set(null);
    this.servicio.generarTorres({ ...this.generar }).subscribe({
      next: ({ creadas, torres }) => {
        this.torres.set(torres);
        this.actualizarTotal();
        this.avisoTorres.set(
          creadas.length
            ? { tipo: 'ok', texto: `Torres creadas: ${creadas.join(', ')}.` }
            : { tipo: 'advertencia', texto: 'No se creó ninguna torre: ya existen todas. Las existentes no se modifican.' },
        );
        this.generando.set(false);
      },
      error: (err: unknown) => {
        this.avisoTorres.set({ tipo: 'error', texto: mensajeDeError(err, 'No se pudieron crear las torres') });
        this.generando.set(false);
      },
    });
  }

  editar(torre: TorreApi): void {
    this.confirmandoEliminar.set(null);
    this.edicion.set({ idTorre: torre.id_torre, numPisos: torre.num_pisos, aptosPorPiso: torre.aptos_por_piso });
  }

  cancelarEdicion(): void {
    this.edicion.set(null);
  }

  get errorEdicion(): string | null {
    const edicion = this.edicion();
    const config = this.config();
    if (!edicion || !config) return null;
    if (!enteroEnRango(edicion.numPisos, 1, 99) || !enteroEnRango(edicion.aptosPorPiso, 1, 99)) {
      return 'Pisos y apartamentos por piso van de 1 a 99.';
    }
    return errorCapacidad(config.formato_apto, config.digitos_unidad, edicion.numPisos, edicion.aptosPorPiso);
  }

  guardarEdicion(): void {
    const edicion = this.edicion();
    if (!edicion || this.errorEdicion) return;
    this.procesandoTorre.set(edicion.idTorre);
    this.servicio
      .actualizarTorre(edicion.idTorre, { num_pisos: edicion.numPisos, aptos_por_piso: edicion.aptosPorPiso })
      .subscribe({
        next: (actualizada) => {
          this.torres.update((lista) => lista.map((t) => (t.id_torre === actualizada.id_torre ? actualizada : t)));
          this.edicion.set(null);
          this.procesandoTorre.set(null);
          this.avisoTorres.set({ tipo: 'ok', texto: `Torre ${actualizada.nombre} actualizada.` });
        },
        error: (err: unknown) => {
          this.procesandoTorre.set(null);
          this.avisoTorres.set({ tipo: 'error', texto: mensajeDeError(err, 'No se pudo actualizar la torre') });
        },
      });
  }

  pedirEliminar(torre: TorreApi): void {
    this.edicion.set(null);
    this.confirmandoEliminar.set(torre.id_torre);
  }

  eliminar(torre: TorreApi): void {
    this.procesandoTorre.set(torre.id_torre);
    this.servicio.eliminarTorre(torre.id_torre).subscribe({
      next: () => {
        this.torres.update((lista) => lista.filter((t) => t.id_torre !== torre.id_torre));
        this.actualizarTotal();
        this.confirmandoEliminar.set(null);
        this.procesandoTorre.set(null);
        this.avisoTorres.set({ tipo: 'ok', texto: `Torre ${torre.nombre} eliminada.` });
      },
      error: (err: unknown) => {
        this.confirmandoEliminar.set(null);
        this.procesandoTorre.set(null);
        // Un 409 ya trae el motivo completo ("No se puede eliminar la Torre A: tiene…").
        const detalle = err instanceof HttpErrorResponse && err.status === 409 ? err.error?.detail : null;
        this.avisoTorres.set({
          tipo: 'error',
          texto: typeof detalle === 'string' ? detalle : mensajeDeError(err, `No se pudo eliminar la Torre ${torre.nombre}`),
        });
      },
    });
  }

  private actualizarTotal(): void {
    const config = this.config();
    if (config) this.config.set({ ...config, total_torres: this.torres().length });
  }
}
