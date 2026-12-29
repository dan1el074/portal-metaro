import {
  ComponentFixture,
  TestBed,
  fakeAsync,
  tick,
  discardPeriodicTasks,
} from '@angular/core/testing';
import { signal } from '@angular/core';
import { ScheduleComponent } from './schedule.component';
import { ScheduleService } from '../../../services/schedule.service';
import { UserService } from '../../../services/user.service';
import { ToastrService } from '../../../services/toast.service';
import { ScheduleState } from '../../../interface/schedule.interface';
import { By } from '@angular/platform-browser';
import { ScheduleColorPickerComponent } from '../../../../components/forms/schedule-color-picker/schedule-color-picker.component';
import {
  DatePickerComponent,
  DateRangePickerComponent,
  MultiSelectComponent,
  TimePickerComponent,
} from '@coreui/angular-pro';

describe('ScheduleComponent', () => {
  let fixture: ComponentFixture<ScheduleComponent>;
  let component: any;
  let store: any;
  let toast: any;
  let authorities: string[];
  const state = (): ScheduleState => ({
    schema: 1,
    groups: [
      { id: 11, name: 'Pavilhão 1', kind: 'MEETING', color: '#2878bf' },
      { id: 12, name: 'Projetor', kind: 'ASSET', color: '#7953bd' },
    ],
    resources: [
      { id: 1, groupId: 11, name: 'Sala A', patrimony: '' },
      { id: 2, groupId: 12, name: 'EPSON', patrimony: '42' },
    ],
    bookings: [
      {
        id: 101,
        version: 0,
        title: 'Planejamento',
        resourceId: 1,
        start: '2026-12-22T08:00:00',
        end: '2026-12-22T09:00:00',
        allDay: false,
      },
      {
        id: 102,
        version: 0,
        title: 'Treinamento',
        resourceId: 2,
        start: '2026-12-21T00:00:00',
        end: '2026-12-24T00:00:00',
        allDay: true,
      },
    ],
  });
  beforeEach(async () => {
    authorities = ['ROLE_ADMIN'];
    toast = {
      success: jasmine.createSpy('success'),
      warning: jasmine.createSpy('warning'),
      error: jasmine.createSpy('error'),
    };
    store = {
      state: signal(state()),
      load: jasmine.createSpy().and.resolveTo(),
      saveBooking: jasmine.createSpy().and.resolveTo(),
      getBooking: jasmine
        .createSpy()
        .and.callFake(async (booking: any) => ({ ...booking })),
      saveSettings: jasmine.createSpy().and.callFake(async (settings: any) => {
        store.state.update((value: ScheduleState) => ({
          ...value,
          settings: { ...settings, version: settings.version + 1 },
        }));
      }),
      deleteBooking: jasmine.createSpy().and.resolveTo(),
      addGroup: jasmine.createSpy().and.resolveTo(),
      addResource: jasmine.createSpy().and.resolveTo(),
      updateGroup: jasmine.createSpy().and.resolveTo(),
      deleteGroup: jasmine.createSpy().and.resolveTo(),
      updateResource: jasmine.createSpy().and.resolveTo(),
      deleteResource: jasmine.createSpy().and.resolveTo(),
      updateGroupColor: jasmine
        .createSpy()
        .and.callFake(async (id: number, color: string) => {
          store.state.update((value: ScheduleState) => ({
            ...value,
            groups: value.groups.map((group) =>
              group.id === id ? { ...group, color } : group,
            ),
          }));
        }),
    };
    await TestBed.configureTestingModule({
      imports: [ScheduleComponent],
      providers: [
        { provide: ScheduleService, useValue: store },
        { provide: ToastrService, useValue: toast },
        {
          provide: UserService,
          useValue: {
            getCurrentUser: () => ({
              id: 42,
              name: 'Usuário atual',
              roles: authorities.map((authority) => ({ authority })),
            }),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ScheduleComponent);
    component = fixture.componentInstance;
    component.anchor.set(new Date(2026, 11, 22));
  });
  afterEach(() => fixture.destroy());

  it('never renders access profiles and exposes resource management only to authorized users', fakeAsync(() => {
    for (const roles of [
      [],
      ['ROLE_ADMIN'],
      ['ROLE_SCHEDULE_ADMIN'],
      ['ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN'],
    ]) {
      fixture.destroy();
      authorities = roles;
      fixture = TestBed.createComponent(ScheduleComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;
      const canManage = roles.some((role) =>
        ['ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN'].includes(role),
      );
      expect(element.querySelector('.ops-header c-dropdown')).toBeNull();
      expect(element.querySelector('.fixed-view')).toBeNull();
      expect(element.textContent).not.toContain('Visualizando como');
      expect(element.textContent).not.toContain('Perfil de acesso');
      expect(!!element.querySelector('.manage-resources')).toBe(canManage);
      expect(element.querySelectorAll('.view-switch button').length).toBe(4);
      component.openResources();
      expect(component.modal()).toBe(canManage ? 'resources' : null);
      component.closeModal();
      component.openBooking();
      expect(component.modal()).toBe('booking');
      component.closeModal();
    }
    discardPeriodicTasks();
  }));

  it('blocks resource mutations for users without management permissions', async () => {
    fixture.destroy();
    authorities = [];
    fixture = TestBed.createComponent(ScheduleComponent);
    component = fixture.componentInstance;
    component.groupName = 'Novo local';
    component.resourceDraft = { name: 'Notebook', groupId: 12, patrimony: '' };
    await component.addGroup();
    await component.addResource();
    expect(store.addGroup).not.toHaveBeenCalled();
    expect(store.addResource).not.toHaveBeenCalled();
  });

  it('filters reservations with checklist-style cards and removes the internal filters', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.ops-welcome')?.textContent).toBe('Agenda');
    expect(element.querySelector('#booking-filter')).toBeNull();
    expect(element.querySelector('input[type="search"]')).toBeNull();
    expect(element.textContent).not.toContain('Comece cadastrando');
    const cards =
      element.querySelectorAll<HTMLButtonElement>('.management-card');
    expect(
      [...cards].map((card) => card.querySelector('strong')?.textContent),
    ).toEqual(['Todos', 'Reunião', 'Ativos']);
    expect(cards[0].getAttribute('aria-pressed')).toBe('true');
    cards[2].click();
    tick();
    fixture.detectChanges();
    expect(component.bookings().map((booking: any) => booking.id)).toEqual([
      102,
    ]);
    expect(cards[2].getAttribute('aria-pressed')).toBe('true');
    cards[1].click();
    tick();
    fixture.detectChanges();
    expect(component.bookings().map((booking: any) => booking.id)).toEqual([
      101,
    ]);
    cards[0].click();
    tick();
    fixture.detectChanges();
    expect(component.bookings().map((booking: any) => booking.id)).toEqual([
      101, 102,
    ]);
    discardPeriodicTasks();
  }));

  it('shows enclosed category tabs and two configuration tables in a wide modal', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    component.openResources();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const modal = element.querySelector<HTMLElement>('.resources-modal')!;
    expect(modal.querySelector('.modal-xl')).toBeTruthy();
    expect(modal.querySelector('#resource-kind')).toBeNull();
    expect(modal.querySelector('.nav-enclosed')).toBeTruthy();
    expect(modal.querySelectorAll('.configuration-card').length).toBe(2);
    expect(modal.querySelector('.business-hours-card')).toBeNull();
    expect(
      modal.querySelectorAll('.resource-category-tabs button').length,
    ).toBe(3);
    expect(modal.querySelectorAll('table').length).toBe(2);
    expect(modal.textContent).toContain('Novo local');
    expect(modal.textContent).toContain('Sala A');
    component.groupName = 'Rascunho de local';
    component.resourceDraft.groupId = 11;
    modal
      .querySelectorAll<HTMLButtonElement>('.resource-category-tabs button')[1]
      .click();
    tick(100);
    fixture.detectChanges();
    expect(component.kind).toBe('ASSET');
    expect(component.groupName).toBe('');
    expect(component.resourceDraft.groupId).toBeNull();
    expect(modal.querySelectorAll('table').length).toBe(2);
    expect(modal.textContent).toContain('EPSON');
    expect(modal.textContent).toContain('42');
    expect(modal.textContent).not.toContain('Sala A');
    expect(
      modal.querySelector<HTMLInputElement>('#resource-patrimony')?.required,
    ).toBeFalse();
    modal
      .querySelectorAll<HTMLButtonElement>('.resource-category-tabs button')[2]
      .click();
    tick(100);
    fixture.detectChanges();
    expect(component.resourceTab).toBe('HOURS');
    expect(modal.querySelectorAll('table').length).toBe(0);
    expect(modal.querySelector('.business-hours-card')?.textContent).toContain(
      'Horário de atendimento',
    );
    expect(
      modal.querySelectorAll('.business-hours-card c-time-picker').length,
    ).toBe(4);
    expect(modal.querySelector('.working-hours-card')?.textContent).toContain(
      'Horário de expediente',
    );
    const footer = modal.querySelector('c-modal-footer')!;
    expect(
      [...footer.querySelectorAll('button')].map((button) =>
        button.textContent?.trim(),
      ),
    ).toEqual(['Fechar', 'Salvar']);
    const save = footer.querySelector<HTMLButtonElement>(
      '.business-hours-save',
    )!;
    expect(save.getAttribute('form')).toBe('schedule-hours-form');
    expect(save.disabled).toBeFalse();
    save.click();
    tick();
    expect(store.saveSettings).toHaveBeenCalled();
    discardPeriodicTasks();
  }));

  it('keeps the resource button readable and follows light and dark themes', fakeAsync(() => {
    const root = document.documentElement;
    const originalTheme = root.getAttribute('data-coreui-theme');
    try {
      root.setAttribute('data-coreui-theme', 'light');
      component.openResources();
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;
      const button = element.querySelector<HTMLElement>(
        '.secondary-actions button',
      )!;
      expect(button.classList.contains('btn-ghost-secondary')).toBeTrue();
      expect(getComputedStyle(button).color).not.toBe('rgb(255, 255, 255)');
      expect(getComputedStyle(button).fontSize).toBe('14px');
      const card = element.querySelector<HTMLElement>(
        '.resources-modal .configuration-card',
      )!;
      const lightBackground = getComputedStyle(card).backgroundColor;
      root.setAttribute('data-coreui-theme', 'dark');
      expect(getComputedStyle(card).backgroundColor).not.toBe(lightBackground);
      expect(getComputedStyle(button).color).not.toBe('rgba(0, 0, 0, 0)');
    } finally {
      if (originalTheme === null) root.removeAttribute('data-coreui-theme');
      else root.setAttribute('data-coreui-theme', originalTheme);
    }
    discardPeriodicTasks();
  }));

  it('matches the step-flow header and keeps the new reservation button sized to its content', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const container = element.querySelector<HTMLElement>('c-container')!;
    expect(getComputedStyle(container).maxWidth).toBe('1200px');
    expect(element.querySelector('.sfc-welcome')).toBeTruthy();
    expect(
      getComputedStyle(element.querySelector('.ops-welcome')!).fontSize,
    ).toBe('19px');
    const manage = getComputedStyle(
      element.querySelector('.manage-resources')!,
    );
    const create = getComputedStyle(element.querySelector('.new-booking')!);
    expect(manage.height).toBe(create.height);
    expect(parseFloat(create.width)).toBeLessThan(parseFloat(manage.width));
    expect(manage.fontSize).toBe('14px');
    expect(create.fontSize).toBe('16px');
    expect(manage.padding).toBe(create.padding);
    discardPeriodicTasks();
  }));

  it('filters grouped booking resources by category and clears incompatible selections', fakeAsync(() => {
    fixture.detectChanges();
    component.openBooking(state().bookings[0]);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const modal: HTMLElement =
      fixture.nativeElement.querySelector('.booking-modal');
    expect(modal.querySelectorAll('.configuration-card').length).toBe(2);
    expect(
      modal.querySelector('c-modal-header app-checklist-icon'),
    ).toBeTruthy();
    expect(
      modal.querySelector('c-multi-select-optgroup')?.textContent,
    ).toContain('Sala A');
    expect(modal.querySelector('c-multi-select')?.textContent).not.toContain(
      'EPSON',
    );
    modal
      .querySelectorAll<HTMLButtonElement>('.booking-category-tabs button')[1]
      .click();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    expect(component.bookingKind()).toBe('ASSET');
    expect(component.draft.resourceId).toBeNull();
    expect(modal.querySelector('c-multi-select')?.textContent).toContain(
      'EPSON #42',
    );
    expect(modal.querySelector('c-multi-select')?.textContent).not.toContain(
      'Sala A',
    );
    component.selectBookingResource([1]);
    expect(component.draft.resourceId).toBeNull();
    component.selectBookingResource([2]);
    expect(component.draft.resourceId).toBe(2);
    component.openBooking(state().bookings[1]);
    expect(component.bookingKind()).toBe('ASSET');
    discardPeriodicTasks();
  }));

  it('opens the new reservation button with empty fields and waits for the user to choose times', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    component.openBooking(state().bookings[0]);
    fixture.detectChanges();
    tick(100);
    component.closeModal();
    fixture.detectChanges();
    tick(300);
    fixture.nativeElement.querySelector('.new-booking').click();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();

    expect(component.draft).toEqual({
      id: null,
      title: '',
      description: '',
      resourceId: null,
      start: '',
      end: '',
      allDay: false,
    });
    const modal: HTMLElement =
      fixture.nativeElement.querySelector('.booking-modal');
    for (const input of modal.querySelectorAll<HTMLInputElement>(
      '#booking-title, .date-picker-input, .time-picker-input',
    )) {
      expect(input.value).toBe('');
    }
    expect(
      modal.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled,
    ).toBeTrue();
    component.setBookingDay(new Date(2026, 11, 25));
    expect(component.draft.start).toBe('2026-12-25');
    expect(component.draft.end).toBe('2026-12-25');
    for (const [hour, minute, expected] of [
      [14, 0, '15:00'],
      [16, 15, '17:15'],
      [9, 30, '10:30'],
    ] as const) {
      component.draft.end = '2026-12-25';
      component.setBookingTime('start', new Date(2026, 0, 1, hour, minute));
      expect(component.draft.end).toBe(`2026-12-25T${expected}`);
    }
    component.setBookingTime('start', new Date(2026, 0, 1, 14, 15));
    expect(component.draft.end).toBe('2026-12-25T10:30');
    component.setBookingTime('end', new Date(2026, 0, 1, 15, 45));
    expect(component.draft.start).toBe('2026-12-25T14:15');
    expect(component.draft.end).toBe('2026-12-25T15:45');
    discardPeriodicTasks();
  }));

  it('uses CoreUI date and time pickers and hides times for all-day reservations', fakeAsync(() => {
    fixture.detectChanges();
    component.openBooking(state().bookings[0]);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const modal: HTMLElement =
      fixture.nativeElement.querySelector('.booking-modal');
    expect(modal.querySelectorAll('c-date-picker').length).toBe(1);
    const picker = fixture.debugElement.query(
      By.directive(DatePickerComponent),
    ).componentInstance;
    expect(picker.firstDayOfWeek()).toBe(0);
    expect(picker.weekdayFormat()).toBe(3);
    modal.querySelector<HTMLElement>('.date-picker-input-group')!.click();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    expect(
      [...modal.querySelectorAll('thead th[abbr]')].map((cell) =>
        cell.textContent?.trim(),
      ),
    ).toEqual(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']);
    expect(modal.querySelectorAll('c-date-range-picker').length).toBe(0);
    expect(modal.querySelectorAll('c-time-picker').length).toBe(2);
    for (const picker of fixture.debugElement.queryAll(
      By.directive(TimePickerComponent),
    )) {
      expect(
        picker.componentInstance.listOfMinutes.map(
          (minute: { value: number }) => minute.value,
        ),
      ).toEqual([0, 15, 30, 45]);
      expect(picker.componentInstance.inputReadOnly()).toBeTrue();
    }
    modal.querySelector<HTMLInputElement>('#booking-allday')!.click();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    expect(modal.querySelectorAll('c-time-picker').length).toBe(0);
    expect(modal.querySelectorAll('c-date-picker').length).toBe(0);
    expect(modal.querySelectorAll('c-date-range-picker').length).toBe(1);
    discardPeriodicTasks();
  }));

  it('edits an inclusive all-day range with one CoreUI range picker and saves the exclusive end', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    component.openBooking(state().bookings[1]);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const range = fixture.debugElement.query(
      By.directive(DateRangePickerComponent),
    );
    expect(range).toBeTruthy();
    expect(range.componentInstance.firstDayOfWeek()).toBe(0);
    expect(range.componentInstance.weekdayFormat()).toBe(3);
    range.nativeElement.querySelector('.date-picker-input-group').click();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const headings = [
      ...range.nativeElement.querySelectorAll('thead th[abbr]'),
    ].map((cell: any) => cell.textContent?.trim());
    expect(headings.length).toBeGreaterThanOrEqual(7);
    for (let offset = 0; offset < headings.length; offset += 7) {
      expect(headings.slice(offset, offset + 7)).toEqual([
        'dom',
        'seg',
        'ter',
        'qua',
        'qui',
        'sex',
        'sáb',
      ]);
    }
    expect(range.componentInstance.startDate().getDate()).toBe(21);
    expect(range.componentInstance.endDate().getDate()).toBe(23);
    expect(
      fixture.debugElement.queryAll(By.directive(DatePickerComponent)).length,
    ).toBe(0);
    expect(
      fixture.debugElement.queryAll(By.directive(TimePickerComponent)).length,
    ).toBe(0);

    range.triggerEventHandler('startDateChange', new Date(2026, 11, 25));
    range.triggerEventHandler('endDateChange', new Date(2026, 11, 28));
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    expect(component.draft.start).toBe('2026-12-25');
    expect(component.draft.end).toBe('2026-12-28');
    const updates = spyOn(component, 'setBookingDate').and.callThrough();
    const title = fixture.nativeElement.querySelector(
      '#booking-title',
    ) as HTMLInputElement;
    for (let cycle = 0; cycle < 20; cycle++) {
      title.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      tick(1);
    }
    expect(updates).not.toHaveBeenCalled();
    void component.save();
    tick();
    expect(store.saveBooking).toHaveBeenCalledWith(
      jasmine.objectContaining({
        start: '2026-12-25T00:00:00',
        end: '2026-12-29T00:00:00',
        allDay: true,
      }),
    );
    discardPeriodicTasks();
  }));

  it('uses the first range day for both times when all-day mode is turned off', () => {
    component.openBooking(state().bookings[1]);
    component.draft.allDay = false;
    component.toggleAllDay();
    expect(component.draft.start).toBe('2026-12-21');
    expect(component.draft.end).toBe('2026-12-21');
    component.setBookingDay(null);
    expect(component.draft.start).toBe('');
    expect(component.draft.end).toBe('');
  });

  it('rejects timed reservations that span more than one day or finish before they start', async () => {
    component.openBooking(state().bookings[0]);
    component.draft.end = '2026-12-23T09:00';
    await component.save();
    expect(component.error()).toContain('mesmo dia');
    expect(store.saveBooking).not.toHaveBeenCalled();
    component.draft.end = '2026-12-22T07:45';
    await component.save();
    expect(component.error()).toContain('posterior');
    expect(store.saveBooking).not.toHaveBeenCalled();
  });

  it('standardizes booking fields and keeps the switch and picker menus free of conflicting styles', fakeAsync(() => {
    const host = document.createElement('app-schedule');
    fixture.nativeElement.before(host);
    host.append(fixture.nativeElement);
    fixture.componentRef.onDestroy(() => host.remove());
    fixture.detectChanges();
    tick(100);
    component.openBooking(state().bookings[0]);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const modal: HTMLElement =
      fixture.nativeElement.querySelector('.booking-modal');
    const fields = modal.querySelectorAll<HTMLElement>(
      '#booking-title, .date-picker-input-group, .time-picker-input-group, .form-multi-select-input-group',
    );
    expect(fields.length).toBe(5);
    for (const field of fields) {
      const styles = getComputedStyle(field);
      expect(styles.height).toBe('40px');
      expect(styles.borderRadius).toBe('6px');
      expect(styles.fontSize).toBe('14px');
    }
    for (const input of modal.querySelectorAll(
      '.date-picker-input, .time-picker-input, .form-multi-select-search',
    )) {
      expect(getComputedStyle(input).fontSize).toBe('14px');
    }
    for (const option of modal.querySelectorAll('c-multi-select-option')) {
      expect(getComputedStyle(option).fontSize).toBe('14px');
    }

    const toggle = modal.querySelector<HTMLElement>('#booking-allday')!;
    const label = modal.querySelector<HTMLElement>(
      'label[for="booking-allday"]',
    )!;
    expect(getComputedStyle(toggle).width).toBe('32px');
    expect(getComputedStyle(toggle).height).toBe('18px');
    expect(getComputedStyle(toggle.parentElement!).display).toBe('flex');
    const toggleRect = toggle.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    expect(
      Math.abs(
        toggleRect.top +
          toggleRect.height / 2 -
          labelRect.top -
          labelRect.height / 2,
      ),
    ).toBeLessThan(1);

    for (const selector of [
      '.date-picker-input-group',
      '.time-picker-input-group',
    ]) {
      modal.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
      tick(300);
      fixture.detectChanges();
      const menu = modal.querySelector<HTMLElement>(
        selector === '.date-picker-input-group'
          ? '.date-picker-dropdown.show'
          : '.time-picker-dropdown.show',
      )!;
      expect(menu).toBeTruthy();
      for (
        let parent = menu.parentElement;
        parent && parent !== modal;
        parent = parent.parentElement
      ) {
        const styles = getComputedStyle(parent);
        expect(['hidden', 'clip']).not.toContain(styles.overflowX);
        expect(['hidden', 'clip']).not.toContain(styles.overflowY);
      }
      modal.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
      tick(100);
    }
    discardPeriodicTasks();
  }));

  it('leaves booking controls unmounted while closed and does not rewrite unchanged picker values', fakeAsync(() => {
    fixture.autoDetectChanges();
    tick(100);
    fixture.detectChanges();
    expect(
      fixture.debugElement.queryAll(By.directive(DatePickerComponent)).length,
    ).toBe(0);
    expect(
      fixture.debugElement.queryAll(By.directive(DateRangePickerComponent))
        .length,
    ).toBe(0);
    expect(
      fixture.debugElement.queryAll(By.directive(TimePickerComponent)).length,
    ).toBe(0);
    expect(
      fixture.debugElement.queryAll(By.directive(MultiSelectComponent)).length,
    ).toBe(0);

    component.openBooking(state().bookings[0]);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const datePickers = fixture.debugElement.queryAll(
      By.directive(DatePickerComponent),
    );
    const timePickers = fixture.debugElement.queryAll(
      By.directive(TimePickerComponent),
    );
    const resourcePicker = fixture.debugElement.query(
      By.directive(MultiSelectComponent),
    );
    const controls = [...datePickers, ...timePickers, resourcePicker];
    const writes = controls.map((control) =>
      spyOn(control.componentInstance, 'writeValue').and.callThrough(),
    );
    const title = fixture.nativeElement.querySelector(
      '#booking-title',
    ) as HTMLInputElement;

    for (let cycle = 0; cycle < 20; cycle++) {
      title.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      tick(1);
    }
    tick(31000);
    for (const write of writes) expect(write).not.toHaveBeenCalled();

    datePickers[0].triggerEventHandler('ngModelChange', new Date(2026, 11, 25));
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    expect(writes[0]).toHaveBeenCalledTimes(1);
    expect(writes[1]).toHaveBeenCalledTimes(1);
    expect(writes[2]).toHaveBeenCalledTimes(1);
    expect(writes[3]).not.toHaveBeenCalled();

    component.closeModal();
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();
    expect(
      fixture.debugElement.queryAll(By.directive(DatePickerComponent)).length,
    ).toBe(0);
    expect(
      fixture.debugElement.queryAll(By.directive(TimePickerComponent)).length,
    ).toBe(0);
    expect(
      fixture.debugElement.queryAll(By.directive(MultiSelectComponent)).length,
    ).toBe(0);
    discardPeriodicTasks();
  }));

  it('preserves local time when changing dates and keeps time changes on the selected day', async () => {
    component.openBooking(state().bookings[0]);
    component.setBookingDay(new Date(2026, 11, 25));
    expect(component.draft.start).toBe('2026-12-25T08:00');
    expect(component.draft.end).toBe('2026-12-25T09:00');
    component.setBookingTime('start', new Date(2026, 0, 1, 14, 35));
    expect(component.draft.start).toBe('2026-12-25T14:35');
    component.setBookingTime('start', undefined);
    await component.save();
    expect(store.saveBooking).not.toHaveBeenCalled();
    expect(component.error()).toContain('horários');
    component.setBookingDate('end', null);
    expect(component.draft.end).toBe('');
  });

  it('fits month and list views in narrow containers and contains week and timeline scrolling', fakeAsync(() => {
    for (const width of [320, 375, 768, 1280]) {
      fixture.destroy();
      fixture = TestBed.createComponent(ScheduleComponent);
      component = fixture.componentInstance;
      const element: HTMLElement = fixture.nativeElement;
      element.style.width = width + 'px';
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      const month = element.querySelector<HTMLElement>('.calendar-scroll')!;
      expect(element.scrollWidth)
        .withContext('page width ' + width)
        .toBeLessThanOrEqual(width + 1);
      expect(month.scrollWidth)
        .withContext('month width ' + width)
        .toBeLessThanOrEqual(month.clientWidth + 1);
      component.setView('listMonth');
      tick(100);
      fixture.detectChanges();
      const list = element.querySelector<HTMLElement>('.calendar-scroll')!;
      expect(list.scrollWidth)
        .withContext('list width ' + width)
        .toBeLessThanOrEqual(list.clientWidth + 1);
      if (width < 640) {
        component.setView('timeGridWeek');
        tick(100);
        fixture.detectChanges();
        const week = element.querySelector<HTMLElement>('.calendar-scroll')!;
        expect(week.scrollWidth).toBeGreaterThan(week.clientWidth);
        expect(element.scrollWidth).toBeLessThanOrEqual(width + 1);
        component.setView('timeline');
        tick(100);
        fixture.detectChanges();
        const timeline =
          element.querySelector<HTMLElement>('.timeline-scroll')!;
        const resource =
          timeline.querySelector<HTMLElement>('.resource-column')!;
        expect(timeline.scrollWidth).toBeGreaterThan(timeline.clientWidth);
        expect(resource.getBoundingClientRect().width).toBeLessThan(
          timeline.clientWidth,
        );
        expect(element.scrollWidth).toBeLessThanOrEqual(width + 1);
      }
    }
    discardPeriodicTasks();
  }));

  it('mounts the selected view immediately after leaving timeline without rendering month first', fakeAsync(() => {
    const today = new Date();
    const mounted: string[] = [];
    const onMount = component.options.viewDidMount;
    component.options.viewDidMount = (info: any) => {
      mounted.push(info.view.type);
      onMount(info);
    };
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    for (const view of ['timeGridWeek', 'listMonth', 'dayGridMonth']) {
      component.setView('timeline');
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      expect(component.anchor().toDateString()).toBe(today.toDateString());
      component.anchor.set(new Date(2027, 0, 3));
      mounted.length = 0;
      store.load.calls.reset();
      component.setView(view);
      fixture.detectChanges();
      expect(mounted).withContext(view).toEqual([view]);
      const date = component.calendar.getApi().getDate();
      expect(date.toDateString()).toBe(today.toDateString());
      expect(component.anchor().toDateString()).toBe(today.toDateString());
      tick(100);
      fixture.detectChanges();
      expect(mounted).withContext(view).toEqual([view]);
      expect(store.load).toHaveBeenCalledTimes(1);
    }
    discardPeriodicTasks();
  }));

  it('opens reservations and creates drafts with all-day mode off through the timeline controls', fakeAsync(() => {
    component.view.set('timeline');
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    element.querySelector<HTMLButtonElement>('.timeline-event')!.click();
    tick();
    expect(component.modal()).toBe('details');
    expect(component.selectedBooking().id).toBe(101);
    component.editSelectedBooking();
    expect(component.draft.id).toBe(101);
    component.closeModal();
    fixture.detectChanges();
    element
      .querySelector<HTMLButtonElement>('.timeline-slot-buttons button')!
      .click();
    tick();
    expect(component.draft.id).toBeNull();
    expect(component.draft.resourceId).toBe(1);
    expect(component.draft.allDay).toBeFalse();
    expect(component.draft.start).toBe('2026-12-22T06:00');
    expect(component.draft.end).toBe('2026-12-22T06:30');
    discardPeriodicTasks();
  }));

  it('renders month and week headers from Sunday to Saturday without dots', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const expected = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    for (const view of ['dayGridMonth', 'timeGridWeek']) {
      component.setView(view);
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      const selector = 'full-calendar *';
      const labels = [...element.querySelectorAll(selector)]
        .flatMap((cell) =>
          [...cell.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent?.trim() ?? ''),
        )
        .filter((label) =>
          /^(Dom|Seg|Ter|Qua|Qui|Sex|Sáb)(?:$|\s)/.test(label),
        );
      expect(labels.length).withContext(view).toBeGreaterThanOrEqual(7);
      expect(labels.slice(0, 7).map((label) => label.split(/\s/)[0]))
        .withContext(view)
        .toEqual(expected);
      expect(labels.some((label) => label.includes('.')))
        .withContext(view)
        .toBeFalse();
    }
    expect(component.week().getDay()).toBe(0);
    discardPeriodicTasks();
  }));

  it('maps FullCalendar string IDs back to numeric booking IDs', () => {
    expect(component.calendarEvents()[0].id).toBe('101');
    component.options.eventClick({ event: { id: '101' } });
    expect(component.selectedBooking().id).toBe(101);
    expect(component.selectedBooking().resourceId).toBe(1);
  });

  it('creates assets without requiring a patrimony or generating an ID', async () => {
    component.kind = 'ASSET';
    component.resourceDraft = { name: 'Notebook', groupId: 12, patrimony: '' };
    await component.addResource();
    expect(store.addResource).toHaveBeenCalledWith({
      name: 'Notebook',
      groupId: 12,
      patrimony: '',
    });
    expect(component.error()).toBe('');
  });

  it('renders FullCalendar and the four view choices', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(
      element.querySelector('full-calendar')!.children.length,
    ).toBeGreaterThan(0);
    expect(
      [...element.querySelectorAll('.view-switch button')].map((b) =>
        b.textContent?.trim(),
      ),
    ).toEqual(['Mês', 'Semana', 'Lista', 'Timeline']);
    expect(element.textContent).toContain('Gerenciar recursos');
    discardPeriodicTasks();
  }));
  it('filters both calendar events and timeline resources by category', () => {
    component.setFilter('ASSET');
    expect(component.bookings().map((b: any) => b.id)).toEqual([102]);
    expect(component.groups()[0].name).toBe('Projetor');
    expect(component.resourceLabel(component.resources()[0].id)).toBe(
      'EPSON #42',
    );
    component.setFilter('MEETING');
    expect(component.bookings().map((b: any) => b.id)).toEqual([101]);
  });
  it('shows a grouped daily timeline with hourly labels, working hours and current-time indicator', () => {
    component.view.set('timeline');
    component.now.set(new Date(2026, 11, 22, 8, 30));
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(
      element.querySelectorAll('.timeline-scroll > table .timeline-hours > div')
        .length,
    ).toBe(64);
    expect(
      element.querySelectorAll(
        '.timeline-scroll > table .timeline-hours .major',
      ).length,
    ).toBe(16);
    expect(
      element.querySelector('.timeline-hours .major')?.textContent?.trim(),
    ).toBe('06:00');
    expect(element.querySelector('.timeline-date')).toBeNull();
    expect(
      element.querySelector('.timeline-slot-buttons .outside-working-hours'),
    ).toBeTruthy();
    expect(element.querySelectorAll('.group-label').length).toBe(2);
    expect(
      element.querySelectorAll('.timeline-group-row .now-line').length,
    ).toBe(0);
    expect(
      element.querySelectorAll('.timeline-slot-buttons .half-hour').length,
    ).toBeGreaterThan(0);
    expect(element.querySelector('.now-line')).toBeTruthy();
    expect(element.querySelector('.timeline-event.ongoing')).toBeTruthy();
    expect(element.textContent).not.toContain('Occupancy');
    expect(element.textContent).not.toContain('Rooms');
    expect(element.textContent).toContain('EPSON #42');
  });
  it('matches the list empty state when timeline has no resources and restores the grid after a resource is added', fakeAsync(() => {
    store.state.set({ schema: 1, groups: [], resources: [], bookings: [] });
    fixture.detectChanges();
    component.setView('listMonth');
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const listEmpty = element.querySelector<HTMLElement>(
      'full-calendar [role="status"]',
    )!;
    const message = listEmpty.textContent?.trim();
    const fontSize = getComputedStyle(listEmpty).fontSize;
    const color = getComputedStyle(listEmpty.firstElementChild!).color;
    component.setView('timeline');
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const empty = element.querySelector<HTMLElement>('.timeline-empty')!;
    expect(empty.textContent?.trim()).toBe(message);
    expect(getComputedStyle(empty).fontSize).toBe(fontSize);
    expect(getComputedStyle(empty).color).toBe(color);
    expect(getComputedStyle(empty).borderTopWidth).toBe('1px');
    expect(getComputedStyle(empty).borderRightWidth).toBe('1px');
    expect(getComputedStyle(empty).borderBottomWidth).toBe('1px');
    expect(getComputedStyle(empty).borderLeftWidth).toBe('1px');
    expect(getComputedStyle(empty).borderRadius).toBe('8px');
    expect(element.querySelector('.timeline-scroll')).toBeNull();
    expect(element.querySelector('.calendar-hint')).toBeNull();
    expect(element.querySelector('.calendar-scroll-hint')).toBeNull();
    store.state.set(state());
    fixture.detectChanges();
    expect(element.querySelector('.timeline-empty')).toBeNull();
    expect(element.querySelector('.timeline-scroll > table')).toBeTruthy();
    discardPeriodicTasks();
  }));

  it('renders timeline group dividers above their resources and allows each group to collapse independently', fakeAsync(() => {
    component.view.set('timeline');
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const groups = [
      ...element.querySelectorAll<HTMLButtonElement>(
        '.timeline-scroll > table .group-toggle',
      ),
    ];
    expect(groups.map((group) => group.textContent)).toEqual([
      jasmine.stringMatching('Pavilhão 1'),
      jasmine.stringMatching('Projetor'),
    ]);
    expect(element.querySelector('.group-column')).toBeNull();
    expect(element.querySelector('[rowspan]')).toBeNull();
    const row = element.querySelector<HTMLTableRowElement>(
      '.timeline-group-row',
    )!;
    expect(row.cells.length).toBe(2);
    const resources = element.querySelector<HTMLElement>('#timeline-group-11')!;
    expect(resources.querySelector('.resource-label')?.textContent).toContain(
      'Sala A',
    );
    expect(groups[0].getAttribute('aria-expanded')).toBe('true');
    groups[0].click();
    fixture.detectChanges();
    expect(groups[0].getAttribute('aria-expanded')).toBe('false');
    expect(resources.querySelectorAll('tr').length).toBe(0);
    expect(
      element.querySelector('#timeline-group-12 .resource-label')?.textContent,
    ).toContain('EPSON #42');
    expect(store.state().bookings.length).toBe(2);
    groups[0].click();
    fixture.detectChanges();
    expect(resources.querySelector('.timeline-event')).toBeTruthy();
    component.setFilter('ASSET');
    fixture.detectChanges();
    expect(
      element.querySelectorAll('.timeline-scroll > table .group-toggle').length,
    ).toBe(1);
    expect(
      element.querySelector('.timeline-scroll > table .group-toggle')
        ?.textContent,
    ).toContain('Projetor');
    expect(
      element
        .querySelector('.timeline-scroll > table thead .resource-column')
        ?.textContent?.trim(),
    ).toBe('Ativos');
    discardPeriodicTasks();
  }));

  it('moves the daily timeline one day at a time and loads only that date', fakeAsync(() => {
    component.view.set('timeline');
    component.navigate(1);
    tick();
    expect(component.anchor().getDate()).toBe(23);
    expect(store.load).toHaveBeenCalledWith(
      '2026-12-23T00:00:00',
      '2026-12-24T00:00:00',
    );
    component.navigate(-1);
    tick();
    expect(component.anchor().getDate()).toBe(22);
    expect(store.load).toHaveBeenCalledWith(
      '2026-12-22T00:00:00',
      '2026-12-23T00:00:00',
    );
    discardPeriodicTasks();
  }));

  it('aligns daily timeline slots and bookings with quarter-hour service limits', () => {
    store.state.update((value: ScheduleState) => ({
      ...value,
      settings: {
        openingTime: '07:15',
        closingTime: '20:30',
        workStartTime: '07:30',
        workEndTime: '18:00',
        version: 0,
      },
    }));
    component.view.set('timeline');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const slots = element.querySelectorAll<HTMLButtonElement>(
      '.timeline-slot-buttons button',
    );
    expect(slots.length).toBe(106);
    expect(slots[0].getAttribute('aria-label')).toContain('07:15');
    expect(slots[52].getAttribute('aria-label')).toContain('20:15');
    const event = element.querySelector<HTMLElement>('.timeline-event')!;
    expect(parseFloat(event.style.left)).toBeCloseTo((45 / 795) * 100, 4);
    expect(parseFloat(event.style.width)).toBeCloseTo((60 / 795) * 100, 4);
    const allDay = element.querySelectorAll<HTMLElement>('.timeline-event')[1];
    expect(allDay.style.left).toBe('0%');
    expect(allDay.style.width).toBe('100%');
  });

  it('opens inclusive all-day dates and saves the exclusive end', async () => {
    component.openBooking(state().bookings[1]);
    expect(component.draft.end).toBe('2026-12-23');
    await component.save();
    expect(store.saveBooking).toHaveBeenCalledWith(
      jasmine.objectContaining({
        start: '2026-12-21T00:00:00',
        end: '2026-12-24T00:00:00',
        allDay: true,
      }),
    );
  });
  it('starts a reservation at the chosen time with all-day mode off from a timeline slot', () => {
    component.view.set('timeline');
    component.reserveSlot(new Date(2026, 11, 22, 9, 15), 2);
    expect(component.draft.resourceId).toBe(2);
    expect(component.draft.allDay).toBeFalse();
    expect(component.draft.start).toBe('2026-12-22T09:15');
    expect(component.draft.end).toBe('2026-12-22T09:30');
  });

  it('turns all-day mode off for month day clicks and single-day selections while preserving multi-day selections', () => {
    component.options.dateClick({ dateStr: '2026-12-25' });
    expect(component.draft.allDay).toBeFalse();
    expect(component.draft.start).toBe('2026-12-25');
    expect(component.draft.end).toBe('2026-12-25');
    component.options.select({
      startStr: '2026-12-25',
      endStr: '2026-12-26',
      allDay: true,
    });
    expect(component.draft.allDay).toBeFalse();
    expect(component.draft.start).toBe('2026-12-25');
    expect(component.draft.end).toBe('2026-12-25');
    component.options.select({
      startStr: '2026-12-25',
      endStr: '2026-12-28',
      allDay: true,
    });
    expect(component.draft.allDay).toBeTrue();
    expect(component.draft.end).toBe('2026-12-27');
  });
  it('checks all-day mode for week all-day clicks and selections while retaining timed slots', () => {
    component.view.set('timeGridWeek');
    component.options.dateClick({ dateStr: '2026-12-25', allDay: true });
    expect(component.draft.allDay).toBeTrue();
    expect(component.draft.start).toBe('2026-12-25');
    expect(component.draft.end).toBe('2026-12-25');
    component.options.select({
      startStr: '2026-12-25',
      endStr: '2026-12-26',
      allDay: true,
    });
    expect(component.draft.allDay).toBeTrue();
    expect(component.draft.end).toBe('2026-12-25');
    component.options.dateClick({
      dateStr: '2026-12-25T09:00:00',
      allDay: false,
    });
    expect(component.draft.allDay).toBeFalse();
    expect(component.draft.end).toBe('2026-12-25T09:30');
  });
  it('keeps failed edits open and displays the server conflict', async () => {
    component.openBooking(state().bookings[0]);
    store.saveBooking.and.rejectWith({
      error: { error: 'Reserva alterada por outra pessoa' },
    });
    await component.save();
    expect(component.modal()).toBe('booking');
    expect(component.error()).toContain('outra pessoa');
  });
  it('reverts a calendar resize when persistence fails', async () => {
    const revert = jasmine.createSpy();
    store.saveBooking.and.rejectWith({ error: { error: 'Conflito' } });
    await component.moveBooking(
      { ...state().bookings[0], end: '2026-12-22T10:00:00' },
      revert,
    );
    expect(revert).toHaveBeenCalled();
    expect(component.error()).toBe('');
    expect(toast.error).toHaveBeenCalledWith('Conflito');
  });
  it('shows a popup and reverts a same-resource overlap without offering a retry', async () => {
    const revert = jasmine.createSpy();
    await component.moveBooking({ ...state().bookings[0], id: 999 }, revert);
    expect(revert).toHaveBeenCalled();
    expect(store.saveBooking).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(
      'Este recurso já possui uma reserva nesse período.',
    );
    expect(component.error()).toBe('');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Tentar novamente');
  });

  it('places title and description after the resource and saves the description', fakeAsync(() => {
    fixture.detectChanges();
    component.openBooking(state().bookings[0]);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const modal: HTMLElement =
      fixture.nativeElement.querySelector('.booking-modal');
    const resource = modal.querySelector('c-multi-select')!;
    const title = modal.querySelector('#booking-title')!;
    const description = modal.querySelector<HTMLTextAreaElement>(
      '#booking-description',
    )!;
    expect(
      resource.compareDocumentPosition(title) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      title.compareDocumentPosition(description) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(description.maxLength).toBe(2000);
    description.value = 'Preparar material\nTrazer projetor';
    description.dispatchEvent(new Event('input', { bubbles: true }));
    tick();
    void component.save();
    tick();
    expect(store.saveBooking).toHaveBeenCalledWith(
      jasmine.objectContaining({ description: description.value }),
    );
    discardPeriodicTasks();
  }));

  it('marks Sundays and national holidays red while preserving the current-day background', fakeAsync(() => {
    const wrapper = document.createElement('app-schedule');
    fixture.nativeElement.parentNode.insertBefore(
      wrapper,
      fixture.nativeElement,
    );
    wrapper.append(fixture.nativeElement);
    fixture.componentRef.onDestroy(() => wrapper.remove());
    component.options.now = new Date(2026, 11, 25, 12);
    fixture.detectChanges();
    tick(150);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const number = (date: string) =>
      element.querySelector<HTMLElement>(
        `full-calendar [data-date="${date}"] .schedule-day-number`,
      )!;
    const root = document.documentElement;
    const originalTheme = root.getAttribute('data-coreui-theme');
    try {
      for (const theme of ['light', 'dark']) {
        root.setAttribute('data-coreui-theme', theme);
        for (const date of [
          '2026-11-29',
          '2026-12-06',
          '2026-12-13',
          '2026-12-20',
          '2026-12-27',
          '2027-01-01',
          '2027-01-03',
        ]) {
          const day = number(date);
          expect(day.classList.contains('schedule-red-day'))
            .withContext(date)
            .toBeTrue();
          const channels = getComputedStyle(day)
            .color.match(/\d+/g)!
            .map(Number);
          expect(channels[0])
            .withContext(`${theme} ${date}`)
            .toBeGreaterThan(channels[1]);
          const visibleNumber = day.querySelector<HTMLElement>(
            '.schedule-day-label',
          )!;
          expect(visibleNumber).withContext(date).toBeTruthy();
          expect(visibleNumber.getBoundingClientRect().width)
            .withContext(date)
            .toBeGreaterThan(0);
          expect(getComputedStyle(visibleNumber).color)
            .withContext(`${theme} visible number ${date}`)
            .toBe(getComputedStyle(day).color);
        }
        const today = number('2026-12-25');
        expect(today.classList.contains('schedule-today')).toBeTrue();
        expect(today.classList.contains('schedule-red-day')).toBeTrue();
        const todayNumber = today.querySelector<HTMLElement>(
          '.schedule-day-label',
        )!;
        expect(getComputedStyle(todayNumber).color).toBe(
          getComputedStyle(today).color,
        );
        expect(getComputedStyle(today).backgroundColor).not.toBe(
          'rgba(0, 0, 0, 0)',
        );
        expect(
          number('2026-12-22').classList.contains('schedule-red-day'),
        ).toBeFalse();
        expect(
          number('2026-12-26').classList.contains('schedule-red-day'),
        ).toBeFalse();
      }
    } finally {
      if (originalTheme) root.setAttribute('data-coreui-theme', originalTheme);
      else root.removeAttribute('data-coreui-theme');
    }
    discardPeriodicTasks();
  }));

  it('renders month markers, contrasting outside dates and multiline tooltips in both themes', fakeAsync(() => {
    const wrapper = document.createElement('app-schedule');
    fixture.nativeElement.parentNode.insertBefore(
      wrapper,
      fixture.nativeElement,
    );
    wrapper.append(fixture.nativeElement);
    fixture.componentRef.onDestroy(() => wrapper.remove());
    store.state.update((value: ScheduleState) => ({
      ...value,
      bookings: value.bookings.map((b) => ({
        ...b,
        description: 'Observação da reserva',
      })),
    }));
    fixture.detectChanges();
    tick(150);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const allDay = element.querySelector<HTMLElement>('.schedule-all-day')!;
    const timed = element.querySelector<HTMLElement>('.schedule-timed')!;
    expect(allDay).toBeTruthy();
    expect(timed?.querySelector('.schedule-event-dot')).toBeTruthy();
    expect(allDay.title).toBe('');
    expect(timed.title).toBe('');
    component.options.eventMouseEnter({ el: timed, event: { id: '101' } });
    fixture.detectChanges();
    tick(200);
    fixture.detectChanges();
    expect(
      document.querySelector('.tooltip .schedule-reservation-tooltip')
        ?.textContent,
    ).toBe('Planejamento\n\nObservação da reserva');
    component.options.eventMouseLeave();
    fixture.detectChanges();
    tick(200);
    expect(document.querySelector('.schedule-reservation-tooltip')).toBeNull();
    expect(getComputedStyle(allDay).borderInlineStartWidth).toBe('4px');
    const root = document.documentElement;
    const theme = root.getAttribute('data-coreui-theme');
    const outside = element.querySelector<HTMLElement>(
      '.schedule-other-month',
    )!;
    expect(outside).toBeTruthy();
    expect(
      element.querySelector('full-calendar .schedule-calendar-header'),
    ).toBeTruthy();
    const weeks = [
      ...element.querySelectorAll<HTMLElement>(
        'full-calendar .schedule-calendar-week',
      ),
    ];
    expect(weeks.length).toBe(6);
    expect(
      weeks.every((week) => week.getBoundingClientRect().height > 0),
    ).toBeTrue();
    try {
      root.setAttribute('data-coreui-theme', 'light');
      const light = getComputedStyle(outside).backgroundColor;
      expect(light).not.toBe(
        getComputedStyle(root).getPropertyValue('--cui-body-bg').trim(),
      );
      root.setAttribute('data-coreui-theme', 'dark');
      expect(getComputedStyle(outside).backgroundColor).not.toBe(light);
    } finally {
      if (theme) root.setAttribute('data-coreui-theme', theme);
      else root.removeAttribute('data-coreui-theme');
    }
    store.state.update((value: ScheduleState) => ({
      ...value,
      bookings: value.bookings.map((b) => ({
        ...b,
        description: 'Atualizada',
      })),
    }));
    component.options.eventMouseEnter({ el: timed, event: { id: '101' } });
    fixture.detectChanges();
    tick(200);
    fixture.detectChanges();
    expect(component.tooltipText()).toBe('Planejamento\n\nAtualizada');
    expect(timed.title).toBe('');
    component.calendar.getApi().gotoDate('2027-01-01');
    tick(100);
    fixture.detectChanges();
    expect(element.querySelectorAll('.schedule-other-month').length).toBe(11);
    discardPeriodicTasks();
  }));

  it('keeps the calendar in place while loading the previous and next months', fakeAsync(() => {
    fixture.detectChanges();
    tick(150);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const calendar = element.querySelector<HTMLElement>('full-calendar')!;
    const card = element.querySelector<HTMLElement>('.schedule-card')!;
    let finish!: () => void;
    store.load.and.callFake(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    for (const direction of [1, -1]) {
      const before = calendar.getBoundingClientRect();
      const height = card.getBoundingClientRect().height;
      const instance = component.calendar;
      component.navigate(direction);
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      expect(component.loading()).toBeTrue();
      expect(element.querySelector('[role="status"]')?.textContent).toContain(
        'Carregando agenda',
      );
      expect(component.calendar).toBe(instance);
      expect(element.querySelector('full-calendar')).toBe(calendar);
      expect(calendar.getBoundingClientRect().top).toBeCloseTo(before.top, 0);
      expect(card.getBoundingClientRect().height).toBeCloseTo(height, 0);
      finish();
      tick(100);
      fixture.detectChanges();
      expect(component.loading()).toBeFalse();
      expect(calendar.getBoundingClientRect().top).toBeCloseTo(before.top, 0);
      expect(card.getBoundingClientRect().height).toBeCloseTo(height, 0);
    }
    discardPeriodicTasks();
  }));

  it('saves asset colors from the resource modal and updates calendar colors without changing locations', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    component.openResources();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('app-schedule-color-picker'),
    ).toBeNull();
    component.changeKind('ASSET');
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const picker = fixture.debugElement.query(
      By.css('td.color-column app-schedule-color-picker'),
    ).componentInstance as ScheduleColorPickerComponent;
    expect(picker.color()).toBe('#7953bd');
    expect(picker.label()).toContain('Projetor');
    picker.colorChange.emit('#16a34a');
    tick();
    fixture.detectChanges();
    expect(store.updateGroupColor).toHaveBeenCalledWith(12, '#16a34a');
    expect(
      component.calendarEvents().find((event: any) => event.id === '102').color,
    ).toBe('#16a34a');
    expect(
      component.calendarEvents().find((event: any) => event.id === '101').color,
    ).toBe('#2878bf');
    component.groupName = 'Notebook';
    component.groupColor = '#dc2626';
    void component.addGroup();
    tick();
    expect(store.addGroup).toHaveBeenCalledWith({
      name: 'Notebook',
      kind: 'ASSET',
      color: '#dc2626',
    });
    discardPeriodicTasks();
  }));

  it('restores the color swatch when persistence fails', async () => {
    store.updateGroupColor.and.rejectWith({
      error: { error: 'Falha ao salvar' },
    });
    await component.changeGroupColor(state().groups[1], '#16a34a');
    expect(component.resourceColor(2)).toBe('#7953bd');
    expect(component.error()).toBe('Falha ao salvar');
  });

  it('opens separate edit and delete modals for every resource table and returns to management', fakeAsync(() => {
    fixture.detectChanges();
    component.openResources();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    for (const kind of ['MEETING', 'ASSET']) {
      if (component.kind !== kind)
        element
          .querySelectorAll<HTMLButtonElement>(
            '.resources-modal .resource-category-tabs button',
          )
          [kind === 'ASSET' ? 1 : 0].click();
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      const groups = component.matchingGroups();
      const resources = component.configuredResources();
      for (const [record, target] of [
        [groups[0], 'group'],
        [resources[0], 'resource'],
      ] as const) {
        const edit = element.querySelector<HTMLButtonElement>(
          '[aria-label="Editar ' + record.name + '"]',
        )!;
        expect(edit).toBeTruthy();
        edit.click();
        fixture.detectChanges();
        tick(100);
        fixture.detectChanges();
        expect(component.resourceAction()?.target).toBe(target);
        expect(component.resourceAction()?.operation).toBe('edit');
        expect(
          element.querySelector('.resource-action-modal')?.textContent,
        ).toContain('Salvar');
        expect(component.actionDraft.name).toBe(record.name);
        expect(
          element.querySelector<HTMLInputElement>('#management-name'),
        ).toBeTruthy();
        component.closeResourceAction();
        fixture.detectChanges();
        tick(100);
        fixture.detectChanges();
        expect(component.modal()).toBe('resources');
        const remove = element.querySelector<HTMLButtonElement>(
          '[aria-label="Excluir ' + record.name + '"]',
        )!;
        expect(remove.disabled).toBeFalse();
        remove.click();
        fixture.detectChanges();
        tick(100);
        fixture.detectChanges();
        expect(component.resourceAction()?.operation).toBe('delete');
        expect(
          element.querySelector('.resource-action-modal')?.textContent,
        ).toContain('Confirma a exclusão');
        component.closeResourceAction();
        fixture.detectChanges();
        tick(100);
        fixture.detectChanges();
      }
    }
    discardPeriodicTasks();
  }));

  it('keeps management errors and drafts in the new modal when a group update fails', async () => {
    component.openGroupAction(state().groups[1], 'edit');
    component.actionDraft.name = 'Projetores';
    component.actionDraft.color = '#16a34a';
    store.updateGroup.and.rejectWith({
      error: { error: 'Nome já cadastrado' },
    });
    await component.confirmResourceAction();
    expect(component.resourceAction()?.id).toBe(12);
    expect(component.actionDraft.name).toBe('Projetores');
    expect(component.resourceActionError()).toBe('Nome já cadastrado');
    store.updateGroup.and.resolveTo();
    await component.confirmResourceAction();
    expect(store.updateGroup).toHaveBeenCalledWith(12, 'Projetores', '#16a34a');
    expect(component.resourceAction()).toBeNull();
    component.openGroupAction(state().groups[0], 'edit');
    component.actionDraft.name = 'Escritório';
    await component.confirmResourceAction();
    expect(store.updateGroup).toHaveBeenCalledWith(11, 'Escritório', '#2878bf');
  });

  it('requires modal confirmation and preserves linked groups and reserved resources', async () => {
    component.openGroupAction(state().groups[0], 'delete');
    expect(component.deleteBlocked()).toContain('salas vinculadas');
    await component.confirmResourceAction();
    expect(store.deleteGroup).not.toHaveBeenCalled();
    const empty = { id: 13, name: 'Tablet', color: '#16a34a', kind: 'ASSET' };
    component.openGroupAction(empty, 'delete');
    expect(store.deleteGroup).not.toHaveBeenCalled();
    await component.confirmResourceAction();
    expect(store.deleteGroup).toHaveBeenCalledWith(13);
    component.openResourceAction(state().resources[0], 'delete');
    store.deleteResource.and.rejectWith({
      error: { error: 'Este recurso possui reservas vinculadas.' },
    });
    await component.confirmResourceAction();
    expect(component.resourceAction()).not.toBeNull();
    expect(component.resourceActionError()).toContain('reservas vinculadas');
  });

  it('edits asset details and uses the checklist category table styles', fakeAsync(() => {
    fixture.detectChanges();
    component.openResources();
    component.changeKind('ASSET');
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const heading = element.querySelector(
      '.table-container th:not(.record-id)',
    )!;
    expect(getComputedStyle(heading).fontSize).toBe('13px');
    expect(getComputedStyle(heading).textTransform).toBe('none');
    const cell = element.querySelector('.table-container td')!;
    expect(getComputedStyle(cell).padding).toBe('11px 12px');
    const edit = element.querySelector<HTMLButtonElement>(
      '.table-container .actions button',
    )!;
    expect(getComputedStyle(edit).width).toBe('30px');
    expect(getComputedStyle(edit).borderTopWidth).toBe('0px');
    const color = element.querySelector<HTMLElement>(
      'td.color-column .color-swatch',
    )!;
    expect(getComputedStyle(color).width).toBe('24px');
    expect(getComputedStyle(color).height).toBe('24px');
    expect(getComputedStyle(color).borderRadius).toBe('5px');
    component.openResourceAction(state().resources[1], 'edit');
    component.actionDraft.name = 'EPSON atualizado';
    component.actionDraft.patrimony = '';
    void component.confirmResourceAction();
    tick();
    expect(store.updateResource).toHaveBeenCalledWith({
      id: 2,
      name: 'EPSON atualizado',
      groupId: 12,
      patrimony: '',
    });
    discardPeriodicTasks();
  }));

  it('uses thirty-minute defaults in week and timeline and one hour in month and list', () => {
    for (const view of [
      'dayGridMonth',
      'listMonth',
      'timeGridWeek',
      'timeline',
    ]) {
      component.view.set(view);
      component.openBooking(undefined, '2026-12-25T14:15:00', undefined, false);
      expect(component.draft.end)
        .withContext(view)
        .toBe(
          view === 'dayGridMonth' || view === 'listMonth'
            ? '2026-12-25T15:15'
            : '2026-12-25T14:45',
        );
      component.openBooking();
      component.setBookingDay(new Date(2026, 11, 25));
      component.setBookingTime('start', new Date(2026, 0, 1, 16, 15));
      expect(component.draft.end)
        .withContext(view)
        .toBe(
          view === 'dayGridMonth' || view === 'listMonth'
            ? '2026-12-25T17:15'
            : '2026-12-25T16:45',
        );
    }
    component.view.set('timeGridWeek');
    component.options.select({
      startStr: '2026-12-25T14:15:00',
      endStr: '2026-12-25T14:30:00',
      allDay: false,
    });
    expect(component.draft.end).toBe('2026-12-25T14:45');
    component.options.select({
      startStr: '2026-12-25T14:15:00',
      endStr: '2026-12-25T15:45:00',
      allDay: false,
    });
    expect(component.draft.end).toBe('2026-12-25T15:45');
  });

  it('enforces global hours for form saves, calendar moves and late-day defaults', async () => {
    component.openBooking({
      ...state().bookings[0],
      start: '2026-12-22T05:45:00',
      end: '2026-12-22T06:15:00',
    });
    await component.save();
    expect(store.saveBooking).not.toHaveBeenCalled();
    expect(component.error()).toContain('06:00 às 22:00');
    const revert = jasmine.createSpy();
    await component.moveBooking(
      {
        ...state().bookings[0],
        start: '2026-12-22T21:45:00',
        end: '2026-12-22T22:15:00',
      },
      revert,
    );
    expect(revert).toHaveBeenCalled();
    expect(store.saveBooking).not.toHaveBeenCalled();
    component.openBooking();
    component.setBookingDay(new Date(2026, 11, 25));
    component.setBookingTime('start', new Date(2026, 0, 1, 21, 45));
    expect(component.draft.end).toBe('2026-12-25T22:00');
    expect(
      component.options.selectAllow({
        allDay: false,
        startStr: '2026-12-25T05:30:00',
        endStr: '2026-12-25T06:30:00',
      }),
    ).toBeFalse();
    expect(
      component.options.eventAllow({
        allDay: false,
        startStr: '2026-12-25T21:30:00',
        endStr: '2026-12-25T22:00:00',
      }),
    ).toBeTrue();
  });

  it('persists shared opening hours and keeps settings picker dates stable', async () => {
    component.openResources();
    expect(component.settingsDate('openingTime')).toBe(
      component.settingsDate('openingTime'),
    );
    component.setSettingsTime('openingTime', new Date(2000, 0, 1, 7, 15));
    component.setSettingsTime('closingTime', new Date(2000, 0, 1, 20, 30));
    await component.saveBusinessHours();
    expect(store.saveSettings).toHaveBeenCalledWith({
      openingTime: '07:15',
      closingTime: '20:30',
      workStartTime: '07:30',
      workEndTime: '18:00',
      version: 0,
    });
    expect(component.calendarOptions().slotMinTime).toBe('07:15:00');
    expect(component.calendarOptions().slotMaxTime).toBe('20:30:00');
    expect(component.hoursDraft.version).toBe(1);
    expect(toast.success).toHaveBeenCalledWith('Horários salvos com sucesso.');
    component.hoursDraft.closingTime = '06:00';
    await component.saveBusinessHours();
    expect(store.saveSettings).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(component.error()).toContain('término após o início');
  });

  it('does not show a success notification when saving hours fails', async () => {
    component.openResources();
    store.saveSettings.and.rejectWith({
      error: { error: 'Não foi possível salvar os horários.' },
    });
    await component.saveBusinessHours();
    expect(toast.success).not.toHaveBeenCalled();
    expect(component.error()).toBe('Não foi possível salvar os horários.');
    expect(component.saving()).toBeFalse();
  });

  it('saves visual working hours independently from booking limits and rejects ranges outside service hours', async () => {
    component.openResources();
    component.setSettingsTime('workStartTime', new Date(2000, 0, 1, 9, 15));
    component.setSettingsTime('workEndTime', new Date(2000, 0, 1, 17, 45));
    expect(component.settingsDate('workStartTime')).toBe(
      component.settingsDate('workStartTime'),
    );
    await component.saveBusinessHours();
    component.view.set('timeGridWeek');
    const options = component.calendarOptions();
    expect(
      options.slotLaneClass({ time: { milliseconds: 6 * 3600000 } }),
    ).toContain('schedule-outside-working-hours');
    expect(
      options.slotLaneClass({ time: { milliseconds: 9 * 3600000 } }),
    ).toContain('schedule-before-working-hours');
    expect(
      options.slotLaneClass({ time: { milliseconds: 17.5 * 3600000 } }),
    ).toContain('schedule-after-working-hours');
    expect(
      options.slotLaneClass({ time: { milliseconds: 12 * 3600000 } }),
    ).toBe('schedule-calendar-slot');
    expect(options.slotMinTime).toBe('06:00:00');
    expect(options.slotMaxTime).toBe('22:00:00');
    expect(
      options.selectAllow({
        allDay: false,
        startStr: '2026-12-25T06:00:00',
        endStr: '2026-12-25T07:00:00',
      }),
    ).toBeTrue();
    component.openBooking({
      ...state().bookings[0],
      start: '2026-12-22T20:00:00',
      end: '2026-12-22T21:00:00',
    });
    await component.save();
    expect(store.saveBooking).toHaveBeenCalled();
    component.openResources();
    component.setSettingsTime('workStartTime', new Date(2000, 0, 1, 5, 45));
    await component.saveBusinessHours();
    expect(store.saveSettings).toHaveBeenCalledTimes(1);
    expect(component.error()).toContain('expediente');
  });

  it('renders week headers with bold day numbers, a circular today and the selected month title', fakeAsync(() => {
    const wrapper = document.createElement('app-schedule');
    fixture.nativeElement.before(wrapper);
    wrapper.append(fixture.nativeElement);
    fixture.componentRef.onDestroy(() => wrapper.remove());
    component.options.initialDate = '2026-12-22';
    component.options.now = new Date(2026, 11, 22, 12);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    component.setView('timeGridWeek');
    fixture.detectChanges();
    tick(150);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const headers = [
      ...element.querySelectorAll<HTMLElement>(
        'full-calendar .schedule-week-day-heading',
      ),
    ];
    expect(headers.length).toBe(7);
    expect(
      headers.map((header) => header.querySelector('span')?.textContent),
    ).toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
    expect(
      headers.map((header) => header.querySelector('strong')?.textContent),
    ).toEqual(['20', '21', '22', '23', '24', '25', '26']);
    expect(
      headers.every((header) => !header.textContent?.includes('/')),
    ).toBeTrue();
    const today = element.querySelector<HTMLElement>(
      'full-calendar .schedule-week-day-today',
    )!;
    expect(today.textContent).toBe('22');
    expect(getComputedStyle(today).borderRadius).toBe('50%');
    expect(getComputedStyle(today).fontWeight).toBe('700');
    expect(getComputedStyle(today).backgroundColor).not.toBe(
      'rgba(0, 0, 0, 0)',
    );
    expect(component.title()).toBe('Dezembro 2026');
    const times = [
      ...element.querySelectorAll<HTMLElement>(
        'full-calendar .schedule-calendar-slot',
      ),
    ].map((slot) => slot.dataset['time']);
    expect(times[0]).toBe('06:00:00');
    expect(times.at(-1)).toBe('21:30:00');
    const shaded = element.querySelector<HTMLElement>(
      '.week-calendar .schedule-outside-working-hours',
    )!;
    expect(shaded).toBeTruthy();
    expect(getComputedStyle(shaded).pointerEvents).toBe('none');
    expect(getComputedStyle(shaded).backgroundColor).not.toBe(
      'rgba(0, 0, 0, 0)',
    );
    expect(shaded.classList.contains('schedule-calendar-slot')).toBeTrue();
    const shadedSlot = element.querySelector<HTMLElement>(
      '.schedule-calendar-slot[data-time="06:30:00"]',
    )!;
    const workingSlot = element.querySelector<HTMLElement>(
      '.schedule-calendar-slot[data-time="10:30:00"]',
    )!;
    expect(getComputedStyle(shadedSlot).borderTopWidth).toBe('1px');
    expect(getComputedStyle(shadedSlot).borderTopStyle).toBe(
      getComputedStyle(workingSlot).borderTopStyle,
    );
    expect(getComputedStyle(shadedSlot).borderTopColor).toBe(
      getComputedStyle(workingSlot).borderTopColor,
    );
    expect(getComputedStyle(shadedSlot).backgroundClip).toBe('padding-box');
    discardPeriodicTasks();
  }));

  it('shows the creator and details to everyone and permits editing only for the owner or administrators', fakeAsync(() => {
    for (const scenario of [
      { roles: [], creator: 7, allowed: false },
      { roles: [], creator: 42, allowed: true },
      { roles: ['ROLE_SCHEDULE_ADMIN'], creator: 7, allowed: true },
    ]) {
      fixture.destroy();
      authorities = scenario.roles;
      fixture = TestBed.createComponent(ScheduleComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      tick(100);
      fixture.detectChanges();
      const booking = {
        ...state().bookings[0],
        createdById: scenario.creator,
        createdByName: 'Maria da Silva',
        description: 'Observações da reunião',
        createdAt: '2026-12-20T10:00:00',
        recurrence: 'WEEKLY',
        occurrenceIndex: 3,
      };
      store.state.update((value: ScheduleState) => ({
        ...value,
        bookings: [booking],
      }));
      void component.viewBooking(booking);
      tick();
      fixture.detectChanges();
      const modal = fixture.nativeElement.querySelector(
        '.reservation-details-modal',
      ) as HTMLElement;
      expect(modal.textContent).toContain('Maria da Silva');
      expect(modal.textContent).toContain('Observações da reunião');
      expect(modal.textContent).toContain('Semanalmente');
      expect(!!modal.querySelector('.edit-reservation')).toBe(scenario.allowed);
      expect(component.modal()).toBe('details');
      component.editSelectedBooking();
      expect(component.modal()).toBe(scenario.allowed ? 'booking' : 'details');
      expect(component.calendarEvents()[0].editable).toBe(scenario.allowed);
    }
    discardPeriodicTasks();
  }));

  it('identifies repeated occurrences separately and offers single-occurrence or whole-series deletion', fakeAsync(() => {
    const first = {
      ...state().bookings[0],
      recurrence: 'DAILY',
      occurrenceIndex: 0,
      canEdit: true,
    };
    const second = {
      ...first,
      occurrenceIndex: 1,
      start: '2026-12-23T08:00:00',
      end: '2026-12-23T09:00:00',
    };
    store.state.update((value: ScheduleState) => ({
      ...value,
      bookings: [first, second],
    }));
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    expect(component.calendarEvents().map((event: any) => event.id)).toEqual([
      '101',
      '101:1',
    ]);
    component.options.eventClick({ event: { id: '101:1' } });
    tick();
    fixture.detectChanges();
    expect(component.selectedBooking().occurrenceIndex).toBe(1);
    component.editSelectedBooking();
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector(
      '#booking-recurrence',
    ) as HTMLSelectElement;
    expect(
      [...select.options].map((option) => option.textContent?.trim()),
    ).toEqual(['Nenhum', 'Diariamente', 'Semanalmente', 'Mensalmente']);
    const deleteButton = fixture.nativeElement.querySelector(
      '.booking-modal c-modal-footer .btn-outline-danger',
    ) as HTMLButtonElement;
    deleteButton.click();
    tick();
    fixture.detectChanges();
    expect(store.deleteBooking).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Somente esta ocorrência',
    );
    expect(fixture.nativeElement.textContent).toContain('Toda a repetição');
    tick();
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('#delete-series') as HTMLInputElement
    ).click();
    tick();
    fixture.detectChanges();
    expect(component.deleteScope).toBe('ALL');
    deleteButton.click();
    tick();
    expect(store.deleteBooking).toHaveBeenCalledWith(
      jasmine.objectContaining({ id: 101, occurrenceIndex: 1 }),
      true,
    );
    discardPeriodicTasks();
  }));

  it('does not allow stale detail responses or server-denied permissions to open the editor', fakeAsync(() => {
    let resolve!: (booking: any) => void;
    store.getBooking.and.returnValue(new Promise((done) => (resolve = done)));
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    void component.viewBooking(state().bookings[0]);
    component.closeModal();
    resolve({ ...state().bookings[0], canEdit: true });
    tick();
    expect(component.modal()).toBeNull();
    store.getBooking.and.resolveTo({ ...state().bookings[0], canEdit: false });
    void component.viewBooking(state().bookings[0]);
    tick();
    component.editSelectedBooking();
    expect(component.modal()).toBe('details');
    discardPeriodicTasks();
  }));

  it('refreshes shared reservations on focus and periodically without interrupting an open form', fakeAsync(() => {
    fixture.destroy();
    fixture = TestBed.createComponent(ScheduleComponent);
    component = fixture.componentInstance;
    spyOnProperty(document, 'visibilityState', 'get').and.returnValue(
      'visible',
    );
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    store.load.calls.reset();
    window.dispatchEvent(new Event('focus'));
    tick();
    expect(store.load).toHaveBeenCalledTimes(1);
    tick(30000);
    expect(store.load).toHaveBeenCalledTimes(2);
    component.openBooking();
    component.draft.title = 'Rascunho em andamento';
    tick(30000);
    window.dispatchEvent(new Event('focus'));
    tick();
    expect(store.load).toHaveBeenCalledTimes(2);
    expect(component.draft.title).toBe('Rascunho em andamento');
    discardPeriodicTasks();
  }));

  it('requires explicit confirmation before deleting a reservation', async () => {
    component.openBooking(state().bookings[0]);
    await component.remove();
    expect(store.deleteBooking).not.toHaveBeenCalled();
    await component.remove();
    expect(store.deleteBooking).toHaveBeenCalledWith(
      jasmine.objectContaining({ id: 101, version: 0 }),
    );
  });
});
