import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RawMaterialsOverviewComponent } from './raw-materials-overview.component';

describe('RawMaterialsOverviewComponent', () => {
  let fixture: ComponentFixture<RawMaterialsOverviewComponent>;
  let element: HTMLElement;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RawMaterialsOverviewComponent] }).compileComponents();
    fixture = TestBed.createComponent(RawMaterialsOverviewComponent);
    fixture.componentRef.setInput('currentView', 'admin');
    fixture.componentRef.setInput('summary', { low: 1, ok: 2, high: 3 });
    fixture.componentRef.setInput('categories', []);
    fixture.componentRef.setInput('users', []);
    fixture.detectChanges();
    await fixture.whenStable();
    element = fixture.nativeElement;
  });
  afterEach(() => fixture.destroy());
  function finish(body: HTMLElement) {
    body.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'height' }));
    fixture.detectChanges();
  }
  it('animates opening and closing independently without losing category input', async () => {
    const cards = element.querySelectorAll<HTMLElement>('.tool-card');
    const first = cards[0].querySelector<HTMLButtonElement>('.tool-card-header')!;
    const second = cards[1].querySelector<HTMLButtonElement>('.tool-card-header')!;
    const body = element.querySelector<HTMLElement>('#raw-material-categories')!;
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(second.getAttribute('aria-expanded')).toBe('false');
    expect(body.inert).toBeTrue();
    expect(first.textContent).toContain('Organize os produtos');
    expect(second.textContent).toContain('Defina quais categorias');
    first.click();
    fixture.detectChanges();
    expect(body.classList.contains('collapsing')).toBeTrue();
    expect(getComputedStyle(body).transitionProperty).toContain('height');
    expect(parseFloat(getComputedStyle(body).transitionDuration)).toBeGreaterThan(0);
    expect(second.getAttribute('aria-expanded')).toBe('false');
    finish(body);
    expect(body.classList.contains('show')).toBeTrue();
    const input = body.querySelector('input')!;
    input.value = 'Chapas';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    first.click();
    fixture.detectChanges();
    expect(body.classList.contains('collapsing')).toBeTrue();
    expect(body.inert).toBeTrue();
    finish(body);
    expect(body.classList.contains('show')).toBeFalse();
    first.click();
    fixture.detectChanges();
    finish(body);
    expect(input.value).toBe('Chapas');
    second.click();
    fixture.detectChanges();
    finish(element.querySelector('#raw-material-access')!);
    expect(first.getAttribute('aria-expanded')).toBe('true');
    expect(second.getAttribute('aria-expanded')).toBe('true');
  });
  it('uses the normal card background in light and dark themes', () => {
    const root = document.documentElement;
    const original = root.getAttribute('data-coreui-theme');
    try {
      const card = element.querySelector('.tool-card')!;
      const summary = element.querySelector('.summary-card')!;
      root.setAttribute('data-coreui-theme', 'light');
      const light = getComputedStyle(card).backgroundColor;
      expect(light).toBe(getComputedStyle(summary).backgroundColor);
      expect(light).not.toBe('rgba(0, 0, 0, 0)');
      root.setAttribute('data-coreui-theme', 'dark');
      expect(getComputedStyle(card).backgroundColor).toBe(getComputedStyle(summary).backgroundColor);
      expect(getComputedStyle(card).backgroundColor).not.toBe(light);
    } finally {
      if (original === null) root.removeAttribute('data-coreui-theme');
      else root.setAttribute('data-coreui-theme', original);
    }
  });
});
