import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy, inject } from '@angular/core';

/** Sizes compact columns and reserves enough space for the remaining text columns. */
@Directive({ selector: 'table[checklistCompactColumns]', standalone: true })
export class ChecklistCompactColumnsDirective implements AfterViewInit, OnDestroy {
  private readonly table = inject<ElementRef<HTMLTableElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private observer?: ResizeObserver;
  private frame = 0;

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(this.table);
      window.addEventListener('resize', this.schedule);
      this.schedule();
    });
  }

  private readonly schedule = (): void => {
    if (!this.frame) this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.measure();
    });
  };

  private measure(): void {
    const columns = Array.from(this.table.querySelectorAll('col'));
    let minimumWidth = 0;
    columns.forEach((column, index) => {
      if (!column.matches('.number-column, .option-column, .mark-column')) {
        // The description can take up to 300px in the fixed table layout.
        // Reserve that space so the other text column still has at least 125px.
        minimumWidth += column.matches('.last-column, .item-description-column') ? 300 : 125;
        return;
      }
      let width = 0;
      Array.from(this.table.rows).forEach(row => {
        let start = 0;
        Array.from(row.cells).forEach(cell => {
          if (start === index && cell.colSpan === 1) {
            const style = getComputedStyle(cell);
            const range = this.table.ownerDocument.createRange();
            range.selectNodeContents(cell);
            const contentWidth = range.getBoundingClientRect().width;
            const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
            const border = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
            width = Math.max(width, contentWidth + padding + border);
          }
          start += cell.colSpan;
        });
      });
      // Do not change a hidden mobile number column or the printed document's layout.
      if (width > 0) column.style.setProperty('--checklist-compact-width', `${Math.ceil(width)}px`);
      minimumWidth += Math.ceil(width);
    });
    this.table.style.setProperty('--checklist-min-width', `${minimumWidth + 2}px`);
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.schedule);
    this.observer?.disconnect();
    if (this.frame) cancelAnimationFrame(this.frame);
  }
}
