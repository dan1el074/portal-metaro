import { Component, CUSTOM_ELEMENTS_SCHEMA, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ScheduleStickyHeaderDirective } from './schedule-sticky-header.directive';

@Component({
  imports: [ScheduleStickyHeaderDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-schedule>
      <div class="header-sticky"></div>
      <div style="container-type: inline-size; overflow: hidden">
        <div scheduleStickyHeader>
          <full-calendar>
            <div class="schedule-calendar-header"><span id="original-header">Dom Seg Ter Qua Qui Sex Sáb</span></div>
            <div class="schedule-calendar-body">
              <div class="schedule-calendar-week"></div>
              <div class="schedule-calendar-week"></div>
            </div>
          </full-calendar>
        </div>
      </div>
    </app-schedule>
  `,
})
class CalendarHost {}

describe('Schedule sticky calendar header', () => {
  it('keeps a week header until the final time slot instead of stopping at the all-day row', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(CalendarHost);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const host = root.querySelector<HTMLElement>('[scheduleStickyHeader]')!;
    const header = host.querySelector<HTMLElement>('.schedule-calendar-header')!;
    const slot = document.createElement('div');
    slot.className = 'schedule-calendar-slot';
    host.querySelector('full-calendar')!.append(slot);
    let end = 400;
    spyOn(root.querySelector('.header-sticky')!, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 0, 800, 65));
    spyOn(host, 'getBoundingClientRect').and.returnValue(new DOMRect(0, -100, 500, 600));
    Object.defineProperty(host, 'clientWidth', { value: 500 });
    spyOn(header, 'getBoundingClientRect').and.returnValue(new DOMRect(0, -50, 500, 40));
    host
      .querySelectorAll('.schedule-calendar-week')
      .forEach(row => spyOn(row, 'getBoundingClientRect').and.returnValue(new DOMRect(0, -10, 500, 30)));
    spyOn(slot, 'getBoundingClientRect').and.callFake(() => new DOMRect(0, end, 500, 30));
    const update = async () => {
      window.dispatchEvent(new Event('scroll'));
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    };
    await update();
    const floating = root.querySelector<HTMLElement>('.schedule-floating-calendar-header')!;
    expect(floating.style.display).toBe('block');
    end = -10;
    await update();
    expect(floating.style.display).toBe('none');
    fixture.destroy();
  });
  it('tracks scrolling, updates labels and stops above the final week without being clipped by containers', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(CalendarHost);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const host = root.querySelector<HTMLElement>('[scheduleStickyHeader]')!;
    const source = host.querySelector<HTMLElement>('.schedule-calendar-header')!;
    const last = host.querySelectorAll<HTMLElement>('.schedule-calendar-week')[1];
    let end = 400;
    let left = -100;
    spyOn(root.querySelector('.header-sticky')!, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 0, 800, 65));
    spyOn(host, 'getBoundingClientRect').and.returnValue(new DOMRect(20, -50, 300, 550));
    Object.defineProperty(host, 'clientWidth', { value: 300 });
    spyOn(source, 'getBoundingClientRect').and.callFake(() => new DOMRect(left, -50, 720, 40));
    spyOn(last, 'getBoundingClientRect').and.callFake(() => new DOMRect(left, end, 720, 100));
    const update = async () => {
      window.dispatchEvent(new Event('scroll'));
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    };
    await update();
    const floating = root.querySelector<HTMLElement>('.schedule-floating-calendar-header')!;
    expect(floating.parentElement?.tagName).toBe('APP-SCHEDULE');
    expect(floating.style.display).toBe('block');
    expect(floating.style.top).toBe('65px');
    expect(floating.style.width).toBe('300px');
    const border = getComputedStyle(floating, '::after');
    expect(border.borderTopWidth).toBe('1px');
    expect(border.borderLeftWidth).toBe('1px');
    expect(border.borderRightWidth).toBe('1px');
    expect(getComputedStyle(floating).borderBottomWidth).toBe('1px');
    expect(getComputedStyle(floating).borderBottomColor).toBe(border.borderLeftColor);
    expect(floating.getBoundingClientRect().height).toBe(40);
    expect(getComputedStyle(floating).borderTopLeftRadius).toBe('8px');
    expect(floating.firstElementChild instanceof HTMLElement && floating.firstElementChild.style.transform).toBe(
      'translateX(-120px)',
    );
    expect(floating.querySelector('[id]')).toBeNull();
    expect(floating.inert).toBeTrue();
    source.firstElementChild!.textContent = 'Novos dias';
    left = -200;
    end = 85;
    await update();
    expect(floating.textContent).toBe('Novos dias');
    expect(floating.style.top).toBe('45px');
    expect(floating.style.clipPath).toBe('inset(20px 0px 0px)');
    expect(parseFloat(floating.style.top) + parseFloat(floating.style.height)).toBe(end);
    end = 65;
    await update();
    expect(floating.style.display).toBe('none');
    fixture.destroy();
    expect(floating.isConnected).toBeFalse();
  });
});
