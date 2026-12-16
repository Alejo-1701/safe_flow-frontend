import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Router, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { Login } from './login';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionUser } from '../../../../core/models/user.model';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let router: Router;

  const session: SessionUser = {
    numDocumento: '1000000002',
    nombreCompleto: 'Carlos Andrés Pérez Rojas',
    rol: 'Guarda',
    rolNormalizado: 'Guardia',
    esResidente: false,
    residencia: null,
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
  };

  const authStub = {
    login: vi.fn(),
    logout: vi.fn(),
    getPortalUrl: vi.fn(),
    displayRole: vi.fn((rol: string) => (rol === 'Guarda' ? 'Guardia' : rol)),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    await TestBed.configureTestingModule({
      imports: [Login, FormsModule],
      // The template uses routerLink; without this NG0201: No provider found for `ActivatedRoute`.
      providers: [provideRouter([]), { provide: AuthService, useValue: authStub }],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should have initial empty credentials and rememberMe set to false', () => {
    expect(component.credentials.identifier).toBe('');
    expect(component.credentials.password).toBe('');
    expect(component.credentials.rememberMe).toBe(false);
  });

  it('should toggle password visibility state', () => {
    expect(component.showPassword).toBe(false);
    component.togglePasswordVisibility();
    expect(component.showPassword).toBe(true);
    component.togglePasswordVisibility();
    expect(component.showPassword).toBe(false);
  });

  it('rechaza documentos que no tengan 10 dígitos sin llamar al backend', () => {
    component.credentials.identifier = '123';
    component.credentials.password = 'clave';

    component.onSubmit();

    expect(authStub.login).not.toHaveBeenCalled();
    expect(component.errorMessage()).toContain('10 dígitos');
  });

  it('inicia sesión y redirige al portal del rol', () => {
    authStub.login.mockReturnValue(of(session));
    authStub.getPortalUrl.mockReturnValue('/guardia');
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    component.credentials.identifier = '1000000002';
    component.credentials.password = 'SafeFlow2026*';
    component.onSubmit();

    expect(authStub.login).toHaveBeenCalledWith(
      { num_documento: '1000000002', contrasenia: 'SafeFlow2026*' },
      false,
    );
    expect(navigate).toHaveBeenCalledWith('/guardia');
    expect(component.isSubmitting()).toBe(false);
  });

  it('muestra un error si el rol no tiene portal y limpia la sesión', () => {
    authStub.login.mockReturnValue(of({ ...session, rol: 'Visitante' }));
    authStub.getPortalUrl.mockReturnValue(null);

    component.credentials.identifier = '1000000006';
    component.credentials.password = 'SafeFlow2026*';
    component.onSubmit();

    expect(authStub.logout).toHaveBeenCalledWith(false);
    expect(component.errorMessage()).toContain('Visitante');
  });

  it('traduce el 401 del backend a un mensaje claro', () => {
    authStub.login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            error: { detail: 'Credenciales inválidas.' },
          }),
      ),
    );

    component.credentials.identifier = '1000000001';
    component.credentials.password = 'incorrecta';
    component.onSubmit();

    expect(component.errorMessage()).toBe('Documento o contraseña incorrectos.');
  });

  it('should render form elements without user type selector or verification code', () => {
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('#identifier')).toBeTruthy();
    expect(compiled.querySelector('#password')).toBeTruthy();
    expect(compiled.querySelector('app-button[type="submit"]')).toBeTruthy();
    expect(compiled.querySelector('#userType')).toBeNull();
    expect(compiled.querySelector('app-verification-code')).toBeNull();
  });
});
