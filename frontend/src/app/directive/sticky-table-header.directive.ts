import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy, inject, input } from '@angular/core';

/** Keeps the header visible during page scrolling, including horizontally scrollable tables. */
@Directive({ selector: '[stickyTableHeader]', standalone: true })
export class StickyTableHeaderDirective implements AfterViewInit, OnDestroy {
  readonly stickyTableHeaderPortal = input('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private table?: HTMLTableElement;
  private floating?: HTMLDivElement;
  private copy?: HTMLTableElement;
  private observer?: ResizeObserver;
  private frame = 0;
  private signature = '';

  ngAfterViewInit(): void {
    this.table = this.host.querySelector('table') ?? undefined;
    if (!this.table?.tHead) return;
    // A visual copy avoids making the horizontal scroll container the sticky ancestor.
    // The original header remains in the accessible table and determines its column widths.
    this.copy = this.table.cloneNode(false) as HTMLTableElement;
    this.copy.append(this.host.ownerDocument.createElement('colgroup'));
    this.copy.append(this.table.tHead.cloneNode(true));
    this.copy.removeAttribute('id');
    this.copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    this.floating = this.host.ownerDocument.createElement('div');
    this.floating.className = 'checklist-floating-header no-print';
    this.floating.setAttribute('aria-hidden', 'true');
    this.floating.inert = true;
    Object.assign(this.floating.style, {
      position: 'fixed',
      display: 'none',
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: '1000',
    });
    const containerStyle = getComputedStyle(this.host.closest('.check-section') ?? this.host);
    Object.assign(this.floating.style, {
      borderTopLeftRadius: containerStyle.borderTopLeftRadius,
      borderTopRightRadius: containerStyle.borderTopRightRadius,
    });
    this.floating.append(this.copy);
    const portal = this.stickyTableHeaderPortal();
    (portal ? (this.host.closest(portal) ?? this.host) : this.host).append(this.floating);
    this.zone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.schedule, true);
      window.addEventListener('resize', this.schedule);
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(this.table!);
      this.observer.observe(this.host);
      Array.from(this.table!.tBodies[0]?.rows[0]?.cells ?? []).forEach(cell => this.observer!.observe(cell));
      const header = this.host.ownerDocument.querySelector('.header-sticky');
      if (header) this.observer.observe(header);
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
    if (!this.table?.tHead || !this.copy || !this.floating) return;
    const signature = this.table.tHead.outerHTML;
    if (this.stickyTableHeaderPortal() && signature !== this.signature) {
      this.signature = signature;
      const head = this.table.tHead.cloneNode(true) as HTMLTableSectionElement;
      head.removeAttribute('id');
      head.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
      this.copy.tHead?.remove();
      this.copy.append(head);
    }
    const tableRect = this.table.getBoundingClientRect();
    const hostRect = this.host.getBoundingClientRect();
    const headRect = this.table.tHead.getBoundingClientRect();
    const lastBody = this.table.tBodies.item(this.table.tBodies.length - 1);
    const lastRow = lastBody?.rows.item(lastBody.rows.length - 1);
    const end = lastRow?.getBoundingClientRect().top ?? tableRect.bottom;
    const pageHeader = this.host.ownerDocument.querySelector('.header-sticky');
    const top = Math.max(0, pageHeader?.getBoundingClientRect().bottom ?? 0);
    const active = headRect.top < top && end > top && hostRect.width > 0;
    this.floating.style.display = active ? 'block' : 'none';
    if (!active) return;
    const left = Math.max(0, hostRect.left);
    const right = Math.min(window.innerWidth, hostRect.left + this.host.clientWidth);
    Object.assign(this.floating.style, {
      top: `${Math.min(top, end - headRect.height)}px`,
      left: `${left}px`,
      width: `${Math.max(0, right - left)}px`,
      height: `${headRect.height}px`,
      // Slide out before the last item, without painting over it or the page header.
      clipPath: `inset(${Math.max(0, top - (end - headRect.height))}px 0 0 0)`,
    });
    Object.assign(this.copy.style, {
      width: `${tableRect.width}px`,
      minWidth: `${tableRect.width}px`,
      maxWidth: `${tableRect.width}px`,
      tableLayout: 'fixed',
      transform: `translateX(${tableRect.left - left}px)`,
    });
    if (this.stickyTableHeaderPortal()) {
      const style = getComputedStyle(this.table);
      this.copy.style.font = style.font;
      for (const property of ['--schedule-group-width', '--schedule-resource-width']) {
        this.copy.style.setProperty(property, style.getPropertyValue(property));
      }
      const cells = this.table.tHead.querySelectorAll('th');
      this.copy.tHead!.querySelectorAll('th').forEach((cell, index) => {
        cell.style.padding = getComputedStyle(cells[index]).padding;
      });
    }
    // Header cells can span multiple columns. Measure the body columns individually
    // so the copy uses exactly the same grid instead of recalculating it without a body.
    const row = this.table.tBodies[0]?.rows[0] ?? this.table.tHead.rows[0];
    const widths = Array.from(row.cells).flatMap(
      cell => Array(cell.colSpan).fill(cell.getBoundingClientRect().width / cell.colSpan) as number[],
    );
    const columns = this.copy.querySelector('colgroup')!;
    while (columns.children.length < widths.length) columns.append(this.host.ownerDocument.createElement('col'));
    while (columns.children.length > widths.length) columns.lastElementChild!.remove();
    widths.forEach((width, index) => {
      (columns.children[index] as HTMLTableColElement).style.width = `${width}px`;
    });
    this.copy.tHead!.querySelectorAll('th').forEach(cell => {
      Object.assign(cell.style, { width: 'auto', minWidth: '0', maxWidth: 'none' });
    });
    Array.from(this.table.tHead.rows).forEach((row, index) => {
      this.copy!.tHead!.rows[index].style.height = `${row.getBoundingClientRect().height}px`;
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('scroll', this.schedule, true);
    window.removeEventListener('resize', this.schedule);
    this.observer?.disconnect();
    if (this.frame) cancelAnimationFrame(this.frame);
    this.floating?.remove();
  }
}
