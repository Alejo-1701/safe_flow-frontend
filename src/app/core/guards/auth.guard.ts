import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { normalizarRol } from '../models/user.model';
import { AuthService } from '../services/auth.service';

/**
 * Evita que un usuario autenticado vuelva al login: lo envía a su portal.
 * Si su rol no tiene portal, limpia la sesión y permite ver el login.
 */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const session = auth.session();

  if (!session) {
    return true;
  }

  const portal = auth.getPortalUrl(session.rol);
  if (portal) {
    return router.createUrlTree([portal]);
  }

  auth.logout(false);
  return true;
};

/**
 * Exige sesión activa y, cuando la ruta declara `data.roles`, valida que el
 * rol del usuario esté autorizado. Si no lo está, lo devuelve a su portal.
 */
export const roleGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const session = auth.session();

  if (!session) {
    return router.createUrlTree(['/auth']);
  }

  const allowedRoles = (route.data['roles'] as string[] | undefined) ?? [];
  const role = normalizarRol(session.rol);
  const allowed = allowedRoles.map(normalizarRol).includes(role);

  if (allowedRoles.length === 0 || allowed) {
    return true;
  }

  return router.createUrlTree([auth.getPortalUrl(session.rol) ?? '/auth']);
};
