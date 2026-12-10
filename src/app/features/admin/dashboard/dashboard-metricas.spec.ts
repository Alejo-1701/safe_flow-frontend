import { PagoApi, RegistroAccesoApi } from '../../../core/models/admin-api.model';
import {
  conteoPorHora,
  construirBitacora,
  horaActual,
  promedioRecaudo,
  serieRecaudo,
  sumarRecaudo,
  tiempoRelativo,
  trazoSparkline,
  variacionPorcentual,
} from './dashboard-metricas';

function registro(parcial: Partial<RegistroAccesoApi>): RegistroAccesoApi {
  return {
    id_registro: 1,
    placa: 'abc123',
    vehiculo_detalle: null,
    id_turno: 1,
    fecha_entrada: '2026-12-10',
    hora_entrada: '08:00:00',
    fecha_salida: null,
    hora_salida: null,
    celda_asignada: null,
    en_parqueadero: true,
    ...parcial,
  };
}

function pago(fecha: string, hora: string, monto: string): PagoApi {
  return { id_pago: 1, metodo_pago: 'Efectivo', fecha_caja: fecha, hora_caja: hora, monto_total: monto, id_registro: 1, id_turno: 1 };
}

describe('dashboard-metricas', () => {
  describe('construirBitacora', () => {
    it('genera entrada y salida, y ordena por el movimiento más reciente', () => {
      const eventos = construirBitacora(
        [
          registro({ id_registro: 1, placa: 'aaa111', hora_entrada: '08:00:00', hora_salida: '15:30:00', fecha_salida: '2026-12-10' }),
          registro({ id_registro: 2, placa: 'bbb222', hora_entrada: '14:00:00' }),
        ],
        () => 'RESIDENTE',
        () => 'Torre A · 101',
      );

      expect(eventos.map((e) => `${e.placa}-${e.movimiento}-${e.hora}`)).toEqual([
        'AAA111-SALIDA-15:30',
        'BBB222-ENTRADA-14:00',
        'AAA111-ENTRADA-08:00',
      ]);
      expect(new Set(eventos.map((e) => e.clave)).size).toBe(3);
    });

    it('usa la fecha de entrada si la salida no trae fecha', () => {
      const [salida] = construirBitacora(
        [registro({ hora_salida: '09:00:00', fecha_salida: null })],
        () => 'VISITANTE',
        () => '—',
      );
      expect(salida.movimiento).toBe('SALIDA');
      expect(salida.fecha).toBe('2026-12-10');
    });
  });

  describe('recaudo', () => {
    const pagos = [
      pago('2026-12-10', '09:00:00', '10000.00'),
      pago('2026-12-10', '18:00:00', '5000.00'),
      pago('2026-12-09', '08:00:00', '20000.00'),
      pago('2026-12-09', '20:00:00', '99999.00'),
      pago('2026-12-08', '10:00:00', '4000.00'),
    ];

    it('suma lo del día y respeta la hora límite', () => {
      expect(sumarRecaudo(pagos, '2026-12-10')).toBe(15000);
      expect(sumarRecaudo(pagos, '2026-12-10', '12:00:00')).toBe(10000);
    });

    it('promedia solo desde el primer día con pagos y hasta la misma hora', () => {
      // A las 12:00: 09/12 = 20000, 08/12 = 4000. El 07/12 ya no cuenta (antes del primer pago).
      expect(promedioRecaudo(pagos, '2026-12-10', 30, '12:00:00')).toBe(12000);
    });

    it('devuelve null si no hay historial anterior a hoy', () => {
      expect(promedioRecaudo([pago('2026-12-10', '09:00:00', '1000')], '2026-12-10', 30)).toBeNull();
    });

    it('arma la serie diaria del más antiguo a hoy', () => {
      expect(serieRecaudo(pagos, '2026-12-10', 3)).toEqual([4000, 119999, 15000]);
    });
  });

  describe('variacionPorcentual', () => {
    it('calcula y redondea', () => {
      expect(variacionPorcentual(112, 100)).toBe(12);
      expect(variacionPorcentual(50, 200)).toBe(-75);
    });

    it('no inventa comparativas sin referencia', () => {
      expect(variacionPorcentual(100, null)).toBeNull();
      expect(variacionPorcentual(100, 0)).toBeNull();
    });
  });

  it('conteoPorHora agrupa en 24 franjas e ignora horas inválidas', () => {
    const conteo = conteoPorHora(['08:15:00', '08:59:59', '23:00', 'xx:00', '']);
    expect(conteo).toHaveLength(24);
    expect(conteo[8]).toBe(2);
    expect(conteo[23]).toBe(1);
    expect(conteo.reduce((a, b) => a + b, 0)).toBe(3);
  });

  describe('trazoSparkline', () => {
    it('necesita al menos dos puntos', () => {
      expect(trazoSparkline([5], 200, 44)).toBeNull();
    });

    it('cubre todo el ancho y cierra el área', () => {
      const trazo = trazoSparkline([0, 10, 5], 200, 44)!;
      expect(trazo.linea.startsWith('M0,')).toBe(true);
      expect(trazo.linea).toContain('200,');
      expect(trazo.area.endsWith('Z')).toBe(true);
    });

    it('no divide por cero si todo es 0', () => {
      expect(trazoSparkline([0, 0, 0], 200, 44)!.linea).not.toContain('NaN');
    });
  });

  it('horaActual formatea HH:MM:SS con ceros', () => {
    expect(horaActual(new Date(2026, 11, 10, 7, 5, 9))).toBe('07:05:09');
  });

  it('tiempoRelativo da textos cortos', () => {
    const base = new Date(2026, 11, 10, 12, 0, 0);
    const despues = (s: number) => new Date(base.getTime() + s * 1000);
    expect(tiempoRelativo(base, despues(5))).toBe('hace un momento');
    expect(tiempoRelativo(base, despues(40))).toBe('hace 40 s');
    expect(tiempoRelativo(base, despues(600))).toBe('hace 10 min');
    expect(tiempoRelativo(base, despues(7200))).toBe('hace 2 h');
  });
});
