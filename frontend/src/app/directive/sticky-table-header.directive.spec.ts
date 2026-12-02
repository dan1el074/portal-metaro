import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StickyTableHeaderDirective } from './sticky-table-header.directive';
import { ChecklistCompactColumnsDirective } from './checklist-compact-columns.directive';

@Component({
  imports: [StickyTableHeaderDirective],
  template: '<div class="header-sticky"></div><div stickyTableHeader><table><thead><tr><th>Item</th><th>OK</th></tr></thead><tbody><tr><td>Question</td><td>Yes</td></tr></tbody></table></div>',
})
class TableHost {}

@Component({
  imports: [StickyTableHeaderDirective],
  template: `<div stickyTableHeader style="width: 720px">
    <table style="width: 100%; table-layout: auto; border-collapse: collapse">
      <colgroup><col style="width:48px"><col><col style="width:58px"><col style="width:300px"></colgroup>
      <thead><tr><th colspan="2">1. Inspeção</th><th>OK</th><th>Descrição</th></tr></thead>
      <tbody><tr><td>1.1</td><td>Pergunta com conteúdo</td><td>✓</td><td>Resposta</td></tr></tbody>
    </table>
  </div>`,
})
class SpanningTableHost {}

@Component({
  imports: [StickyTableHeaderDirective, ChecklistCompactColumnsDirective],
  styleUrl: '../../components/forms/checklist/checklist-record-form/checklist-record-form.component.scss',
  template: `<div stickyTableHeader style="width: 1000px">
    <table class="table checklist-striped-table" checklistCompactColumns>
      <colgroup><col class="number-column"><col class="question-column"><col class="option-column"><col class="last-column"></colgroup>
      <thead><tr><th colspan="2">1. Teste</th><th class="option">N/A</th><th class="nok-col">Descrição de não conformidade</th></tr></thead>
      <tbody><tr><td class="number">123.456</td><td class="question-cell">teste</td><td class="option"><span class="answer-checkbox"></span></td><td class="nok-col">-</td></tr></tbody>
    </table>
  </div>`,
})
class FlexibleTableHost {}

describe('Checklist sticky table header', () => {
  it('caps the description width with short questions and shrinks the columns on smaller screens', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(FlexibleTableHost);
    fixture.detectChanges();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const host = fixture.nativeElement.querySelector('[stickyTableHeader]') as HTMLElement;
    const table = host.querySelector('table')!;
    const cells = table.tBodies[0].rows[0].cells;
    expect(cells[3].getBoundingClientRect().width).toBeLessThanOrEqual(300.5);
    expect(cells[1].getBoundingClientRect().width).toBeGreaterThan(cells[3].getBoundingClientRect().width);
    const numberWidth = cells[0].getBoundingClientRect().width;
    const optionWidth = cells[2].getBoundingClientRect().width;
    expect(getComputedStyle(cells[0]).whiteSpace).toBe('nowrap');
    expect(getComputedStyle(table.tHead!.rows[0].cells[1]).whiteSpace).toBe('nowrap');
    host.style.width = '420px';
    expect(cells[3].getBoundingClientRect().width).toBeLessThan(300);
    expect(cells[0].getBoundingClientRect().width).toBeCloseTo(numberWidth, 0);
    expect(cells[2].getBoundingClientRect().width).toBeCloseTo(optionWidth, 0);
    fixture.destroy();
  });

  it('preserves the body column boundaries when the section title spans two columns', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SpanningTableHost);
    fixture.detectChanges();
    const host = fixture.nativeElement.querySelector('[stickyTableHeader]') as HTMLElement;
    const table = host.querySelector('table')!;
    const head = table.tHead!;
    spyOn(head, 'getBoundingClientRect').and.returnValue(new DOMRect(0, -40, 720, 40));
    spyOn(table.tBodies[0].rows[0], 'getBoundingClientRect').and.returnValue(new DOMRect(0, 100, 720, 40));
    host.dispatchEvent(new Event('scroll'));
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const copy = host.querySelector('.checklist-floating-header table') as HTMLTableElement;
    const actual = Array.from(head.rows[0].cells);
    const floating = Array.from(copy.tHead!.rows[0].cells);
    floating.forEach((cell, index) => {
      const expected = actual[index].getBoundingClientRect();
      const result = cell.getBoundingClientRect();
      expect(result.left).toBeCloseTo(expected.left, 0);
      expect(result.width).toBeCloseTo(expected.width, 0);
    });
    expect(copy.querySelectorAll('col').length).toBe(4);
    fixture.destroy();
  });

  it('tracks horizontal scrolling and stops at the last row of its own table', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(TableHost);
    fixture.detectChanges();
    const host = fixture.nativeElement.querySelector('[stickyTableHeader]') as HTMLElement;
    const table = host.querySelector('table')!;
    const header = fixture.nativeElement.querySelector('.header-sticky') as HTMLElement;
    let bottom = 500;
    let lastRowHeight = 40;
    let left = -100;
    const rect = (x: number, y: number, width: number, height: number) => new DOMRect(x, y, width, height);
    spyOn(header, 'getBoundingClientRect').and.returnValue(rect(0, 0, 800, 65));
    spyOn(host, 'getBoundingClientRect').and.returnValue(rect(20, -50, 300, 550));
    Object.defineProperty(host, 'clientWidth', { value: 300 });
    spyOn(table, 'getBoundingClientRect').and.callFake(() => rect(left, -50, 720, bottom + 50));
    spyOn(table.tHead!, 'getBoundingClientRect').and.returnValue(rect(left, -50, 720, 40));
    spyOn(table.tBodies[0].rows[0], 'getBoundingClientRect')
      .and.callFake(() => rect(left, bottom - lastRowHeight, 720, lastRowHeight));
    const update = async () => {
      host.dispatchEvent(new Event('scroll'));
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    };
    await update();
    const floating = host.querySelector('.checklist-floating-header') as HTMLElement;
    expect(floating.style.display).toBe('block');
    expect(floating.style.top).toBe('65px');
    expect(floating.style.width).toBe('300px');
    expect(floating.querySelector('table')!.style.transform).toBe('translateX(-120px)');
    expect(floating.getAttribute('aria-hidden')).toBe('true');
    expect(floating.inert).toBeTrue();
    left = -200;
    bottom = 125;
    await update();
    expect(floating.querySelector('table')!.style.transform).toBe('translateX(-220px)');
    expect(floating.style.top).toBe('45px');
    expect(parseFloat(floating.style.top) + parseFloat(floating.style.height)).toBe(bottom - lastRowHeight);
    // A taller last item must remain fully visible too.
    lastRowHeight = 120;
    bottom = 220;
    await update();
    expect(floating.style.top).toBe('60px');
    expect(parseFloat(floating.style.top) + parseFloat(floating.style.height)).toBe(bottom - lastRowHeight);
    bottom = 185;
    await update();
    expect(floating.style.display).toBe('none');
    expect(table.tHead!.textContent).toBe('ItemOK');
    fixture.destroy();
    expect(host.querySelector('.checklist-floating-header')).toBeNull();
  });
});
