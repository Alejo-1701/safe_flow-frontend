import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';

export interface NavItem {
  label: string;
  route: string;
  icon: string;
  /**
   * Sección a la que pertenece ("General", "Operación"...). Es opcional: si
   * ningún ítem la define, el menú se muestra plano como antes.
   */
  group?: string;
}

export interface UserProfile {
  name: string;
  role: string;
}

export interface NavSection {
  title: string | null;
  items: NavItem[];
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './sidebar.html',
  styleUrls: ['./sidebar.scss']
})
export class SidebarComponent {
  @Input() basePath: string = '/admin';
  @Input() variant?: string; // Soporta variant="guardia" de forma opcional

  /** Si no se envía, se muestra el usuario de la sesión activa. */
  @Input() currentUser?: UserProfile;

  @Input() customNavItems?: NavItem[];
  @Input() navItems?: NavItem[];

  // Opcionales específicos para tu pantalla (por defecto desactivados para otros módulos)
  @Input() showUpdateData: boolean = false;
  @Output() updateDataClick = new EventEmitter<void>();
  @Output() logoutClick = new EventEmitter<void>();

  // Output legacy por si otros módulos usan onLogout
  @Output() onLogout = new EventEmitter<void>();

  /** Menú del administrador, agrupado por la forma en que se opera un conjunto. */
  defaultNavItems: NavItem[] = [
    { label: 'Dashboard', route: '/dashboard', icon: 'dashboard', group: 'General' },
    { label: 'Residentes y unidades', route: '/residentes', icon: 'groups', group: 'Operación' },
    { label: 'Mapa de parqueaderos', route: '/mapa', icon: 'map', group: 'Operación' },
    { label: 'Recaudos y pagos', route: '/recaudos', icon: 'payments', group: 'Administración' },
    { label: 'Solicitudes', route: '/solicitudes', icon: 'assignment', group: 'Administración' },
    { label: 'Reportes operativos', route: '/reportes', icon: 'bar_chart', group: 'Administración' },
    { label: 'Configuración', route: '/configuracion', icon: 'settings', group: 'Sistema' }
  ];

  /** Ítems agrupados en secciones consecutivas; sin grupos, una sola sección sin título. */
  get navSections(): NavSection[] {
    const sections: NavSection[] = [];
    for (const item of this.displayNavItems) {
      const title = item.group ?? null;
      const last = sections[sections.length - 1];
      if (last && last.title === title) {
        last.items.push(item);
      } else {
        sections.push({ title, items: [item] });
      }
    }
    return sections;
  }

  /** "Laura Gómez Díaz" → "LG"; sin nombre, cadena vacía (se muestra el icono). */
  get userInitials(): string {
    const parts = this.usuarioVisible.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0 || this.usuarioVisible.name === 'Usuario') return '';
    return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }

  get displayNavItems(): NavItem[] {
    if (this.customNavItems && this.customNavItems.length > 0) {
      return this.customNavItems;
    }
    if (this.navItems && this.navItems.length > 0) {
      return this.navItems;
    }
    return this.defaultNavItems;
  }

  isMobileMenuOpen: boolean = false;

  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => event.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  getFullRoute(route: string): string {
    if (route.startsWith('http') || route.startsWith(this.basePath)) {
      return route;
    }
    const cleanBase = this.basePath.endsWith('/') ? this.basePath.slice(0, -1) : this.basePath;
    const cleanRoute = route.startsWith('/') ? route : `/${route}`;
    return `${cleanBase}${cleanRoute}`;
  }

  get activeRoute(): string | null {
    const url = this.currentUrl().split('?')[0].split('#')[0];
    let activeRoute: string | null = null;

    for (const item of this.displayNavItems) {
      const route = this.getFullRoute(item.route);
      const matches = url === route || url.startsWith(`${route}/`);

      if (matches && (activeRoute === null || route.length > activeRoute.length)) {
        activeRoute = route;
      }
    }

    return activeRoute;
  }

  get usuarioVisible(): UserProfile {
    if (this.currentUser) {
      return this.currentUser;
    }
    const sesion = this.authService.session();
    return sesion
      ? { name: sesion.nombreCompleto, role: this.authService.displayRole(sesion.rol) }
      : { name: 'Usuario', role: '' };
  }

  isActive(item: NavItem): boolean {
    return this.getFullRoute(item.route) === this.activeRoute;
  }

  toggleMobileMenu(): void {
    this.isMobileMenuOpen = !this.isMobileMenuOpen;
  }

  closeMobileMenu(): void {
    this.isMobileMenuOpen = false;
  }

  triggerUpdateData(): void {
    if (this.updateDataClick.observed) {
      this.updateDataClick.emit();
    }
  }

  logout(): void {
    if (this.logoutClick.observed) {
      this.logoutClick.emit();
    } else if (this.onLogout.observed) {
      this.onLogout.emit();
    } else {
      this.authService.logout();
    }
  }
}
