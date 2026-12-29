import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { DatePickerModule, DateRangePickerModule, MultiSelectModule, TimePickerModule } from '@coreui/angular-pro';
import { ContainerComponent, CardComponent, CardBodyComponent, ButtonDirective, ModalModule, Tabs2Module, FormControlDirective, FormSelectDirective, ButtonCloseDirective, TooltipDirective } from '@coreui/angular';
import { FullCalendarComponent, FullCalendarModule, CalendarOptions, EventInput } from '@fullcalendar/angular';
import breezy from '@fullcalendar/angular/themes/breezy';
import dayGrid from '@fullcalendar/angular/daygrid';
import timeGrid from '@fullcalendar/angular/timegrid';
import list from '@fullcalendar/angular/list';
import interaction from '@fullcalendar/angular/interaction';
import ptBr from '@fullcalendar/angular/locales/pt-br';
import { ScheduleService } from '../../../services/schedule.service';
import { UserService } from '../../../services/user.service';
import { ToastrService } from '../../../services/toast.service';
import { ScheduleStickyHeaderDirective } from '../../../directive/schedule-sticky-header.directive';
import { ScheduleTimelineComponent } from '../../../../components/table/schedule-timeline/schedule-timeline.component';
import { ScheduleColorPickerComponent } from '../../../../components/forms/schedule-color-picker/schedule-color-picker.component';
import { ChecklistIconComponent, ChecklistIconName } from '../../../../components/icons/checklist-icon/checklist-icon.component';
import { ScheduleBooking, ScheduleFilter, ScheduleGroup, ScheduleKind, ScheduleResource, ScheduleSettings, DEFAULT_SCHEDULE_SETTINGS, ScheduleRecurrence } from '../../../interface/schedule.interface';
import { addDays, bookingError, bookingTooltip, localDate, scheduleDate, weekStart, suggestedAssetColor, isBrazilianNationalHoliday, withinBusinessHours, scheduleWorkingHours, bookingKey } from '../../../shared/schedule-utils';

type View = 'dayGridMonth' | 'timeGridWeek' | 'listMonth' | 'timeline';
type SettingsTime = 'openingTime' | 'closingTime' | 'workStartTime' | 'workEndTime';
type ResourceAction = {
  target: 'group' | 'resource';
  operation: 'edit' | 'delete';
  id: number;
  name: string;
  kind: ScheduleKind;
};

@Component({
  selector: 'app-schedule',
  imports: [
    NgTemplateOutlet,
    FormsModule,
    DatePickerModule,
    DateRangePickerModule,
    MultiSelectModule,
    TimePickerModule,
    ContainerComponent,
    CardComponent,
    CardBodyComponent,
    ButtonDirective,
    ModalModule,
    Tabs2Module,
    ChecklistIconComponent,
    ScheduleTimelineComponent,
    FormControlDirective,
    FormSelectDirective,
    ButtonCloseDirective,
    FullCalendarModule,
    ScheduleStickyHeaderDirective,
    TooltipDirective,
    ScheduleColorPickerComponent,
  ],
  templateUrl: './schedule.component.html',
  styleUrl: './schedule.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleComponent {
  private readonly document = inject(DOCUMENT);
  private readonly toast = inject(ToastrService);
  protected readonly store = inject(ScheduleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly currentUser = inject(UserService).getCurrentUser();
  protected readonly canManageResources = this.currentUser?.roles.some((role) => ['ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN'].includes(role.authority)) ?? false;
  @ViewChild('calendar') private calendar?: FullCalendarComponent;
  @ViewChild('hoursForm') protected hoursForm?: NgForm;
  protected readonly filter = signal<ScheduleFilter>('ALL');
  protected readonly view = signal<View>('dayGridMonth');
  protected readonly anchor = signal(new Date());
  protected readonly now = signal(new Date());
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modal = signal<'booking' | 'resources' | 'details' | null>(null);
  protected readonly selectedBooking = signal<ScheduleBooking | null>(null);
  protected readonly detailsLoading = signal(false);
  private detailsRequest = 0;
  protected deleteScope: 'ONE' | 'ALL' = 'ONE';
  protected readonly repetitions: { id: ScheduleRecurrence; label: string }[] = [
    { id: 'NONE', label: 'Nenhum' },
    { id: 'DAILY', label: 'Diariamente' },
    { id: 'WEEKLY', label: 'Semanalmente' },
    { id: 'MONTHLY', label: 'Mensalmente' },
  ];
  protected readonly views: { id: View; label: string }[] = [
    { id: 'dayGridMonth', label: 'Mês' },
    { id: 'timeGridWeek', label: 'Semana' },
    { id: 'listMonth', label: 'Lista' },
    { id: 'timeline', label: 'Timeline' },
  ];
  protected readonly filters: {
    id: ScheduleFilter;
    label: string;
    icon: ChecklistIconName;
    description: string;
  }[] = [
    {
      id: 'ALL',
      label: 'Todos',
      icon: 'clock',
      description: 'Reuniões e ativos',
    },
    {
      id: 'MEETING',
      label: 'Reunião',
      icon: 'users',
      description: 'Salas e locais',
    },
    {
      id: 'ASSET',
      label: 'Ativos',
      icon: 'package',
      description: 'Equipamentos compartilhados',
    },
  ];
  protected draft: ScheduleBooking = this.newDraft();
  protected kind: ScheduleKind = 'MEETING';
  protected resourceTab: ScheduleKind | 'HOURS' = 'MEETING';
  protected readonly bookingKind = signal<ScheduleKind>('MEETING');
  protected readonly bookingGroups = computed(() => {
    const state = this.store.state();
    return state.groups
      .filter((group) => group.kind === this.bookingKind())
      .map((group) => ({
        ...group,
        resources: state.resources.filter(
          (resource) => resource.groupId === group.id,
        ),
      }))
      .filter((group) => group.resources.length);
  });
  private readonly bookingDates: Partial<Record<'start' | 'end', { value: string; date: Date | null }>> = {};
  protected readonly bookingRangePlaceholders = ['Data de início', 'Data de término'];
  protected readonly quarterHourMinutes = (minute: number): boolean => minute % 15 === 0;
  protected readonly businessHours = computed(() => {
    const settings = this.store.state().settings ?? DEFAULT_SCHEDULE_SETTINGS;
    return { ...settings, ...scheduleWorkingHours(settings) };
  },
  {
    equal: (a, b) =>
      a.openingTime === b.openingTime &&
      a.closingTime === b.closingTime &&
      a.version === b.version &&
      a.workStartTime === b.workStartTime &&
      a.workEndTime === b.workEndTime,
  });
  protected hoursDraft: ScheduleSettings = { ...DEFAULT_SCHEDULE_SETTINGS };
  private readonly hoursDates: Partial<Record<SettingsTime, { value: string; date: Date | null }>> = {};
  protected readonly bookingStartHours = (hour: number): boolean =>
    (hour + 1) * 60 > this.clockMinutes(this.businessHours().openingTime) &&
    hour * 60 < this.clockMinutes(this.businessHours().closingTime);
  protected readonly bookingEndHours = (hour: number): boolean =>
    (hour + 1) * 60 > this.clockMinutes(this.businessHours().openingTime) &&
    hour * 60 <= this.clockMinutes(this.businessHours().closingTime);
  protected groupName = '';
  protected groupColor = '#7953bd';
  protected readonly resourceAction = signal<ResourceAction | null>(null);
  protected readonly resourceActionError = signal('');
  protected actionDraft: {
    name: string;
    color: string;
    groupId: number | null;
    patrimony: string;
  } = {
    name: '',
    color: '#7953bd',
    groupId: null,
    patrimony: '',
  };
  protected readonly resourceActionTitle = computed(() => {
    const action = this.resourceAction();
    if (!action) return '';
    const label = action.target === 'group'
      ? action.kind === 'ASSET' ? 'tipo de ativo' : 'local'
      : action.kind === 'ASSET' ? 'ativo' : 'sala de reunião';
    return `${action.operation === 'edit' ? 'Editar' : 'Excluir'} ${label}`;
  });
  protected readonly actionGroups = computed(() =>
    this.store.state().groups.filter((group) => group.kind === this.resourceAction()?.kind),
  );
  protected readonly deleteBlocked = computed(() => {
    const action = this.resourceAction();
    if (
      action?.target !== 'group' ||
      !this.store.state().resources.some((resource) => resource.groupId === action.id)
    ) return '';
    return action.kind === 'ASSET'
      ? 'Este tipo possui ativos vinculados e não pode ser excluído.'
      : 'Este local possui salas vinculadas e não pode ser excluído.';
  });
  protected readonly hoveredBooking = signal<{
    id: number;
    occurrenceIndex: number;
    reference: { elementRef: ElementRef<HTMLElement> };
  } | null>(null);
  protected readonly tooltipText = computed(() => {
    const booking = this.store.state().bookings.find(
      (item) => item.id === this.hoveredBooking()?.id &&
      (item.occurrenceIndex ?? 0) === this.hoveredBooking()?.occurrenceIndex
    );
    return booking ? bookingTooltip(booking) : '';
  });
  protected resourceDraft: {
    name: string;
    groupId: number | null;
    patrimony: string;
  } = {
    name: '',
    groupId: null,
    patrimony: '',
  };
  protected deleteConfirmation = false;
  private loadVersion = 0;
  private range = { start: '', end: '' };
  protected readonly week = computed(() => weekStart(this.anchor()));
  protected readonly resources = computed(() => {
    const state = this.store.state();
    return state.resources.filter((r) => {
      const group = state.groups.find((g) => g.id === r.groupId);
      return this.filter() === 'ALL' || group?.kind === this.filter();
    });
  });
  protected readonly groups = computed(() =>
    this.store
      .state()
      .groups.filter((g) => this.filter() === 'ALL' || g.kind === this.filter())
      .map((g) => ({ ...g, resources: this.resources().filter((r) => r.groupId === g.id) }))
      .filter((g) => g.resources.length)
  );
  protected readonly bookings = computed(() => {
    const ids = new Set(this.resources().map((r) => r.id));
    return this.store.state().bookings.filter((b) => b.resourceId !== null && ids.has(b.resourceId));
  });
  protected readonly calendarEvents = computed<EventInput[]>(() =>
    this.bookings().map((b) => ({
      id: bookingKey(b),
      title: `${b.title} · ${this.resourceLabel(b.resourceId)}`,
      start: b.start,
      end: b.end,
      allDay: b.allDay,
      display: this.view() === 'dayGridMonth' ? 'block' : 'auto',
      editable: this.canEditBooking(b),
      color: this.resourceColor(b.resourceId),
      class: [
        this.resourceKind(b.resourceId) === 'ASSET' ? 'schedule-asset' : 'schedule-meeting',
        b.allDay ? 'schedule-all-day' : 'schedule-timed',
        ...(this.ongoing(b) ? ['schedule-ongoing'] : [])
      ].join(' ')
    })),
  );
  protected readonly title = computed(() => {
    const month = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(this.anchor());
    const monthLabel = month.charAt(0).toUpperCase() + month.slice(1);
    if (['dayGridMonth', 'timeGridWeek', 'listMonth'].includes(this.view())) return `${monthLabel} ${this.anchor().getFullYear()}`;
    return `${this.anchor().getDate()} de ${monthLabel} de ${this.anchor().getFullYear()}`;
  });
  protected readonly options: CalendarOptions = {
    plugins: [breezy, dayGrid, timeGrid, list, interaction],
    initialView: 'dayGridMonth',
    locale: ptBr,
    firstDay: 0,
    headerToolbar: false,
    weekNumbers: false,
    nowIndicator: true,
    editable: true,
    selectable: true,
    eventResizableFromStart: true,
    forceEventDuration: true,
    dayMaxEvents: 3,
    height: 'auto',
    tableHeaderSticky: false,
    tableHeaderClass: 'schedule-calendar-header',
    tableBodyClass: 'schedule-calendar-body',
    dayRowClass: 'schedule-calendar-week',
    eventTitleClass: 'schedule-event-title',
    eventTimeClass: 'schedule-event-time',
    slotLaneClass: 'schedule-calendar-slot',
    slotMinTime: '06:00:00',
    slotMaxTime: '22:00:00',
    slotDuration: '00:30:00',
    snapDuration: '00:30:00',
    dayCellClass: (info) => (info.isOther ? 'schedule-other-month' : ''),
    eventDidMount: (info) => this.setBookingTooltip(info.el, info.event.id),
    eventMouseEnter: (info) => this.showBookingTooltip(info.el, info.event.id),
    eventMouseLeave: () => this.hoveredBooking.set(null),
    eventDragStart: () => this.hoveredBooking.set(null),
    eventResizeStart: () => this.hoveredBooking.set(null),
    eventWillUnmount: (info) => {
      if (this.hoveredBooking()?.reference.elementRef.nativeElement === info.el) this.hoveredBooking.set(null);
    },
    viewDidMount: (info) => info.el.classList.add('schedule-calendar-view'),
    scrollTime: '07:00:00',
    slotHeaderFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    views: {
      dayGridMonth: {
        eventDisplay: 'block',
        dayCellTopContent: (info) => {
          const number = this.document.createElement('span');
          number.className = 'schedule-day-label';
          number.textContent = info.text;
          if (info.date.getDay() === 0 || isBrazilianNationalHoliday(info.date)) number.style.color = info.isToday
            ? '#ffd1d8'
            : 'var(--schedule-date-danger, #d32f2f)';
          return { domNodes: [number] };
        },
        dayCellTopInnerClass: (info) =>
          [
            'schedule-day-number',
            ...(info.isToday ? ['schedule-today'] : []),
            ...(info.date.getDay() === 0 ||
            isBrazilianNationalHoliday(info.date) ? ['schedule-red-day'] : [])
          ].join(' '),
        listItemEventBeforeClass: 'schedule-event-dot',
        dayHeaderContent: (info) => ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][info.date.getDay()],
      },
      timeGridWeek: {
        dayHeaderContent: (info) => {
          const header = this.document.createElement('span');
          header.className = 'schedule-week-day-heading';
          const weekday = this.document.createElement('span');
          weekday.textContent = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb',][info.date.getDay()];
          const number = this.document.createElement('strong');
          number.className = `schedule-week-day-number${info.isToday ? ' schedule-week-day-today' : ''}`;
          number.textContent = String(info.date.getDate());
          header.append(weekday, number);
          return { domNodes: [header] };
        },
      },
      listMonth: {
        listDayHeaderContent: (info) => {
          const text = this.document.createElement('span');
          text.className = 'schedule-list-day-label';
          const parts = info.text.split(/(-feira)/i);
          for (const part of parts) {
            const span = this.document.createElement('span');
            span.textContent = part;
            if (/^-feira$/i.test(part)) span.className = 'schedule-weekday-suffix';
            text.append(span);
          }
          return { domNodes: [text] };
        },
      },
    },
    dateClick: (info) => this.openBooking(undefined, info.dateStr, undefined, this.view() === 'timeGridWeek' && info.allDay),
    selectAllow: (info) => info.allDay || withinBusinessHours(info.startStr, info.endStr, this.businessHours()),
    eventAllow: (info, event) => {
      return (!event || this.canEditBooking(this.calendarBooking(event.id))) &&
        (info.allDay || withinBusinessHours(info.startStr, info.endStr, this.businessHours()))
    },
    select: (info) => {
      const singleDay = info.allDay && localDate(addDays(scheduleDate(info.startStr), 1)) === info.endStr.slice(0, 10);
      let end = info.endStr;
      if (
        !info.allDay &&
        this.view() === 'timeGridWeek' &&
        new Date(end).getTime() - new Date(info.startStr).getTime() < 30 * 60000
      ) end = this.defaultEnd(info.startStr, 30);
      this.openBooking(undefined, info.startStr, end, info.allDay && (this.view() === 'timeGridWeek' || !singleDay));
    },
    eventClick: (info) => {
      const booking = this.calendarBooking(info.event.id);
      if (booking) void this.viewBooking(booking);
    },
    eventChange: (info) => {
      const previous = this.calendarBooking(info.event.id);
      if (previous) void this.moveBooking(
        {
          ...previous,
          start: info.event.startStr,
          end: info.event.endStr,
          allDay: info.event.allDay,
        },
        info.revert,
      );
    },
    datesSet: (info) => { void this.load(info.startStr, info.endStr) },
  };

  protected readonly calendarOptions = computed<CalendarOptions>(() => ({
    ...this.options,
    initialView: this.view() === 'timeline' ? 'dayGridMonth' : this.view(),
    initialDate: this.anchor(),
    slotMinTime: this.businessHours().openingTime.slice(0, 5) + ':00',
    slotMaxTime: this.businessHours().closingTime.slice(0, 5) + ':00',
    scrollTime: this.businessHours().openingTime.slice(0, 5) + ':00',
    slotLaneClass: (info) => {
      const start = info.time ? info.time.milliseconds / 60000 : NaN;
      const opening = this.clockMinutes(this.businessHours().workStartTime);
      const closing = this.clockMinutes(this.businessHours().workEndTime);
      const classes = ['schedule-calendar-slot'];
      if (start + 30 <= opening || start >= closing) classes.push('schedule-outside-working-hours');
      else if (start < opening) classes.push('schedule-before-working-hours');
      else if (start + 30 > closing) classes.push('schedule-after-working-hours');
      return classes.join(' ');
    },
  }));

  constructor() {
    const refresh = () => {
      if (!this.modal() && !this.saving() && !this.loading() && this.document.visibilityState === 'visible') void this.load();
    };
    const timer = setInterval(() => {
      this.now.set(new Date());
      refresh();
    }, 30000);
    this.document.defaultView?.addEventListener('focus', refresh);
    this.destroyRef.onDestroy(() => {
      ++this.detailsRequest;
      clearInterval(timer);
      this.document.defaultView?.removeEventListener('focus', refresh);
    });
  }

  private calendarBooking(id: string): ScheduleBooking | undefined {
    return this.store.state().bookings.find((booking) => bookingKey(booking) === id);
  }

  protected canEditBooking(booking: ScheduleBooking | null | undefined): boolean {
    if (!booking) return false;
    return ( booking.canEdit ?? (this.canManageResources || (booking.createdById != null && booking.createdById === this.currentUser?.id)));
  }

  protected async viewBooking(booking: ScheduleBooking): Promise<void> {
    if (this.saving()) return;
    const request = ++this.detailsRequest;
    this.hoveredBooking.set(null);
    this.error.set('');
    this.selectedBooking.set({ ...booking });
    this.modal.set('details');
    this.detailsLoading.set(true);
    try {
      const fresh = await this.store.getBooking(booking);
      if (request === this.detailsRequest && this.modal() === 'details') this.selectedBooking.set(fresh);
    } catch (error) {
      if (request === this.detailsRequest && this.modal() === 'details') this.showError(error);
    } finally {
      if (request === this.detailsRequest) this.detailsLoading.set(false);
    }
  }

  protected editSelectedBooking(): void {
    const booking = this.selectedBooking();
    if (
      booking &&
      this.canEditBooking(booking) &&
      !this.detailsLoading() &&
      !this.error()
    ) this.openBooking(booking);
  }

  protected repetitionLabel(booking: ScheduleBooking): string {
    return (this.repetitions.find((item) => item.id === (booking.recurrence ?? 'NONE'))?.label ?? 'Nenhum');
  }

  protected bookingDateLabel(value: string | null | undefined, timed = true): string {
    if (!value) return 'Não informado';
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      ...(timed ? { timeStyle: 'short' as const } : {}),
    }).format(scheduleDate(value));
  }

  protected bookingEndLabel(booking: ScheduleBooking): string {
    return this.bookingDateLabel(
      booking.allDay ? localDate(addDays(scheduleDate(booking.end), -1)) : booking.end,
      !booking.allDay,
    );
  }

  private setBookingTooltip(element: HTMLElement, id: string): void {
    const booking = this.calendarBooking(id);
    if (this.view() === 'dayGridMonth') element.removeAttribute('title');
    else if (booking) element.title = bookingTooltip(booking);
  }

  private showBookingTooltip(element: HTMLElement, id: string): void {
    if (this.view() !== 'dayGridMonth') {
      this.setBookingTooltip(element, id);
      return;
    }
    if (this.modal() || this.loading()) return;
    element.removeAttribute('title');
    const booking = this.calendarBooking(id);
    if (booking?.id != null)
      this.hoveredBooking.set({
        id: booking.id,
        occurrenceIndex: booking.occurrenceIndex ?? 0,
        reference: { elementRef: new ElementRef(element) },
      });
  }

  protected timelineHover(value: { booking: ScheduleBooking; element: HTMLElement } | null): void {
    if (!value || value.booking.id == null || this.modal() || this.loading() || this.saving()) {
      this.hoveredBooking.set(null);
      return;
    }
    this.hoveredBooking.set({ id: value.booking.id, occurrenceIndex: value.booking.occurrenceIndex ?? 0, reference: { elementRef: new ElementRef(value.element) } });
  }

  protected async load(start = this.range.start, end = this.range.end): Promise<void> {
    if (!start || !end) return;
    this.range = { start, end };
    this.hoveredBooking.set(null);
    const version = ++this.loadVersion;
    this.loading.set(true);
    this.error.set('');
    try {
      await this.store.load(start.slice(0, 10) + 'T00:00:00', end.slice(0, 10) + 'T00:00:00');
    } catch (error) {
      if (version === this.loadVersion) this.showError(error);
    } finally {
      if (version === this.loadVersion) this.loading.set(false);
    }
  }

  protected setFilter(filter: ScheduleFilter): void {
    this.filter.set(filter);
  }

  protected setView(view: View): void {
    if (this.view() === view) return;
    this.hoveredBooking.set(null);
    const api = this.calendar?.getApi();
    const date = new Date();
    this.anchor.set(date);
    this.view.set(view);
    if (view === 'timeline') void this.loadTimeline();
    else api?.changeView(view, date);
  }

  protected navigate(direction: number): void {
    if (this.view() === 'timeline') {
      this.anchor.set(direction === 0 ? new Date() : addDays(this.anchor(), direction));
      void this.loadTimeline();
    } else {
      const api = this.calendar?.getApi();
      if (direction === 0) api?.today();
      else if (direction < 0) api?.prev();
      else api?.next();
      this.anchor.set(api?.getDate() ?? new Date());
    }
  }

  private loadTimeline(): Promise<void> {
    return this.load(
      localDate(this.anchor()),
      localDate(addDays(this.anchor(), 1)),
    );
  }

  protected resourceLabel(id: number | null): string {
    const r = this.store.state().resources.find((r) => r.id === id);
    return r ? `${r.name}${r.patrimony ? ' #' + r.patrimony : ''}` : '';
  }

  protected resourceKind(id: number | null): ScheduleKind | undefined {
    const resource = this.store.state().resources.find((r) => r.id === id);
    return this.store.state().groups.find((g) => g.id === resource?.groupId)?.kind;
  }

  protected resourceColor(id: number | null): string {
    const resource = this.store.state().resources.find((item) => item.id === id);
    const group = this.store.state().groups.find((item) => item.id === resource?.groupId);
    return group?.color ?? (group?.kind === 'ASSET' ? '#7953bd' : '#2878bf');
  }

  protected ongoing(b: ScheduleBooking): boolean {
    return new Date(b.start) <= this.now() && new Date(b.end) > this.now();
  }

  protected reserveSlot(day: Date, resourceId: number, end?: Date): void {
    const start = `${localDate(day)}T${String(day.getHours()).padStart(2, '0')}:${String(day.getMinutes()).padStart(2, '0')}`;
    const finish = end
      ? `${localDate(end)}T${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
      : undefined;
    this.openBooking(undefined, start, finish, false, resourceId);
  }

  protected openBooking(booking?: ScheduleBooking, start?: string, end?: string, allDay?: boolean, resourceId?: number): void {
    if (this.saving()) return;
    if (booking && !this.canEditBooking(booking)) return;
    this.hoveredBooking.set(null);
    this.error.set('');
    this.deleteConfirmation = false;
    this.deleteScope = 'ONE';
    this.draft = booking ? { ...booking, description: booking.description ?? '' } : this.newDraft(start, end, allDay, resourceId);
    const resource = this.store.state().resources.find((item) => item.id === this.draft.resourceId);
    this.bookingKind.set(this.store.state().groups.find((group) => group.id === resource?.groupId)?.kind ?? 'MEETING');
    // The form presents an inclusive last day; the API and FullCalendar use an exclusive end.
    if (this.draft.allDay) {
      this.draft.start = this.draft.start.slice(0, 10);
      this.draft.end = localDate(addDays(scheduleDate(this.draft.end), -1));
    } else if (this.draft.start && this.draft.end) {
      this.draft.start = this.draft.start.slice(0, 16);
      const endTime = this.draft.end.slice(11, 16);
      this.draft.end = endTime ? `${this.draft.start.slice(0, 10)}T${endTime}` : this.draft.start.slice(0, 10);
    }
    this.modal.set('booking');
  }

  protected changeBookingKind(key: string | number | undefined): void {
    if (this.saving() || (key !== 'MEETING' && key !== 'ASSET') || key === this.bookingKind()) return;
    this.bookingKind.set(key);
    this.draft.resourceId = null;
    this.error.set('');
  }

  protected selectBookingResource(value: number | number[] | null): void {
    const id = Array.isArray(value) ? value[0] : value;
    this.draft.resourceId = this.bookingGroups().some((group) => group.resources.some((resource) => resource.id === id)) ? (id ?? null) : null;
  }

  protected bookingDate(field: 'start' | 'end'): Date | null {
    const value = this.draft[field];
    const cached = this.bookingDates[field];
    if (cached?.value === value) return cached.date;
    const date = value ? scheduleDate(value) : null;
    this.bookingDates[field] = { value, date };
    return date;
  }

  protected setBookingDate(field: 'start' | 'end', date: Date | null): void {
    if (!date || !Number.isFinite(date.getTime())) {
      this.draft[field] = '';
      return;
    }
    const time = this.draft[field].slice(11, 16);
    this.draft[field] = this.draft.allDay || !time ? localDate(date) : `${localDate(date)}T${time}`;
  }

  protected setBookingDay(date: Date | null): void {
    this.setBookingDate('start', date);
    this.setBookingDate('end', date);
  }

  protected setBookingTime(field: 'start' | 'end',time: Date | undefined): void {
    const date = this.draft.start.slice(0, 10);
    this.draft[field] =
      time && Number.isFinite(time.getTime()) &&
      date ? `${date}T${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}` : date;
    if (
      field === 'start' &&
      !this.draft.allDay &&
      this.draft.end.length < 16 &&
      time &&
      Number.isFinite(time.getTime()) &&
      date &&
      this.clockMinutes(this.draft.start.slice(11, 16)) < this.clockMinutes(this.businessHours().closingTime)
    ) this.draft.end = this.defaultEnd(this.draft.start);
  }

  protected toggleAllDay(): void {
    if (this.draft.allDay) {
      this.draft.start = this.draft.start.slice(0, 10);
      this.draft.end = this.draft.end.slice(0, 10);
    } else {
      const day = this.draft.start.slice(0, 10);
      this.draft.start = day;
      this.draft.end = day;
    }
  }

  protected async save(): Promise<void> {
    if (this.draft.version !== undefined && !this.canEditBooking(this.draft)) return;
    const draft = { ...this.draft };
    if (!draft.allDay && (draft.start.length < 16 || draft.end.length < 16)) {
      this.error.set('Informe as datas e os horários da reserva.');
      return;
    }
    if (!draft.allDay && draft.start.slice(0, 10) !== draft.end.slice(0, 10)) {
      this.error.set('Reservas com horário devem começar e terminar no mesmo dia.');
      return;
    }
    if (draft.allDay) {
      draft.start += 'T00:00:00';
      draft.end = localDate(addDays(new Date(draft.end + 'T00:00:00'), 1)) + 'T00:00:00';
    }
    const error = bookingError(draft, this.store.state().bookings, this.businessHours());
    if (error) {
      this.error.set(error);
      return;
    }
    await this.mutate(async () => {
      await this.store.saveBooking(draft);
      await this.load();
    }, true);
  }

  protected async moveBooking(booking: ScheduleBooking, revert: () => void): Promise<void> {
    if (this.saving() || !this.canEditBooking(booking)) {
      revert();
      return;
    }
    const error = bookingError(booking, this.store.state().bookings, this.businessHours());
    if (error) {
      revert();
      this.error.set('');
      this.toast.warning(error);
      return;
    }
    this.saving.set(true);
    try {
      await this.store.saveBooking(booking);
      await this.load();
      this.error.set('');
    } catch (error) {
      revert();
      this.error.set('');
      this.toast.error(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(): Promise<void> {
    if (!this.canEditBooking(this.draft)) return;
    if (!this.deleteConfirmation) {
      this.deleteConfirmation = true;
      return;
    }
    await this.mutate(async () => {
      if (this.draft.recurrence && this.draft.recurrence !== 'NONE') await this.store.deleteBooking(this.draft, this.deleteScope === 'ALL');
      else await this.store.deleteBooking(this.draft);
      await this.load();
    }, true);
  }

  protected openResources(): void {
    if (!this.canManageResources || this.saving()) return;
    this.error.set('');
    this.groupName = '';
    this.hoursDraft = { ...this.businessHours() };
    this.groupColor = suggestedAssetColor(this.store.state().groups);
    this.hoveredBooking.set(null);
    this.modal.set('resources');
  }

  protected settingsDate(field: SettingsTime): Date | null {
    const value = (this.hoursDraft[field] ?? '').slice(0, 5);
    const cached = this.hoursDates[field];
    if (cached?.value === value) return cached.date;
    const date = value ? new Date(2000, 0, 1, Number(value.slice(0, 2)), Number(value.slice(3, 5))) : null;
    this.hoursDates[field] = { value, date };
    return date;
  }

  protected setSettingsTime(field: SettingsTime, date: Date | undefined): void {
    this.hoursDraft[field] = date &&
    Number.isFinite(date.getTime()) ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` : '';
  }

  protected async saveBusinessHours(): Promise<void> {
    if (!this.canManageResources || this.saving()) return;
    if (
      !/^\d{2}:\d{2}/.test(this.hoursDraft.openingTime) ||
      !/^\d{2}:\d{2}/.test(this.hoursDraft.closingTime) ||
      this.clockMinutes(this.hoursDraft.openingTime) >= this.clockMinutes(this.hoursDraft.closingTime)
    ) {
      this.error.set('Informe um horário de atendimento válido, com término após o início.');
      return;
    }
    const workStart = this.hoursDraft.workStartTime ?? '', workEnd = this.hoursDraft.workEndTime ?? '';
    if (
      !workStart ||
      !workEnd ||
      this.clockMinutes(workStart) >= this.clockMinutes(workEnd) ||
      this.clockMinutes(workStart) < this.clockMinutes(this.hoursDraft.openingTime) ||
      this.clockMinutes(workEnd) > this.clockMinutes(this.hoursDraft.closingTime)
    ) {
      this.error.set('Informe um expediente válido dentro do horário de atendimento, com término após o início.');
      return;
    }
    await this.mutate(async () => {
      await this.store.saveSettings({ ...this.hoursDraft });
      this.hoursDraft = { ...this.businessHours() };
      this.toast.success('Horários salvos com sucesso.');
    });
  }

  protected changeKind(kind: string | number | undefined): void {
    if (this.saving() || (kind !== 'MEETING' && kind !== 'ASSET') || kind === this.kind) return;
    this.kind = kind;
    this.resourceTab = kind;
    this.groupName = '';
    this.groupColor = suggestedAssetColor(this.store.state().groups);
    this.resourceDraft = { name: '', groupId: null, patrimony: '' };
    this.error.set('');
  }

  protected changeResourceTab(tab: string | number | undefined): void {
    if (this.saving() || (tab !== 'HOURS' && tab !== 'MEETING' && tab !== 'ASSET')) return;
    if (tab !== 'HOURS') this.changeKind(tab);
    this.resourceTab = tab;
    this.error.set('');
  }

  protected matchingGroups() {
    return this.store.state().groups.filter((g) => g.kind === this.kind);
  }

  protected configuredResources(): ScheduleResource[] {
    const groupIds = new Set(this.matchingGroups().map((group) => group.id));
    return this.store.state().resources.filter((resource) => groupIds.has(resource.groupId));
  }

  protected groupLabel(id: number): string {
    return (this.store.state().groups.find((group) => group.id === id)?.name ?? '');
  }

  protected resourceCount(groupId: number): number {
    return this.store.state().resources.filter((resource) => resource.groupId === groupId).length;
  }

  protected async addGroup(): Promise<void> {
    if (!this.canManageResources || !this.groupName.trim()) return;
    await this.mutate(async () => {
      await this.store.addGroup({
        name: this.groupName,
        kind: this.kind,
        ...(this.kind === 'ASSET' ? { color: this.groupColor } : {}),
      });
      this.groupName = '';
      this.groupColor = suggestedAssetColor(this.store.state().groups);
    });
  }

  protected async changeGroupColor(group: ScheduleGroup, color: string): Promise<void> {
    if (!this.canManageResources || this.saving() || group.kind !== 'ASSET') return;
    await this.mutate(() => this.store.updateGroupColor(group.id, color));
  }

  protected openGroupAction(group: ScheduleGroup, operation: 'edit' | 'delete'): void {
    if (!this.canManageResources || this.saving()) return;
    this.actionDraft = {
      name: group.name,
      color: group.color ?? '#2878bf',
      groupId: null,
      patrimony: '',
    };
    this.resourceActionError.set('');
    this.resourceAction.set({
      target: 'group',
      operation,
      id: group.id,
      name: group.name,
      kind: group.kind,
    });
  }

  protected openResourceAction(resource: ScheduleResource, operation: 'edit' | 'delete'): void {
    if (!this.canManageResources || this.saving()) return;
    const group = this.store.state().groups.find((item) => item.id === resource.groupId);
    if (!group) return;
    this.actionDraft = {
      name: resource.name,
      color: group.color ?? '#2878bf',
      groupId: resource.groupId,
      patrimony: resource.patrimony ?? '',
    };
    this.resourceActionError.set('');
    this.resourceAction.set({
      target: 'resource',
      operation,
      id: resource.id,
      name: this.resourceLabel(resource.id),
      kind: group.kind,
    });
  }

  protected onResourcesVisibleChange(visible: boolean): void {
    if (!visible && !this.resourceAction()) this.closeModal();
  }

  protected closeResourceAction(): void {
    if (this.saving()) return;
    this.resourceAction.set(null);
    this.resourceActionError.set('');
  }

  protected async confirmResourceAction(): Promise<void> {
    const action = this.resourceAction();
    if (!action || !this.canManageResources || this.saving()) return;
    if (action.operation === 'delete' && this.deleteBlocked()) return;
    if (
      action.operation === 'edit' &&
      (!this.actionDraft.name.trim() || (action.target === 'resource' && this.actionDraft.groupId === null))
    ) return;
    this.saving.set(true);
    this.resourceActionError.set('');
    try {
      if (action.target === 'group') {
        if (action.operation === 'delete') {
          await this.store.deleteGroup(action.id);
          if (this.resourceDraft.groupId === action.id) this.resourceDraft.groupId = null;
        } else
          await this.store.updateGroup(
            action.id,
            this.actionDraft.name,
            this.actionDraft.color,
          );
      } else if (action.operation === 'delete')
        await this.store.deleteResource(action.id);
      else
        await this.store.updateResource({
          id: action.id,
          name: this.actionDraft.name,
          groupId: this.actionDraft.groupId!,
          patrimony: this.actionDraft.patrimony,
        });
      this.resourceAction.set(null);
    } catch (error) {
      this.resourceActionError.set(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected async addResource(): Promise<void> {
    if (!this.canManageResources) return;
    const groupId = this.resourceDraft.groupId;
    if (groupId === null) {
      this.error.set('Selecione o agrupamento do recurso.');
      return;
    }
    await this.mutate(async () => {
      await this.store.addResource({ ...this.resourceDraft, groupId });
      this.resourceDraft = {
        name: '',
        groupId: this.resourceDraft.groupId,
        patrimony: '',
      };
    });
  }

  protected closeModal(): void {
    if (!this.saving()) {
      ++this.detailsRequest;
      this.detailsLoading.set(false);
      this.selectedBooking.set(null);
      this.modal.set(null);
      this.resourceAction.set(null);
      this.resourceActionError.set('');
      this.error.set('');
    }
  }

  private async mutate(action: () => Promise<void>, close = false): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      await action();
      if (close) this.modal.set(null);
    } catch (error) {
      this.showError(error);
    } finally {
      this.saving.set(false);
    }
  }

  private showError(error: unknown): void {
    this.error.set(this.errorMessage(error));
  }

  private errorMessage(error: unknown): string {
    const response = error as { error?: { error?: string; message?: string } };
    return (
      response.error?.error ||
      response.error?.message ||
      'Não foi possível concluir a operação. Tente novamente.'
    );
  }

  private clockMinutes(value: string): number {
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  }

  private defaultEnd(start: string, duration?: number): string {
    const date = scheduleDate(start);
    const minutes = date.getHours() * 60 + date.getMinutes();
    const length = duration ?? (this.view() === 'timeline' ? 15 : ['dayGridMonth', 'listMonth'].includes(this.view()) ? 60 : 30);
    const end = Math.min(minutes + length, this.clockMinutes(this.businessHours().closingTime));
    return `${localDate(date)}T${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  }

  private newDraft(start?: string, end?: string, allDay?: boolean, resourceId?: number): ScheduleBooking {
    if (start === undefined && end === undefined && allDay === undefined && resourceId === undefined) {
      return {
        id: null,
        title: '',
        description: '',
        resourceId: null,
        start: '',
        end: '',
        allDay: false,
      };
    }
    const begins = start ?? `${localDate(new Date())}T${this.businessHours().openingTime.slice(0, 5)}:00`;
    const fullDay = allDay ?? begins.length === 10;
    const finish = !fullDay && begins.length === 10 ? begins : (end ??
      (fullDay ? localDate(addDays(new Date(begins + 'T00:00:00'), 1)) : this.defaultEnd(begins)));
    return {
      id: null,
      title: '',
      description: '',
      resourceId: resourceId ?? this.store.state().resources.find(
        (resource) => this.filter() === 'ALL' || this.store.state().groups.some(
          (group) =>
            group.id === resource.groupId &&
            group.kind === this.filter()
        )
      )?.id ?? null,
      start: begins,
      end: finish,
      allDay: fullDay
    };
  }
}
