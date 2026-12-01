import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // El acceso se puede prerenderizar: no depende de la sesión.
  {
    path: 'auth',
    renderMode: RenderMode.Prerender,
  },
  {
    path: 'auth/forgot-password',
    renderMode: RenderMode.Prerender,
  },
  // Los portales dependen del JWT guardado en el navegador, así que se
  // renderizan en el cliente (el servidor no puede leer esa sesión).
  {
    path: '**',
    renderMode: RenderMode.Client,
  },
];
