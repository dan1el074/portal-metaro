import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy, inject } from '@angular/core';

/** Mirrors the calendar header during page scrolling, stopping above its final row. */
@Directive({ selector: '[scheduleStickyHeader]', standalone: true })
export class ScheduleStickyHeaderDirective implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private floating?: HTMLDivElement;
  private copy?: HTMLElement;
  private source?: HTMLElement;
  private resize?: ResizeObserver;
  private mutation?: MutationObserver;
  private signature = '';
  private frame = 0;

  ngAfterViewInit(): void {
    this.floating = this.host.ownerDocument.createElement('div');
    this.floating.className = 'schedule-floating-calendar-header no-print';
    this.floating.setAttribute('aria-hidden', 'true');
    this.floating.inert = true;
    Object.assign(this.floating.style, {
      position: 'fixed',
      display: 'none',
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: '1000',
      background: 'var(--cui-body-bg)',
    });
    // Escape the calendar's overflow and container-query containing blocks.
    (this.host.closest('app-schedule') ?? this.host.ownerDocument.body).append(this.floating);
    this.zone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.schedule, true);
      window.addEventListener('resize', this.schedule);
      this.resize = new ResizeObserver(this.schedule);
      this.resize.observe(this.host);
      const calendar = this.host.querySelector('full-calendar');
      if (calendar) {
        this.resize.observe(calendar);
        this.mutation = new MutationObserver(this.schedule);
        this.mutation.observe(calendar, { childList: true, subtree: true, characterData: true });
      }
      const header = this.host.ownerDocument.querySelector('.header-sticky');
      if (header) this.resize.observe(header);
      this.schedule();
    });
  }

  private readonly schedule = (): void => {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.update();
      });
  };

  private update(): void {
    if (!this.floating) return;
    const source = this.host.querySelector<HTMLElement>('full-calendar .schedule-calendar-header');
    if (!source) {
      this.floating.style.display = 'none';
      return;
    }
    const rect = source.getBoundingClientRect();
    const viewport = this.host.getBoundingClientRect();
    const slots = this.host.querySelectorAll<HTMLElement>('full-calendar .schedule-calendar-slot');
    const rows = slots.length
      ? slots
      : this.host.querySelectorAll<HTMLElement>('full-calendar .schedule-calendar-week');
    const last = rows.item(rows.length - 1);
    const body = this.host.querySelector<HTMLElement>('full-calendar .schedule-calendar-body');
    const end = last?.getBoundingClientRect().top ?? body?.getBoundingClientRect().bottom ?? viewport.bottom;
    const pageHeader = this.host.ownerDocument.querySelector('.header-sticky');
    const top = Math.max(0, pageHeader?.getBoundingClientRect().bottom ?? 0);
    const active = rect.top < top && end > top && viewport.width > 0;
    this.floating.style.display = active ? 'block' : 'none';
    if (!active) return;

    const signature = source.outerHTML;
    if (source !== this.source || signature !== this.signature) {
      this.source = source;
      this.signature = signature;
      this.copy = source.cloneNode(true) as HTMLElement;
      this.copy.removeAttribute('id');
      this.copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
      this.floating.replaceChildren(this.copy);
    }
    const left = Math.max(0, viewport.left);
    const right = Math.min(window.innerWidth, viewport.left + this.host.clientWidth);
    Object.assign(this.floating.style, {
      top: `${Math.min(top, end - rect.height)}px`,
      left: `${left}px`,
      width: `${Math.max(0, right - left)}px`,
      height: `${rect.height}px`,
      font: getComputedStyle(source).font,
      clipPath: `inset(${Math.max(0, top - (end - rect.height))}px 0 0 0)`,
    });
    Object.assign(this.copy!.style, {
      position: 'relative',
      top: '0',
      width: `${rect.width}px`,
      minWidth: `${rect.width}px`,
      transform: `translateX(${rect.left - left}px)`,
    });
    const original = source.querySelectorAll<HTMLElement>('*');
    const copied = this.copy!.querySelectorAll<HTMLElement>('*');
    original.forEach((element, index) => {
      copied[index].scrollLeft = element.scrollLeft;
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('scroll', this.schedule, true);
    window.removeEventListener('resize', this.schedule);
    this.resize?.disconnect();
    this.mutation?.disconnect();
    if (this.frame) cancelAnimationFrame(this.frame);
    this.floating?.remove();
  }
}
