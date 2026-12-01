import { Routes } from '@angular/router';

import { guestGuard, roleGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'auth',
    loadChildren: () => import('./features/auth/auth.routes').then(m => m.AUTH_ROUTES),
    canActivate: [guestGuard],
  },
  {
    path: 'admin',
    loadChildren: () => import('./features/admin/admin.routes').then(m => m.ADMIN_ROUTES),
    canActivate: [roleGuard],
    data: { roles: ['Administrador'] },
  },
  {
    path: 'residente',
    loadChildren: () => import('./features/residente/residente.routes').then(m => m.RESIDENTE_ROUTES),
    canActivate: [roleGuard],
    data: { roles: ['Residente'] },
  },
  {
    path: 'guardia',
    loadChildren: () => import('./features/guardia/guardia.routes').then(m => m.GUARDIA_ROUTES),
    canActivate: [roleGuard],
    data: { roles: ['Guarda', 'Guardia'] },
  },
  {
    path: 'propietario',
    loadChildren: () => import('./features/propietario/propietario.routes').then(m => m.PROPIETARIO_ROUTES),
    canActivate: [roleGuard],
    data: { roles: ['Propietario'] },
  },
  {
    path: 'propietario-nuevo', // Adding as requested path example
    canActivate: [roleGuard],
    data: { roles: ['Propietario'] },
    children: [
      { path: '', redirectTo: 'gestionar-inquilinos', pathMatch: 'full' },
      {
        path: 'gestionar-inquilinos',
        loadComponent: () =>
          import('./features/propietario/gestionar-inquilinos/gestionar-inquilinos.component').then(
            (m) => m.GestionarInquilinosComponent
          ),
      },
    ],
  },
  { path: '', redirectTo: 'auth', pathMatch: 'full' },
  { path: '**', redirectTo: 'auth' }
];
