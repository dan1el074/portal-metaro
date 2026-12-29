import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DatePickerComponent } from '@coreui/angular-pro';
import { ChecklistFieldComponent } from './checklist-field.component';

describe('Checklist date fields', () => {
  let fixture: ComponentFixture<ChecklistFieldComponent>;
  let component: any;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ChecklistFieldComponent] }).compileComponents();
    fixture = TestBed.createComponent(ChecklistFieldComponent);
    component = fixture.componentInstance;
  });
  afterEach(() => fixture.destroy());
  function field(type: 'date' | 'datetime-local', value = '') {
    fixture.componentRef.setInput('field', { id: 'd', label: 'Data', type, options: [], defaultValue: '' });
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
  }
  it('uses the shared calendar format and keeps local date strings', async () => {
    field('date', '2026-12-23');
    await fixture.whenStable();
    fixture.detectChanges();
    const picker = fixture.debugElement.query(By.directive(DatePickerComponent));
    expect(picker.componentInstance.firstDayOfWeek()).toBe(0);
    expect(picker.componentInstance.weekdayFormat()).toBe(3);
    expect(component.calendarDate().getHours()).toBe(0);
    picker.triggerEventHandler('ngModelChange', new Date(2026, 11, 25));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.value()).toBe('2026-12-25');
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(picker.componentInstance.disabled()).toBeTrue();
  });
  it('only emits a date-time value after both parts have been selected', () => {
    field('datetime-local');
    component.setCalendarDate(new Date(2026, 11, 25));
    expect(component.value()).toBe('');
    expect(component.calendarDate().getDate()).toBe(25);
    component.setCalendarTime('14:30');
    expect(component.value()).toBe('2026-12-25T14:30');
    component.setCalendarDate(new Date(2026, 11, 26));
    expect(component.value()).toBe('2026-12-26T14:30');
    component.setCalendarTime('');
    expect(component.value()).toBe('');
  });
  it('updates the visible date and time when a saved response changes', () => {
    field('datetime-local', '2026-12-23T08:15');
    fixture.componentRef.setInput('value', '2026-12-27T17:45');
    fixture.detectChanges();
    expect(component.calendarDate().getDate()).toBe(27);
    expect(component.timePart()).toBe('17:45');
  });
  it('does not rewrite calendar values during unrelated checks', fakeAsync(() => {
    field('date', '2026-12-23');
    tick(100);
    fixture.detectChanges();
    const picker = fixture.debugElement.query(By.directive(DatePickerComponent)).componentInstance;
    const write = spyOn(picker, 'writeValue').and.callThrough();
    for (let cycle = 0; cycle < 20; cycle++) {
      fixture.componentRef.setInput('disabled', cycle % 2 === 0);
      fixture.detectChanges();
      tick(1);
    }
    expect(write).not.toHaveBeenCalled();
  }));
});
