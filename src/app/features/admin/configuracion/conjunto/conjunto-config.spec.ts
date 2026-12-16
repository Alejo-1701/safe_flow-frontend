import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { ConfiguracionConjuntoApi, ConfiguracionConjuntoEntrada, TorreApi } from '../../../../core/models/conjunto.model';
import { ConjuntoService } from '../../../../core/services/conjunto.service';
import { ConjuntoConfigComponent } from './conjunto-config';

const CONFIG: ConfiguracionConjuntoApi = {
  nombre_conjunto: 'Conjunto Prueba',
  nomenclatura_torre: 'LETRA',
  formato_apto: 'PISO_UNIDAD',
  digitos_unidad: 2,
  cupos_carro: 3,
  cupos_moto: 2,
  actualizado_en: '2026-12-16T10:00:00Z',
  total_torres: 1,
  celdas: { carro: 3, moto: 2 },
};

const TORRE: TorreApi = { id_torre: 1, nombre: 'A', num_pisos: 5, aptos_por_piso: 4, capacidad: 20 };

function crearServicio(config: ConfiguracionConjuntoApi | null, torres: TorreApi[] = []) {
  return {
    obtenerConfiguracion: vi.fn(() => of(config)),
    listarTorres: vi.fn(() => of(torres)),
    guardarConfiguracion: vi.fn((datos: ConfiguracionConjuntoEntrada) =>
      of({
        ...CONFIG,
        ...datos,
        celdas: { carro: 50, moto: 3 },
        parqueaderos: {
          carro: { cupo: 50, existentes: 3, creadas: 47, sobrantes: 0 },
          moto: { cupo: 1, existentes: 3, creadas: 0, sobrantes: 2 },
        },
      }),
    ),
    generarTorres: vi.fn(() => of({ creadas: ['B'], torres: [TORRE, { ...TORRE, id_torre: 2, nombre: 'B' }] })),
    actualizarTorre: vi.fn(),
    eliminarTorre: vi.fn(() => throwError(() => new HttpErrorResponse({
      status: 409,
      error: { detail: 'No se puede eliminar la Torre A: tiene 2 apartamento(s) registrado(s).' },
    }))),
  };
}

async function montar(servicio: ReturnType<typeof crearServicio>) {
  await TestBed.configureTestingModule({
    imports: [ConjuntoConfigComponent],
    providers: [{ provide: ConjuntoService, useValue: servicio }],
  }).compileComponents();
  const fixture: ComponentFixture<ConjuntoConfigComponent> = TestBed.createComponent(ConjuntoConfigComponent);
  await fixture.whenStable();
  return fixture;
}

const texto = (fixture: ComponentFixture<unknown>) => (fixture.nativeElement as HTMLElement).textContent ?? '';

describe('ConjuntoConfigComponent', () => {
  it('sin configuración invita a definirla y no muestra la sección de torres', async () => {
    const fixture = await montar(crearServicio(null));
    expect(texto(fixture)).toContain('Aún no se ha definido la estructura');
    expect(texto(fixture)).not.toContain('Crear torres faltantes');
  });

  it('muestra la vista previa según la nomenclatura elegida', async () => {
    const fixture = await montar(crearServicio(null));
    const componente = fixture.componentInstance;
    expect(componente.ejemploTorre).toBe('A');
    expect(componente.ejemplosApto).toEqual(['101', '102', '201']);

    componente.form.nomenclatura_torre = 'NUMERO';
    componente.form.formato_apto = 'CONSECUTIVO';
    expect(componente.ejemploTorre).toBe('1');
    expect(componente.ejemplosApto).toEqual(['01', '02', '05']);
  });

  it('no permite guardar sin nombre ni con cupos inválidos', async () => {
    const servicio = crearServicio(null);
    const fixture = await montar(servicio);
    const componente = fixture.componentInstance;

    expect(componente.errorFormulario).toContain('nombre');
    componente.form.nombre_conjunto = 'Conjunto';
    componente.form.cupos_carro = 1000;
    expect(componente.errorFormulario).toContain('999');
    componente.guardarConfiguracion();
    expect(servicio.guardarConfiguracion).not.toHaveBeenCalled();
  });

  it('guarda con el nombre recortado e informa celdas creadas y sobrantes', async () => {
    const servicio = crearServicio(null);
    const fixture = await montar(servicio);
    const componente = fixture.componentInstance;
    componente.form = { ...componente.form, nombre_conjunto: '  Conjunto Prueba  ', cupos_carro: 50, cupos_moto: 1 };

    componente.guardarConfiguracion();
    await fixture.whenStable();

    expect(servicio.guardarConfiguracion).toHaveBeenCalledWith(expect.objectContaining({ nombre_conjunto: 'Conjunto Prueba' }));
    const aviso = componente.avisoConfig();
    expect(aviso?.tipo).toBe('advertencia');
    expect(aviso?.texto).toContain('se crearon 47 celdas de carro');
    expect(aviso?.texto).toContain('2 de moto');
    expect(componente.configurado()).toBe(true);
  });

  it('valida la capacidad antes de generar torres', async () => {
    const fixture = await montar(crearServicio({ ...CONFIG, digitos_unidad: 1 }));
    const componente = fixture.componentInstance;
    componente.generar = { cantidad: 2, num_pisos: 5, aptos_por_piso: 10 };
    expect(componente.errorGenerar).toContain('máximo 9');
    componente.generar.cantidad = 27;
    componente.generar.aptos_por_piso = 4;
    expect(componente.errorGenerar).toContain('1 a 26');
  });

  it('lista torres con su rango y agrega las generadas', async () => {
    const servicio = crearServicio(CONFIG, [TORRE]);
    const fixture = await montar(servicio);
    expect(texto(fixture)).toContain('Torre A');
    expect(texto(fixture)).toContain('101 – 504');

    const componente = fixture.componentInstance;
    componente.generar = { cantidad: 2, num_pisos: 5, aptos_por_piso: 4 };
    componente.generarTorres();
    await fixture.whenStable();

    expect(componente.torres().map((t) => t.nombre)).toEqual(['A', 'B']);
    expect(componente.config()?.total_torres).toBe(2);
    expect(componente.avisoTorres()?.texto).toContain('B');
  });

  it('muestra el motivo cuando el backend no deja eliminar una torre', async () => {
    const fixture = await montar(crearServicio(CONFIG, [TORRE]));
    const componente = fixture.componentInstance;

    componente.eliminar(TORRE);
    await fixture.whenStable();

    expect(componente.torres()).toHaveLength(1);
    expect(componente.avisoTorres()?.tipo).toBe('error');
    expect(componente.avisoTorres()?.texto).toBe('No se puede eliminar la Torre A: tiene 2 apartamento(s) registrado(s).');
  });
});
