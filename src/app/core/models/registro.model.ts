/** Contrato de POST /api/usuarios/registro/. */

export type RolRegistro = 'GUARDA' | 'PROPIETARIO' | 'RESIDENTE' | 'ADMINISTRADOR';
export type TipoDocumento = 'CC' | 'TI' | 'CE' | 'PP';

export interface ApartamentoRegistro {
  torre: string;
  numero_apto: string;
  /** El propietario vive en este apartamento (queda también como residente). */
  reside: boolean;
}

export interface RegistroUsuarioEntrada {
  rol: RolRegistro;
  num_documento: string;
  tipo_documento: TipoDocumento;
  primer_nombre: string;
  segundo_nombre?: string;
  primer_apellido: string;
  segundo_apellido: string;
  telefono?: string;
  email?: string;
  contrasenia: string;
  /** Solo vigilantes. */
  nit_empresa?: string;
  /** Solo residentes. */
  id_apartamento?: number;
  /** Solo propietarios. */
  apartamentos?: ApartamentoRegistro[];
}

export interface ApartamentoRegistrado {
  id_apartamento: number;
  torre: string;
  numero_apto: string;
  accion: 'creado' | 'transferido';
  propietario_anterior: string | null;
}

export interface RegistroUsuarioRespuesta {
  num_documento: string;
  nombre_completo: string;
  rol: string;
  apartamentos: ApartamentoRegistrado[];
  reside_en: { id_apartamento: number; torre: string; numero_apto: string } | null;
}
