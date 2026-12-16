import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  OnInit,
  Output,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ApartamentoApi, EmpresaVigilanciaApi } from '../../../../core/models/admin-api.model';
import { ConfiguracionConjuntoApi, TorreApi } from '../../../../core/models/conjunto.model';
import {
  RegistroUsuarioEntrada,
  RegistroUsuarioRespuesta,
  RolRegistro,
  TipoDocumento,
} from '../../../../core/models/registro.model';
import {
  documentoValido,
  emailValido,
  etiquetaApartamento,
  mensajeDeError,
  telefonoValido,
} from '../../../../core/services/admin-api-service';
import { RegistroUsuarioService } from '../../../../core/services/registro-usuario.service';
import { numeroAptoValido } from '../../configuracion/conjunto/nomenclatura';

export interface FilaApartamento {
  torre: string;
  numero: string;
  reside: boolean;
}

export const ROLES: { valor: RolRegistro; etiqueta: string; ayuda: string }[] = [
  { valor: 'RESIDENTE', etiqueta: 'Residente', ayuda: 'Vive en un apartamento' },
  { valor: 'PROPIETARIO', etiqueta: 'Propietario', ayuda: 'Dueño de uno o más apartamentos' },
  { valor: 'GUARDA', etiqueta: 'Vigilante', ayuda: 'Personal de la empresa de seguridad' },
  { valor: 'ADMINISTRADOR', etiqueta: 'Administrador', ayuda: 'Gestiona el conjunto' },
];

/** Mínimo que pide el backend (Django): 8 caracteres y no solo números. */
export function errorContrasenia(valor: string): string | null {
  if (valor.length < 8) return 'Mínimo 8 caracteres.';
  if (/^\d+$/.test(valor)) return 'No puede tener solo números.';
  return null;
}

/**
 * Registro de usuarios con su rol. Un propietario puede indicar en cuál de
 * sus apartamentos vive; así queda también como residente.
 */
@Component({
  selector: 'app-registro-usuario',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './registro-usuario.html',
  styleUrls: ['./registro-usuario.scss'],
})
export class RegistroUsuarioComponent implements OnInit {
  @Output() cerrar = new EventEmitter<void>();
  @Output() registrado = new EventEmitter<RegistroUsuarioRespuesta>();

  private readonly servicio = inject(RegistroUsuarioService);
  private readonly primerCampo = viewChild<ElementRef<HTMLInputElement>>('primerCampo');

  readonly roles = ROLES;
  readonly cargando = signal(true);
  readonly errorCarga = signal<string | null>(null);
  readonly enviando = signal(false);
  readonly errorEnvio = signal<string | null>(null);
  readonly resultado = signal<RegistroUsuarioRespuesta | null>(null);
  /** Se muestran los errores de campo solo después del primer intento de enviar. */
  readonly intentoEnviar = signal(false);

  empresas: EmpresaVigilanciaApi[] = [];
  apartamentos: ApartamentoApi[] = [];
  torres: TorreApi[] = [];
  config: ConfiguracionConjuntoApi | null = null;

  rol: RolRegistro = 'RESIDENTE';
  tipoDocumento: TipoDocumento = 'CC';
  documento = '';
  primerNombre = '';
  segundoNombre = '';
  primerApellido = '';
  segundoApellido = '';
  telefono = '';
  email = '';
  contrasenia = '';
  verContrasenia = false;
  nitEmpresa = '';
  torreResidencia = '';
  idApartamento: number | null = null;
  filas: FilaApartamento[] = [{ torre: '', numero: '', reside: false }];

  ngOnInit(): void {
    this.cargar();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.enviando()) this.cerrar.emit();
  }

  cargar(): void {
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.servicio.cargarCatalogos().subscribe({
      next: ({ empresas, apartamentos, torres, config }) => {
        this.empresas = empresas;
        this.apartamentos = apartamentos;
        this.torres = torres;
        this.config = config;
        this.cargando.set(false);
        // El campo existe cuando el formulario se dibuja tras la carga.
        setTimeout(() => this.primerCampo()?.nativeElement.focus());
      },
      error: (err: unknown) => {
        this.errorCarga.set(mensajeDeError(err, 'No se pudieron cargar los datos del formulario'));
        this.cargando.set(false);
      },
    });
  }

  // ------------------------------------------------------------ catálogos

  /** Torres para los selectores: las configuradas o, si no hay, las de los apartamentos existentes. */
  get nombresTorre(): string[] {
    if (this.torres.length) return this.torres.map((t) => t.nombre);
    return [...new Set(this.apartamentos.map((a) => a.torre))].sort();
  }

  aptosDeTorre(torre: string): ApartamentoApi[] {
    return this.apartamentos.filter((a) => a.torre === torre);
  }

  etiqueta(apto: ApartamentoApi): string {
    return etiquetaApartamento(apto);
  }

  onTorreResidenciaChange(): void {
    this.idApartamento = null;
  }

  // ------------------------------------------------------------ apartamentos del propietario

  agregarFila(): void {
    this.filas = [...this.filas, { torre: '', numero: '', reside: false }];
  }

  quitarFila(indice: number): void {
    this.filas = this.filas.filter((_, i) => i !== indice);
  }

  marcarResidencia(indice: number): void {
    // Solo puede vivir en uno: marcar uno desmarca los demás.
    const yaMarcada = this.filas[indice].reside;
    this.filas = this.filas.map((f, i) => ({ ...f, reside: i === indice ? !yaMarcada : false }));
  }

  /** Estado de una fila: error de formato, apartamento nuevo o transferencia. */
  estadoFila(fila: FilaApartamento): { tipo: 'vacio' | 'error' | 'nuevo' | 'existe'; texto: string } {
    const torre = fila.torre.trim().toUpperCase();
    const numero = fila.numero.trim();
    if (!torre || !numero) return { tipo: 'vacio', texto: '' };

    if (this.config) {
      const registrada = this.torres.find((t) => t.nombre === torre);
      if (!registrada) return { tipo: 'error', texto: `La Torre ${torre} no está registrada.` };
      const valido = numeroAptoValido(
        numero,
        this.config.formato_apto,
        this.config.digitos_unidad,
        registrada.num_pisos,
        registrada.aptos_por_piso,
      );
      if (!valido) return { tipo: 'error', texto: 'Número fuera del formato o de la torre.' };
    }

    const existente = this.apartamentos.find((a) => a.torre.toUpperCase() === torre && a.numero_apto === numero);
    if (!existente) return { tipo: 'nuevo', texto: 'Se creará el apartamento.' };
    const dueno = existente.propietario_nombre ?? existente.doc_propietario;
    return { tipo: 'existe', texto: `Ya existe. Dueño actual: ${dueno}. Pasará a esta persona.` };
  }

  private filaRepetida(indice: number): boolean {
    const clave = (f: FilaApartamento) => `${f.torre.trim().toUpperCase()}|${f.numero.trim()}`;
    return this.filas.some((f, i) => i < indice && clave(f) === clave(this.filas[indice]));
  }

  // ------------------------------------------------------------ validación

  get errores(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!documentoValido(this.documento)) e['documento'] = 'Entre 5 y 10 dígitos, sin puntos.';
    if (!this.primerNombre.trim()) e['primerNombre'] = 'Obligatorio.';
    if (!this.primerApellido.trim()) e['primerApellido'] = 'Obligatorio.';
    if (!this.segundoApellido.trim()) e['segundoApellido'] = 'Obligatorio.';
    if (this.telefono.trim() && !telefonoValido(this.telefono)) e['telefono'] = 'Solo dígitos (7 a 14).';
    if (this.email.trim() && !emailValido(this.email)) e['email'] = 'Correo inválido.';
    const clave = errorContrasenia(this.contrasenia);
    if (clave) e['contrasenia'] = clave;

    if (this.rol === 'GUARDA' && !this.nitEmpresa) e['empresa'] = 'Seleccione la empresa.';
    if (this.rol === 'RESIDENTE' && this.idApartamento === null) e['apartamento'] = 'Seleccione el apartamento.';
    if (this.rol === 'PROPIETARIO') {
      if (this.filas.length === 0) e['filas'] = 'Agregue al menos un apartamento.';
      this.filas.forEach((fila, i) => {
        const estado = this.estadoFila(fila);
        if (estado.tipo === 'vacio') e[`fila${i}`] = 'Complete torre y número.';
        else if (estado.tipo === 'error') e[`fila${i}`] = estado.texto;
        else if (this.filaRepetida(i)) e[`fila${i}`] = 'Apartamento repetido.';
      });
    }
    return e;
  }

  error(campo: string): string | null {
    return this.intentoEnviar() ? (this.errores[campo] ?? null) : null;
  }

  // ------------------------------------------------------------ envío

  registrar(): void {
    this.intentoEnviar.set(true);
    if (Object.keys(this.errores).length || this.enviando()) return;

    this.enviando.set(true);
    this.errorEnvio.set(null);
    this.servicio.registrar(this.cuerpo()).subscribe({
      next: (respuesta) => {
        this.resultado.set(respuesta);
        this.enviando.set(false);
        this.registrado.emit(respuesta);
      },
      error: (err: unknown) => {
        this.errorEnvio.set(mensajeDeError(err, 'No se pudo registrar el usuario'));
        this.enviando.set(false);
      },
    });
  }

  cuerpo(): RegistroUsuarioEntrada {
    const base: RegistroUsuarioEntrada = {
      rol: this.rol,
      num_documento: this.documento.trim(),
      tipo_documento: this.tipoDocumento,
      primer_nombre: this.primerNombre.trim(),
      segundo_nombre: this.segundoNombre.trim(),
      primer_apellido: this.primerApellido.trim(),
      segundo_apellido: this.segundoApellido.trim(),
      telefono: this.telefono.trim(),
      email: this.email.trim(),
      contrasenia: this.contrasenia,
    };
    if (this.rol === 'GUARDA') base.nit_empresa = this.nitEmpresa;
    if (this.rol === 'RESIDENTE') base.id_apartamento = this.idApartamento ?? undefined;
    if (this.rol === 'PROPIETARIO') {
      base.apartamentos = this.filas.map((f) => ({
        torre: f.torre.trim().toUpperCase(),
        numero_apto: f.numero.trim(),
        reside: f.reside,
      }));
    }
    return base;
  }

  registrarOtro(): void {
    this.resultado.set(null);
    this.intentoEnviar.set(false);
    this.documento = this.primerNombre = this.segundoNombre = '';
    this.primerApellido = this.segundoApellido = this.telefono = this.email = this.contrasenia = '';
    this.idApartamento = null;
    this.filas = [{ torre: '', numero: '', reside: false }];
    // Recarga apartamentos: el registro pudo crear o transferir algunos.
    this.cargar();
  }

  /**
   * Dónde vive la persona registrada. "También" solo aplica al propietario
   * que además reside; para un residente es su único vínculo con el conjunto.
   */
  textoResidencia(r: RegistroUsuarioRespuesta): string | null {
    const casa = r.reside_en;
    if (!casa) return null;
    const unidad = `la Torre ${casa.torre} · Apto ${casa.numero_apto}`;
    return r.apartamentos.length
      ? `También quedó como residente de ${unidad}.`
      : `Quedó como residente de ${unidad}.`;
  }

  textoRol(valor: string): string {
    return ROLES.find((r) => r.valor === valor.toUpperCase())?.etiqueta ?? valor;
  }
}
