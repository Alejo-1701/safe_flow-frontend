import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Modal } from './modal';

describe('Modal', () => {
  let component: Modal;
  let fixture: ComponentFixture<Modal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Modal],
    }).compileComponents();

    fixture = TestBed.createComponent(Modal);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('muestra el mensaje recibido por input (antes se ignoraba)', async () => {
    fixture.componentRef.setInput('title', 'Listo');
    fixture.componentRef.setInput('message', 'Se guardó correctamente.');
    await fixture.whenStable();

    const texto = (fixture.nativeElement as HTMLElement).textContent;
    expect(texto).toContain('Listo');
    expect(texto).toContain('Se guardó correctamente.');
  });

  it('usa un icono local según el tipo (sin depender de Font Awesome)', async () => {
    fixture.componentRef.setInput('type', 'error');
    await fixture.whenStable();

    const icono = (fixture.nativeElement as HTMLElement).querySelector('.icon-container');
    expect(icono?.classList).toContain('error');
    expect(icono?.textContent?.trim()).toBe('error');
    expect((fixture.nativeElement as HTMLElement).querySelector('.fa-solid')).toBeNull();
  });

  it('se cierra con Escape', () => {
    let cerrado = false;
    component.close.subscribe(() => (cerrado = true));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(cerrado).toBe(true);
  });
});
