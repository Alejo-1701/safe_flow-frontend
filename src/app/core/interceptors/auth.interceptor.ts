import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';

/** Rutas públicas: no llevan token ni disparan la renovación. */
const RUTAS_SIN_TOKEN = ['/usuarios/login/', '/token/refresh/'];

/**
 * Adjunta el token JWT a las peticiones dirigidas al backend.
 *
 * Si el backend responde 401 (el `access` dura 60 minutos), renueva el token
 * con el `refresh` y repite la petición una sola vez. Si la renovación también
 * falla, cierra la sesión y envía al usuario al login.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);

  const esDelBackend = request.url.startsWith(environment.apiBaseUrl);
  const esRutaPublica = RUTAS_SIN_TOKEN.some((ruta) => request.url.includes(ruta));
  if (!esDelBackend || esRutaPublica) {
    return next(request);
  }

  const conToken = (peticion: HttpRequest<unknown>, token: string | null) =>
    token ? peticion.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : peticion;

  const token = auth.getAccessToken();
  if (!token) {
    return next(request);
  }

  return next(conToken(request, token)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }

      return auth.refreshAccessToken().pipe(
        catchError(() => {
          auth.logout();
          return throwError(() => error);
        }),
        switchMap((nuevoToken) => next(conToken(request, nuevoToken))),
      );
    }),
  );
};
