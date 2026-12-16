import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, finalize, map, shareReplay, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  LoginRequest,
  LoginResponse,
  SessionUser,
  normalizarRol,
  portalParaRol,
  rolVisible,
} from '../models/user.model';

/** Clave única de la sesión en `localStorage` o `sessionStorage`. */
export const SESSION_STORAGE_KEY = 'safeflow.sesion';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly sesionActual = signal<SessionUser | null>(this.leerSesion());
  readonly session = this.sesionActual.asReadonly();
  readonly isAuthenticated = computed(() => this.sesionActual() !== null);

  /**
   * Valida las credenciales contra el backend y conserva la sesión.
   * Con `rememberMe` usa `localStorage`; de lo contrario, `sessionStorage`.
   */
  login(credentials: LoginRequest, rememberMe = false): Observable<SessionUser> {
    return this.http
      .post<LoginResponse>(`${environment.apiBaseUrl}/usuarios/login/`, credentials)
      .pipe(
        map((response) => {
          const session = this.toSession(response);
          this.sesionActual.set(session);
          this.removeStoredSession();
          this.storage(rememberMe ? 'local' : 'session')?.setItem(
            SESSION_STORAGE_KEY,
            JSON.stringify(session),
          );
          return session;
        }),
      );
  }

  /** Borra la sesión y, por defecto, vuelve a la pantalla de acceso. */
  logout(redirect = true): void {
    this.sesionActual.set(null);
    this.removeStoredSession();

    if (redirect) {
      void this.router.navigate(['/auth']);
    }
  }

  getAccessToken(): string | null {
    return this.sesionActual()?.accessToken ?? null;
  }

  /** Renovación en curso; se comparte para no pedir varios tokens a la vez. */
  private renovacionEnCurso$: Observable<string> | null = null;

  /**
   * Pide un nuevo `access` con el `refresh` guardado (`POST /api/token/refresh/`)
   * y actualiza la sesión. Si varias peticiones fallan con 401 al mismo tiempo,
   * todas esperan la misma renovación.
   */
  refreshAccessToken(): Observable<string> {
    const refreshToken = this.sesionActual()?.refreshToken;
    if (!refreshToken) {
      return throwError(() => new Error('No hay refresh token en la sesión.'));
    }

    if (!this.renovacionEnCurso$) {
      this.renovacionEnCurso$ = this.http
        .post<{ access: string; refresh?: string }>(`${environment.apiBaseUrl}/token/refresh/`, {
          refresh: refreshToken,
        })
        .pipe(
          map((respuesta) => {
            this.actualizarTokens(respuesta.access, respuesta.refresh ?? refreshToken);
            return respuesta.access;
          }),
          finalize(() => (this.renovacionEnCurso$ = null)),
          shareReplay(1),
        );
    }

    return this.renovacionEnCurso$;
  }

  /** Guarda los tokens nuevos en la sesión y en el almacenamiento donde ya estaba. */
  private actualizarTokens(accessToken: string, refreshToken: string): void {
    const actual = this.sesionActual();
    if (!actual) {
      return;
    }

    const actualizada: SessionUser = { ...actual, accessToken, refreshToken };
    this.sesionActual.set(actualizada);

    for (const kind of ['local', 'session'] as const) {
      const storage = this.storage(kind);
      if (storage?.getItem(SESSION_STORAGE_KEY)) {
        storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(actualizada));
      }
    }
  }

  getPortalUrl(role: string): string | null {
    return portalParaRol(role);
  }

  getCurrentPortalUrl(): string | null {
    const session = this.sesionActual();
    return session ? portalParaRol(session.rol) : null;
  }

  displayRole(role: string): string {
    return rolVisible(role);
  }

  private toSession(response: LoginResponse): SessionUser {
    return {
      numDocumento: response.num_documento,
      nombreCompleto: response.nombre_completo,
      rol: response.rol,
      rolNormalizado: response.rol_normalizado ?? normalizarRol(response.rol),
      esResidente: response.es_residente === true,
      residencia: response.residencia ?? null,
      accessToken: response.access,
      refreshToken: response.refresh,
    };
  }

  private leerSesion(): SessionUser | null {
    for (const kind of ['local', 'session'] as const) {
      const storage = this.storage(kind);
      const raw = storage?.getItem(SESSION_STORAGE_KEY);
      if (!raw) {
        continue;
      }

      try {
        const parsed = JSON.parse(raw) as Partial<SessionUser>;
        if (
          parsed.accessToken &&
          parsed.refreshToken &&
          parsed.numDocumento &&
          parsed.nombreCompleto &&
          parsed.rol
        ) {
          return {
            numDocumento: parsed.numDocumento,
            nombreCompleto: parsed.nombreCompleto,
            rol: parsed.rol,
            rolNormalizado: parsed.rolNormalizado ?? normalizarRol(parsed.rol),
            // Sesiones guardadas antes de existir estos campos: se asume que no vive en el conjunto.
            esResidente: parsed.esResidente === true,
            residencia: parsed.residencia ?? null,
            accessToken: parsed.accessToken,
            refreshToken: parsed.refreshToken,
          };
        }
      } catch {
        // Sesión corrupta: se elimina y se continúa con el siguiente almacenamiento.
      }

      storage?.removeItem(SESSION_STORAGE_KEY);
    }

    return null;
  }

  private removeStoredSession(): void {
    this.storage('local')?.removeItem(SESSION_STORAGE_KEY);
    this.storage('session')?.removeItem(SESSION_STORAGE_KEY);
  }

  /** Acceso seguro a los almacenamientos del navegador (no existen en SSR). */
  private storage(kind: 'local' | 'session'): Storage | null {
    if (typeof window === 'undefined') {
      return null;
    }

    try {
      return kind === 'local' ? window.localStorage : window.sessionStorage;
    } catch {
      return null;
    }
  }
}
