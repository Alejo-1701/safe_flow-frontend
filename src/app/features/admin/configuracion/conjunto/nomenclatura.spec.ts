import { ejemplosApto, errorCapacidad, formatearApto, nombreTorre, numeroAptoValido, rangoTorre } from './nomenclatura';

describe('nomenclatura del conjunto', () => {
  it('nombra torres por letra y por número', () => {
    expect(nombreTorre(1, 'LETRA')).toBe('A');
    expect(nombreTorre(26, 'LETRA')).toBe('Z');
    expect(nombreTorre(1, 'NUMERO')).toBe('1');
    expect(nombreTorre(12, 'NUMERO')).toBe('12');
  });

  it('formatea piso + unidad igual que el backend', () => {
    expect(formatearApto(1, 1, 'PISO_UNIDAD', 2, 4)).toBe('101');
    expect(formatearApto(4, 3, 'PISO_UNIDAD', 2, 4)).toBe('403');
    expect(formatearApto(12, 4, 'PISO_UNIDAD', 2, 4)).toBe('1204');
    expect(formatearApto(3, 2, 'PISO_UNIDAD', 1, 4)).toBe('32');
  });

  it('formatea consecutivo igual que el backend', () => {
    expect(formatearApto(1, 1, 'CONSECUTIVO', 2, 4)).toBe('01');
    expect(formatearApto(2, 1, 'CONSECUTIVO', 2, 4)).toBe('05');
    expect(formatearApto(3, 4, 'CONSECUTIVO', 3, 4)).toBe('012');
  });

  it('detecta torres que no caben en el formato', () => {
    expect(errorCapacidad('PISO_UNIDAD', 2, 30, 99)).toBeNull();
    expect(errorCapacidad('PISO_UNIDAD', 1, 5, 10)).toContain('máximo 9');
    expect(errorCapacidad('CONSECUTIVO', 2, 10, 9)).toBeNull();
    expect(errorCapacidad('CONSECUTIVO', 2, 10, 10)).toContain('máximo 99');
  });

  it('calcula el rango y los ejemplos', () => {
    expect(rangoTorre('PISO_UNIDAD', 2, 5, 4)).toEqual({ primero: '101', ultimo: '504' });
    expect(rangoTorre('CONSECUTIVO', 2, 5, 4)).toEqual({ primero: '01', ultimo: '20' });
    expect(ejemplosApto('PISO_UNIDAD', 2)).toEqual(['101', '102', '201']);
    expect(ejemplosApto('CONSECUTIVO', 2)).toEqual(['01', '02', '05']);
  });

  it('valida números de apartamento igual que el backend', () => {
    const piso = (n: string) => numeroAptoValido(n, 'PISO_UNIDAD', 2, 5, 4);
    expect(piso('101')).toBe(true);
    expect(piso('504')).toBe(true);
    expect(piso('105')).toBe(false); // unidad 5 > 4 por piso
    expect(piso('601')).toBe(false); // piso 6 > 5
    expect(piso('100')).toBe(false);
    expect(piso('01')).toBe(false);
    expect(piso('1O1')).toBe(false);

    const consecutivo = (n: string) => numeroAptoValido(n, 'CONSECUTIVO', 2, 5, 4);
    expect(consecutivo('20')).toBe(true);
    expect(consecutivo('21')).toBe(false);
    expect(consecutivo('00')).toBe(false);
    expect(consecutivo('1')).toBe(false);
  });
});
