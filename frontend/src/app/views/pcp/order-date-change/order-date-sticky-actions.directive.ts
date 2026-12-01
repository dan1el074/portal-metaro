import { AfterViewInit, Directive, ElementRef, Input, NgZone, OnChanges, OnDestroy } from '@angular/core';

/** Keep the action available while the order list extends below the viewport. */
@Directive({ selector: '[orderDateStickyActions]' })
export class OrderDateStickyActionsDirective implements AfterViewInit, OnChanges, OnDestroy {
  @Input() orderDateStickyActions = false;
  private observer?: ResizeObserver;
  private frame: number | null = null;

  constructor(private element: ElementRef<HTMLElement>, private zone: NgZone) {}

  ngOnChanges(): void { this.scheduleUpdate(); }

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      document.addEventListener('scroll', this.scheduleUpdate, true);
      window.addEventListener('resize', this.scheduleUpdate);
      this.observer = new ResizeObserver(this.scheduleUpdate);
      this.observer.observe(this.element.nativeElement);
      this.scheduleUpdate();
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('scroll', this.scheduleUpdate, true);
    window.removeEventListener('resize', this.scheduleUpdate);
    this.observer?.disconnect();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
  }

  private scheduleUpdate = (): void => {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      const section = this.element.nativeElement;
      const actions = section.querySelector<HTMLElement>('.result-actions');
      const firstRow = section.querySelector<HTMLElement>('tbody tr');
      const end = section.querySelector<HTMLElement>('.actions-end');
      if (!actions || !firstRow || !end) return;
      actions.classList.toggle('actions-disabled', !this.orderDateStickyActions);
      if (!this.orderDateStickyActions) {
        actions.classList.remove('actions-floating', 'actions-before-list');
        return;
      }
      const bottomOffset = parseFloat(getComputedStyle(actions).bottom) || 0;
      const viewportBottom = window.innerHeight - bottomOffset;
      const floating = end.getBoundingClientRect().top > viewportBottom;
      const beforeFirstRow = firstRow.getBoundingClientRect().bottom > viewportBottom - actions.offsetHeight;
      actions.classList.toggle('actions-floating', floating);
      actions.classList.toggle('actions-before-list', floating && beforeFirstRow);
    });
  };
}
