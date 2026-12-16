/** Contratos de /api/infraestructura/configuracion/ y /api/infraestructura/torres/. */

export type NomenclaturaTorre = 'NUMERO' | 'LETRA';
export type FormatoApto = 'PISO_UNIDAD' | 'CONSECUTIVO';

/** Campos editables de la configuración (cuerpo del PUT). */
export interface ConfiguracionConjuntoEntrada {
  nombre_conjunto: string;
  nomenclatura_torre: NomenclaturaTorre;
  formato_apto: FormatoApto;
  digitos_unidad: number;
  cupos_carro: number;
  cupos_moto: number;
}

export interface ResumenCupo {
  cupo: number;
  existentes: number;
  creadas: number;
  sobrantes: number;
}

export interface ConfiguracionConjuntoApi extends ConfiguracionConjuntoEntrada {
  actualizado_en: string;
  total_torres: number;
  celdas: { carro: number; moto: number };
  /** Solo en la respuesta del PUT: lo que hizo la sincronización de cupos. */
  parqueaderos?: { carro: ResumenCupo; moto: ResumenCupo };
}

export interface TorreApi {
  id_torre: number;
  nombre: string;
  num_pisos: number;
  aptos_por_piso: number;
  capacidad: number;
}

export interface GenerarTorresEntrada {
  cantidad: number;
  num_pisos: number;
  aptos_por_piso: number;
}

export interface GenerarTorresRespuesta {
  creadas: string[];
  torres: TorreApi[];
}
