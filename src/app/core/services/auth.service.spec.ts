import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthService, SESSION_STORAGE_KEY } from './auth.service';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { SessionUser } from '../models/user.model';
import { environment } from '../../../environments/environment';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('envía el login al backend y conserva la sesión', () => {
    let user: SessionUser | undefined;

    service
      .login({ num_documento: '1000000002', contrasenia: 'SafeFlow2026*' }, true)
      .subscribe((session) => (user = session));

    const request = httpMock.expectOne(`${environment.apiBaseUrl}/usuarios/login/`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      num_documento: '1000000002',
      contrasenia: 'SafeFlow2026*',
    });

    request.flush({
      access: 'access-token',
      refresh: 'refresh-token',
      num_documento: '1000000002',
      nombre_completo: 'Carlos Andrés Pérez Rojas',
      rol: 'Guarda',
      rol_normalizado: 'Guardia',
    });

    expect(user?.rol).toBe('Guarda');
    expect(service.getAccessToken()).toBe('access-token');
    expect(service.isAuthenticated()).toBe(true);
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) ?? '{}')).toMatchObject({
      rol: 'Guarda',
      accessToken: 'access-token',
    });
  });

  it('usa sessionStorage cuando no se marca "mantener sesión"', () => {
    service.login({ num_documento: '1000000003', contrasenia: 'clave' }).subscribe();
    httpMock.expectOne(`${environment.apiBaseUrl}/usuarios/login/`).flush({
      access: 'a',
      refresh: 'r',
      num_documento: '1000000003',
      nombre_completo: 'Ana María Rodríguez Silva',
      rol: 'Residente',
    });

    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toContain('Residente');
  });

  it('guarda si el propietario también vive en el conjunto', () => {
    service.login({ num_documento: '3000000001', contrasenia: 'clave' }).subscribe();
    httpMock.expectOne(`${environment.apiBaseUrl}/usuarios/login/`).flush({
      access: 'a',
      refresh: 'r',
      num_documento: '3000000001',
      nombre_completo: 'Persona de Prueba',
      rol: 'Propietario',
      es_residente: true,
      residencia: { id_apartamento: 7, torre: 'A', numero_apto: '101' },
    });

    expect(service.session()?.esResidente).toBe(true);
    expect(service.session()?.residencia).toEqual({ id_apartamento: 7, torre: 'A', numero_apto: '101' });
    expect(JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) ?? '{}')).toMatchObject({
      esResidente: true,
      residencia: { torre: 'A', numero_apto: '101' },
    });
  });

  it('restaura sesiones guardadas antes de existir la residencia', () => {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        numDocumento: '3000000001',
        nombreCompleto: 'Persona de Prueba',
        rol: 'Propietario',
        rolNormalizado: 'Residente',
        accessToken: 'a',
        refreshToken: 'r',
      }),
    );

    const restaurado = TestBed.runInInjectionContext(() => new AuthService());

    expect(restaurado.session()).toMatchObject({ rol: 'Propietario', esResidente: false, residencia: null });
  });

  it('mapea los roles reales de la base a sus portales', () => {
    expect(service.getPortalUrl('Administrador')).toBe('/admin/dashboard');
    expect(service.getPortalUrl('Guarda')).toBe('/guardia');
    expect(service.getPortalUrl('Guardia')).toBe('/guardia');
    expect(service.getPortalUrl('Residente')).toBe('/residente');
    expect(service.getPortalUrl('Propietario')).toBe('/propietario');
    expect(service.getPortalUrl('Visitante')).toBeNull();
    expect(service.getPortalUrl('VERIFIC10')).toBeNull();
  });

  it('adjunta el token JWT a las peticiones al backend', () => {
    const http = TestBed.inject(HttpClient);

    service.login({ num_documento: '1000000001', contrasenia: 'clave' }, true).subscribe();
    httpMock.expectOne(`${environment.apiBaseUrl}/usuarios/login/`).flush({
      access: 'access-token',
      refresh: 'refresh-token',
      num_documento: '1000000001',
      nombre_completo: 'Laura Gómez Díaz',
      rol: 'Administrador',
    });

    http.get(`${environment.apiBaseUrl}/personas/personas/`).subscribe();
    const request = httpMock.expectOne(`${environment.apiBaseUrl}/personas/personas/`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer access-token');
    request.flush({});
  });

  it('cierra la sesión y elimina los tokens almacenados', () => {
    service.login({ num_documento: '1000000001', contrasenia: 'clave' }, true).subscribe();
    httpMock.expectOne(`${environment.apiBaseUrl}/usuarios/login/`).flush({
      access: 'a',
      refresh: 'r',
      num_documento: '1000000001',
      nombre_completo: 'Laura Gómez Díaz',
      rol: 'Administrador',
    });

    service.logout(false);

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getAccessToken()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
