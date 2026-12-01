import { Component, EventEmitter, Input, Output, OnChanges, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { VerificationCodeComponent } from '../verification-code/verification-code';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, VerificationCodeComponent],
  templateUrl: './navbar.html',
  styleUrls: ['./navbar.scss']
})
export class NavbarComponent implements OnChanges {
  private readonly authService = inject(AuthService);

  @Input() userName: string = 'Usuario';
  @Input() userRole: string = 'Residente';
  @Input() showProfileButton: boolean = true;
  @Input() showSearch: boolean = false;
  @Input() avatarUrl?: string;

  /**
   * Muestra el código de verificación de visitantes en la barra.
   *
   * Se activa SOLO desde el portal del residente. Portería no lo enciende, así
   * que el código no aparece en esa vista.
   */
  @Input() showVerificationCode: boolean = false;

  // Lógica para el menú hamburguesa
  isMenuOpen: boolean = false;

  /** Controla la visibilidad del modal de confirmación de cierre de sesión. */
  showLogoutConfirm = false;

  @Output() logoutClick = new EventEmitter<void>();
  @Output() profileClick = new EventEmitter<void>();

  ngOnChanges(changes: SimpleChanges) {
    if (changes['userName']) {
      console.log('NavbarComponent: userName input changed to:', changes['userName'].currentValue);
    }
  }

  toggleMenu(): void {
    this.isMenuOpen = !this.isMenuOpen;
  }

  /** Abre la confirmación antes de cerrar sesión. */
  onLogout(): void {
    this.isMenuOpen = false; // Cierra el menú al accionar
    this.showLogoutConfirm = true;
  }

  /** Cancela el cierre de sesión. */
  cancelLogout(): void {
    this.showLogoutConfirm = false;
  }

  /** Confirma el cierre de sesión y redirige al acceso. */
  confirmLogout(): void {
    this.showLogoutConfirm = false;

    if (this.logoutClick.observed) {
      this.logoutClick.emit();
    } else {
      this.authService.logout();
    }
  }

  onProfile(): void {
    this.isMenuOpen = false; // Cierra el menú al accionar
    this.profileClick.emit();
  }
}
