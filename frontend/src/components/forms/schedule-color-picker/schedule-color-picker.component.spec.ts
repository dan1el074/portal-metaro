import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ScheduleColorPickerComponent } from './schedule-color-picker.component';

describe('Schedule color picker', () => {
  it('uses a single rounded swatch and applies a color from the CoreUI popover', fakeAsync(() => {
    const fixture = TestBed.createComponent(ScheduleColorPickerComponent);
    const component: any = fixture.componentInstance;
    const changed = jasmine.createSpy();
    component.colorChange.subscribe(changed);
    fixture.detectChanges();
    const swatch: HTMLButtonElement = fixture.nativeElement.querySelector('.color-swatch');
    expect(fixture.nativeElement.querySelector('input[type="color"]')).toBeNull();
    expect(getComputedStyle(swatch).borderRadius).toBe('10px');
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();
    expect(getComputedStyle(swatch).width).toBe('24px');
    expect(getComputedStyle(swatch).height).toBe('24px');
    expect(getComputedStyle(swatch).borderRadius).toBe('5px');
    swatch.click();
    fixture.detectChanges();
    tick(200);
    fixture.detectChanges();
    const panel = document.querySelector<HTMLElement>('.popover .color-panel')!;
    expect(panel).toBeTruthy();
    panel.querySelector<HTMLButtonElement>('[aria-label="#059669"]')!.click();
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    [...panel.querySelectorAll<HTMLButtonElement>('footer button')]
      .find(button => button.textContent?.trim() === 'Aplicar')!
      .click();
    fixture.detectChanges();
    tick(200);
    expect(changed).toHaveBeenCalledOnceWith('#059669');
    expect(component.color()).toBe('#7953bd');
    fixture.destroy();
    expect(document.querySelector('.color-panel')).toBeNull();
  }));

  it('supports hue adjustments, invalid hex values and cancellation without saving', fakeAsync(() => {
    const fixture = TestBed.createComponent(ScheduleColorPickerComponent);
    const component: any = fixture.componentInstance;
    const changed = jasmine.createSpy();
    component.colorChange.subscribe(changed);
    fixture.detectChanges();
    component.select('#ff0000');
    expect(component.hue()).toBe(0);
    expect(component.saturation()).toBe(100);
    expect(component.lightness()).toBe(50);
    component.adjust('hue', { target: { value: '120' } });
    expect(component.hex()).toBe('#00ff00');
    component.select('invalid');
    component.apply();
    expect(changed).not.toHaveBeenCalled();
    component.toggle();
    fixture.detectChanges();
    tick(200);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    tick(200);
    expect(component.open()).toBeFalse();
    expect(changed).not.toHaveBeenCalled();
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    expect(component.open()).toBeFalse();
    fixture.destroy();
  }));
});
