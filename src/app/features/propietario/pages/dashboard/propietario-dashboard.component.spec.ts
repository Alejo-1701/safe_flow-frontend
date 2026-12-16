import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { PropietarioDashboardComponent } from './propietario-dashboard.component';
import { SESSION_STORAGE_KEY } from '../../../../core/services/auth.service';
import { ApartamentoPropietario } from '../../../../core/models/propietario.model';
import { SessionUser } from '../../../../core/models/user.model';

const DOC = '3000000001';

function sesion(extra: Partial<SessionUser> = {}): SessionUser {
  return {
    numDocumento: DOC,
    nombreCompleto: 'Persona de Prueba',
    rol: 'Propietario',
    rolNormalizado: 'Residente',
    esResidente: false,
    residencia: null,
    accessToken: 'a',
    refreshToken: 'r',
    ...extra,
  };
}

const APTOS: ApartamentoPropietario[] = [
  {
    id_apartamento: 7,
    torre: 'A',
    numero_apto: '101',
    doc_propietario: DOC,
    propietario_nombre: 'Persona de Prueba',
    residentes: [{ num_documento: DOC, nombre_completo: 'Persona de Prueba', id_apartamento: 7 }],
  },
  {
    id_apartamento: 8,
    torre: 'A',
    numero_apto: '402',
    doc_propietario: DOC,
    propietario_nombre: 'Persona de Prueba',
    residentes: [{ num_documento: '3000000002', nombre_completo: 'Inquilino de Prueba', id_apartamento: 8 }],
  },
];

describe('PropietarioDashboardComponent', () => {
  let fixture: ComponentFixture<PropietarioDashboardComponent>;
  let httpMock: HttpTestingController;

  function crear(usuario: SessionUser | null): void {
    localStorage.clear();
    sessionStorage.clear();
    if (usuario) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(usuario));
    }

    TestBed.configureTestingModule({
      imports: [PropietarioDashboardComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PropietarioDashboardComponent);
    fixture.detectChanges();
  }

  function responderApartamentos(): void {
    httpMock.expectOne((r) => r.url.endsWith('/infraestructura/apartamentos/')).flush(APTOS);
    fixture.detectChanges();
  }

  const texto = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('should create', () => {
    crear(null);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('muestra "Mi residencia" cuando el propietario también vive en el conjunto', () => {
    crear(sesion({ esResidente: true, residencia: { id_apartamento: 7, torre: 'A', numero_apto: '101' } }));
    responderApartamentos();

    expect(texto()).toContain('Mi residencia');
    expect(texto()).toContain('Torre A · Apto 101');
    expect(fixture.componentInstance.residenciaEsPropia).toBe(true);
  });

  it('no muestra "Mi residencia" si no vive en el conjunto', () => {
    crear(sesion());
    responderApartamentos();

    expect(texto()).not.toContain('Mi residencia');
  });

  it('marca al propietario como "(usted)" en la lista de residentes', () => {
    crear(sesion({ esResidente: true, residencia: { id_apartamento: 7, torre: 'A', numero_apto: '101' } }));
    responderApartamentos();

    const resumen = fixture.componentInstance.residentesResumen;
    expect(resumen.find((r) => r.nombre === 'Persona de Prueba')?.esUsted).toBe(true);
    expect(resumen.find((r) => r.nombre === 'Inquilino de Prueba')?.esUsted).toBe(false);
    expect(fixture.componentInstance.residenteLabel(APTOS[0])).toBe('Residente: Persona de Prueba (usted)');
  });
});
