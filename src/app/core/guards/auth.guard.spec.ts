import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';

import { guestGuard, roleGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { SessionUser, portalParaRol } from '../models/user.model';

interface UrlTreeStub {
  commands: unknown[];
}

describe('auth guards', () => {
  const session = signal<SessionUser | null>(null);
  const routerStub = {
    createUrlTree: vi.fn((commands: unknown[]): UrlTreeStub => ({ commands })),
  };
  const authStub = {
    session,
    getPortalUrl: vi.fn((rol: string) => portalParaRol(rol)),
    logout: vi.fn(),
  };

  const routeWithRoles = (roles: string[]): ActivatedRouteSnapshot =>
    ({ data: { roles } }) as unknown as ActivatedRouteSnapshot;

  const state = {} as RouterStateSnapshot;

  const currentUser = (rol: string): SessionUser => ({
    numDocumento: '1000000001',
    nombreCompleto: 'Usuario de prueba',
    rol,
    rolNormalizado: rol,
    esResidente: false,
    residencia: null,
    accessToken: 'a',
    refreshToken: 'r',
  });

  beforeEach(() => {
    vi.clearAllMocks();
    session.set(null);

    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: routerStub },
        { provide: AuthService, useValue: authStub },
      ],
    });
  });

  it('roleGuard envía al login cuando no hay sesión', () => {
    const result = TestBed.runInInjectionContext(() =>
      roleGuard(routeWithRoles(['Administrador']), state),
    );

    expect(result).toEqual({ commands: ['/auth'] });
  });

  it('roleGuard permite el rol esperado', () => {
    session.set(currentUser('Administrador'));

    const result = TestBed.runInInjectionContext(() =>
      roleGuard(routeWithRoles(['Administrador']), state),
    );

    expect(result).toBe(true);
  });

  it('roleGuard acepta el alias Guarda para el portal de guardia', () => {
    session.set(currentUser('Guarda'));

    const result = TestBed.runInInjectionContext(() =>
      roleGuard(routeWithRoles(['Guarda', 'Guardia']), state),
    );

    expect(result).toBe(true);
  });

  it('roleGuard devuelve al portal propio cuando el rol no está autorizado', () => {
    session.set(currentUser('Residente'));

    const result = TestBed.runInInjectionContext(() =>
      roleGuard(routeWithRoles(['Administrador']), state),
    );

    expect(result).toEqual({ commands: ['/residente'] });
  });

  it('guestGuard redirige al portal si ya hay sesión', () => {
    session.set(currentUser('Propietario'));

    const result = TestBed.runInInjectionContext(() => guestGuard(routeWithRoles([]), state));

    expect(result).toEqual({ commands: ['/propietario'] });
  });

  it('guestGuard permite el login sin sesión', () => {
    const result = TestBed.runInInjectionContext(() => guestGuard(routeWithRoles([]), state));

    expect(result).toBe(true);
  });
});
