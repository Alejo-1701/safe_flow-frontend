export interface ResidenteResumen {
  num_documento: string;
  nombre_completo: string;
  id_apartamento: number;
}

export interface ApartamentoPropietario {
  id_apartamento: number;
  torre: string;
  numero_apto: string;
  doc_propietario: string | null;
  propietario_nombre: string | null;
  residentes: ResidenteResumen[];
}

export interface PersonaBusqueda {
  num_documento: string;
  nombre_completo: string;
  telefono: string | null;
  correo: string | null;
  rol: string | null;
  residente_en_apartamento: number | null;
}

export interface InquilinoPropietario {
  num_documento: string;
  nombre_completo: string;
  telefono: string | null;
  correo: string | null;
  id_apartamento: number;
  torre: string;
  numero_apto: string;
  unidad: string;
}
