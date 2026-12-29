import { TestBed } from '@angular/core/testing';
import { Type } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { DatePickerComponent, CalendarComponent } from '@coreui/angular-pro';
import { NgxSpinnerService } from 'ngx-spinner';
import { UserFormComponent } from '../../components/forms/user/user-form/user-form.component';
import { UserEditFormComponent } from '../../components/forms/user/user-edit-form/user-edit-form.component';
import { UserConfigFormComponent } from '../../components/forms/user/user-config-form/user-config-form.component';
import { NewEventModalComponent } from '../../components/modal/event/new-event-modal/new-event-modal.component';
import { ToastrService } from '../services/toast.service';

describe('Project date input calendars', () => {
  const user = {
    id: 1,
    pictureId: null,
    position: 'PCP',
    positionId: 1,
    name: 'Usuário de teste',
    email: 'test@example.com',
    birthDate: '2000-01-02',
    username: 'test.user',
    supportToken: null,
    roles: [],
    activated: true,
  };
  const components: Type<unknown>[] = [
    UserFormComponent,
    UserEditFormComponent,
    UserConfigFormComponent,
    NewEventModalComponent,
  ];
  for (const type of components) {
    it('uses Sunday-first calendars without punctuation in ' + type.name, async () => {
      await TestBed.configureTestingModule({
        imports: [type],
        providers: [
          provideRouter([]),
          { provide: ToastrService, useValue: {} },
          { provide: NgxSpinnerService, useValue: { hide: () => Promise.resolve(), show: () => Promise.resolve() } },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(type);
      if (type === UserFormComponent || type === UserEditFormComponent) {
        fixture.componentRef.setInput('roles', []);
        fixture.componentRef.setInput('positions', []);
      }
      if (type === UserEditFormComponent || type === UserConfigFormComponent)
        fixture.componentRef.setInput('userData', user);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const calendar = fixture.debugElement.query(
        By.directive(type === NewEventModalComponent ? CalendarComponent : DatePickerComponent),
      ).componentInstance;
      expect(calendar.firstDayOfWeek()).toBe(0);
      expect(calendar.weekdayFormat()).toBe(3);
      expect(calendar.locale()).toBe('pt-BR');
      if (type !== NewEventModalComponent) {
        fixture.nativeElement.querySelector('.date-picker-input-group').click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      }
      const headings = Array.from(
        fixture.nativeElement.querySelectorAll('thead th[abbr]') as NodeListOf<HTMLElement>,
        cell => cell.textContent?.trim(),
      );
      expect(headings).toEqual(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']);
      fixture.destroy();
    });
  }
  it('renders the seven weekdays as dom, seg, ter, qua, qui, sex and sáb', async () => {
    await TestBed.configureTestingModule({ imports: [CalendarComponent] }).compileComponents();
    const fixture = TestBed.createComponent(CalendarComponent);
    fixture.componentRef.setInput('locale', 'pt-BR');
    fixture.componentRef.setInput('firstDayOfWeek', 0);
    fixture.componentRef.setInput('weekdayFormat', 3);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const labels = Array.from(
      fixture.nativeElement.querySelectorAll('thead th[abbr]') as NodeListOf<HTMLElement>,
      cell => cell.textContent?.trim(),
    );
    expect(labels).toEqual(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']);
    fixture.destroy();
  });
});
