import { HttpErrorResponse } from '@angular/common/http';

import { etiquetaCampo, mensajeDeError } from './admin-api-service';

const error400 = (error: unknown) => new HttpErrorResponse({ status: 400, error });

describe('mensajeDeError', () => {
  it('muestra el nombre legible del campo, no el técnico', () => {
    const mensaje = mensajeDeError(
      error400({ num_documento: ['Ya existe una persona registrada con este documento.'] }),
      'No se pudo registrar el usuario',
    );

    expect(mensaje).toBe('No se pudo registrar el usuario: Documento: Ya existe una persona registrada con este documento.');
    expect(mensaje).not.toContain('num_documento');
  });

  it('acepta mensajes sueltos (no lista) y varios campos', () => {
    const mensaje = mensajeDeError(
      error400({ num_pisos: 'En la Torre A hay apartamentos que quedarían por fuera: 401.', cantidad: ['Mínimo 1.'] }),
      'No se pudieron crear las torres',
    );

    expect(mensaje).toBe(
      'No se pudieron crear las torres: Pisos por torre: En la Torre A hay apartamentos que quedarían por fuera: 401. | Número de torres: Mínimo 1.',
    );
  });

  it('no antepone nada a los errores generales ni al detail', () => {
    expect(mensajeDeError(error400({ non_field_errors: ['La Torre A no usa la nomenclatura elegida.'] }), 'No se pudo guardar'))
      .toBe('No se pudo guardar: La Torre A no usa la nomenclatura elegida.');
    expect(mensajeDeError(new HttpErrorResponse({ status: 409, error: { detail: 'Tiene apartamentos.' } }), 'No se pudo eliminar'))
      .toBe('No se pudo eliminar: Tiene apartamentos.');
  });

  it('conserva los mensajes por estado HTTP', () => {
    expect(mensajeDeError(new HttpErrorResponse({ status: 0 }))).toContain('No hay conexión');
    expect(mensajeDeError(new HttpErrorResponse({ status: 403 }))).toBe('No tiene permisos para realizar esta acción.');
    expect(mensajeDeError(new Error('x'), 'Falló')).toBe('Falló.');
  });
});

describe('etiquetaCampo', () => {
  it('usa el mapa y, si no conoce el campo, lo vuelve legible', () => {
    expect(etiquetaCampo('aptos_por_piso')).toBe('Apartamentos por piso');
    expect(etiquetaCampo('fecha_ingreso')).toBe('Fecha ingreso');
  });
});
