import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ButtonComponent } from '../../../../shared/components/button/button';
import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ButtonComponent],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  credentials = {
    identifier: '',
    password: '',
    rememberMe: false
  };

  showPassword: boolean = false;
  readonly errorMessage = signal('');
  readonly isSubmitting = signal(false);

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  onSubmit(): void {
    if (this.isSubmitting()) {
      return;
    }

    this.errorMessage.set('');
    const documento = this.credentials.identifier.trim();

    if (!documento) {
      this.errorMessage.set('Ingresa tu documento de identidad.');
      return;
    }

    if (!/^\d{10}$/.test(documento)) {
      this.errorMessage.set('Ingresa tu documento de identidad (10 dígitos).');
      return;
    }

    if (!this.credentials.password) {
      this.errorMessage.set('Ingresa tu contraseña.');
      return;
    }

    if (this.credentials.password.length > 128) {
      this.errorMessage.set('La contraseña supera la longitud permitida.');
      return;
    }

    this.isSubmitting.set(true);

    this.authService
      .login(
        {
          num_documento: documento,
          contrasenia: this.credentials.password,
        },
        this.credentials.rememberMe,
      )
      .subscribe({
        next: (user) => {
          this.isSubmitting.set(false);
          const portal = this.authService.getPortalUrl(user.rol);

          if (!portal) {
            this.authService.logout(false);
            this.errorMessage.set(
              `El rol ${this.authService.displayRole(user.rol)} no tiene un portal habilitado.`,
            );
            return;
          }

          void this.router.navigateByUrl(portal);
        },
        error: (error: HttpErrorResponse) => {
          this.isSubmitting.set(false);
          this.errorMessage.set(this.describeError(error));
        },
      });
  }

  private describeError(error: HttpErrorResponse): string {
    if (error.status === 401) {
      return 'Documento o contraseña incorrectos.';
    }

    if (error.status === 403) {
      const detail = (error.error as { detail?: unknown } | null)?.detail;
      return typeof detail === 'string'
        ? detail
        : 'Tu perfil está inactivo. Contacta al administrador.';
    }

    if (error.status === 0) {
      return 'No se pudo conectar con el servidor. Verifica que el backend esté en ejecución.';
    }

    return 'No se pudo iniciar sesión. Intenta de nuevo.';
  }
}
