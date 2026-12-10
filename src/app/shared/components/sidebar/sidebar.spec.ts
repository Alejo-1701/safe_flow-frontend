import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { SidebarComponent } from './sidebar';

describe('SidebarComponent', () => {
  let component: SidebarComponent;
  let fixture: ComponentFixture<SidebarComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SidebarComponent],
      // El template usa routerLink; sin esto NG0201: No provider found for `ActivatedRoute`.
      providers: [provideRouter([]), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(SidebarComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('agrupa el menú del admin en secciones consecutivas', () => {
    expect(component.navSections.map((s) => s.title)).toEqual(['General', 'Operación', 'Administración', 'Sistema']);
    expect(component.navSections[1].items.map((i) => i.route)).toEqual(['/residentes', '/mapa']);
  });

  it('muestra un menú plano cuando los ítems no tienen grupo (guardia)', () => {
    component.navItems = [
      { label: 'Dashboard', route: '/guardia', icon: 'dashboard' },
      { label: 'Recaudos', route: '/guardia/arqueo', icon: 'payments' },
    ];
    expect(component.navSections).toEqual([{ title: null, items: component.navItems }]);
  });

  it('renderiza los títulos de sección', () => {
    fixture.detectChanges();
    const titulos = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.nav-section-title')].map((e) =>
      e.textContent?.trim(),
    );
    expect(titulos).toEqual(['General', 'Operación', 'Administración', 'Sistema']);
  });

  it('calcula las iniciales del usuario visible', () => {
    component.currentUser = { name: 'Laura Gómez Díaz', role: 'Administrador' };
    expect(component.userInitials).toBe('LG');
    component.currentUser = { name: 'Usuario', role: '' };
    expect(component.userInitials).toBe('');
  });
});
