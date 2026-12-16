import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ApartamentoApi } from '../../../../core/models/admin-api.model';
import { ConfiguracionConjuntoApi } from '../../../../core/models/conjunto.model';
import { RegistroUsuarioService } from '../../../../core/services/registro-usuario.service';
import { RegistroUsuarioComponent, errorContrasenia } from './registro-usuario';

const CONFIG: ConfiguracionConjuntoApi = {
  nombre_conjunto: 'Prueba',
  nomenclatura_torre: 'LETRA',
  formato_apto: 'PISO_UNIDAD',
  digitos_unidad: 2,
  cupos_carro: 0,
  cupos_moto: 0,
  actualizado_en: '',
  total_torres: 1,
  celdas: { carro: 0, moto: 0 },
};

const APTO_402: ApartamentoApi = {
  id_apartamento: 402,
  torre: 'A',
  numero_apto: '402',
  doc_propietario: '1000000001',
  propietario_nombre: 'Ana Lopez',
  residentes: [],
};

function crearServicio(registrar = vi.fn(() => of({
  num_documento: '3000000001',
  nombre_completo: 'Sofia Rios Vela',
  rol: 'Propietario',
  apartamentos: [],
  reside_en: null,
}))) {
  return {
    cargarCatalogos: vi.fn(() => of({
      empresas: [{ nit: '900123456', nombre_empresa: 'Seguridad Integral SA', rep_legal: '', telefono: '', email: '', direccion: '' }],
      apartamentos: [APTO_402],
      torres: [{ id_torre: 1, nombre: 'A', num_pisos: 5, aptos_por_piso: 4, capacidad: 20 }],
      config: CONFIG,
    })),
    registrar,
  };
}

async function montar(servicio = crearServicio()) {
  await TestBed.configureTestingModule({
    imports: [RegistroUsuarioComponent],
    providers: [{ provide: RegistroUsuarioService, useValue: servicio }],
  }).compileComponents();
  const fixture = TestBed.createComponent(RegistroUsuarioComponent);
  await fixture.whenStable();
  return { fixture, componente: fixture.componentInstance, servicio };
}

function llenarDatosBasicos(c: RegistroUsuarioComponent) {
  c.documento = '3000000001';
  c.primerNombre = ' Sofia ';
  c.primerApellido = 'Rios';
  c.segundoApellido = 'Vela';
  c.contrasenia = 'ClaveSegura2026!';
}

describe('RegistroUsuarioComponent', () => {
  it('valida la contraseña como el backend', () => {
    expect(errorContrasenia('corta')).toContain('8');
    expect(errorContrasenia('12345678')).toContain('números');
    expect(errorContrasenia('ClaveSegura2026!')).toBeNull();
  });

  it('no envía con datos incompletos y solo muestra errores tras intentar', async () => {
    const { componente, servicio } = await montar();
    expect(componente.error('documento')).toBeNull();

    componente.registrar();

    expect(servicio.registrar).not.toHaveBeenCalled();
    expect(componente.error('documento')).toContain('dígitos');
    expect(componente.error('apartamento')).toContain('Seleccione'); // rol por defecto: residente
  });

  it('describe cada apartamento del propietario: nuevo, existente o inválido', async () => {
    const { componente } = await montar();
    expect(componente.estadoFila({ torre: 'a', numero: '101', reside: false }).tipo).toBe('nuevo');
    const existente = componente.estadoFila({ torre: 'A', numero: '402', reside: false });
    expect(existente.tipo).toBe('existe');
    expect(existente.texto).toContain('Ana Lopez');
    expect(componente.estadoFila({ torre: 'A', numero: '105', reside: false }).tipo).toBe('error');
    expect(componente.estadoFila({ torre: 'Z', numero: '101', reside: false }).texto).toContain('no está registrada');
  });

  it('solo permite vivir en uno de sus apartamentos', async () => {
    const { componente } = await montar();
    componente.agregarFila();
    componente.marcarResidencia(0);
    componente.marcarResidencia(1);
    expect(componente.filas.map((f) => f.reside)).toEqual([false, true]);
    componente.marcarResidencia(1);
    expect(componente.filas.map((f) => f.reside)).toEqual([false, false]);
  });

  it('envía al propietario que también reside con datos normalizados', async () => {
    const { componente, servicio } = await montar();
    llenarDatosBasicos(componente);
    componente.rol = 'PROPIETARIO';
    componente.filas = [
      { torre: 'a', numero: '101', reside: true },
      { torre: 'A', numero: '402', reside: false },
    ];

    componente.registrar();

    expect(servicio.registrar).toHaveBeenCalledWith(expect.objectContaining({
      rol: 'PROPIETARIO',
      primer_nombre: 'Sofia',
      apartamentos: [
        { torre: 'A', numero_apto: '101', reside: true },
        { torre: 'A', numero_apto: '402', reside: false },
      ],
    }));
    expect(componente.resultado()?.nombre_completo).toBe('Sofia Rios Vela');
  });

  it('detecta apartamentos repetidos antes de enviar', async () => {
    const { componente, servicio } = await montar();
    llenarDatosBasicos(componente);
    componente.rol = 'PROPIETARIO';
    componente.filas = [
      { torre: 'A', numero: '101', reside: false },
      { torre: 'a', numero: '101', reside: false },
    ];
    componente.registrar();
    expect(servicio.registrar).not.toHaveBeenCalled();
    expect(componente.error('fila1')).toBe('Apartamento repetido.');
  });

  it('solo dice "También" cuando el propietario además vive en el conjunto', async () => {
    const { componente } = await montar();
    const casa = { id_apartamento: 8, torre: 'A', numero_apto: '102' };
    const base = { num_documento: '3000000002', nombre_completo: 'Persona de Prueba', reside_en: casa };

    expect(componente.textoResidencia({ ...base, rol: 'Residente', apartamentos: [] }))
      .toBe('Quedó como residente de la Torre A · Apto 102.');
    expect(componente.textoResidencia({
      ...base,
      rol: 'Propietario',
      apartamentos: [{ id_apartamento: 8, torre: 'A', numero_apto: '102', accion: 'creado', propietario_anterior: null }],
    })).toBe('También quedó como residente de la Torre A · Apto 102.');
    expect(componente.textoResidencia({ ...base, rol: 'Guarda', apartamentos: [], reside_en: null })).toBeNull();
  });

  it('muestra el error del backend sin cerrar el formulario', async () => {
    const registrar = vi.fn(() => throwError(() => new HttpErrorResponse({
      status: 400,
      error: { num_documento: ['Ya existe una persona registrada con este documento.'] },
    })));
    const { componente } = await montar(crearServicio(registrar));
    llenarDatosBasicos(componente);
    componente.rol = 'GUARDA';
    componente.nitEmpresa = '900123456';

    componente.registrar();

    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ rol: 'GUARDA', nit_empresa: '900123456' }));
    expect(componente.errorEnvio()).toContain('Ya existe una persona');
    expect(componente.resultado()).toBeNull();
  });
});
