import {
  HostListener,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  ScheduleBooking,
  ScheduleFilter,
  ScheduleGroup,
  ScheduleResource,
  ScheduleSettings,
  DEFAULT_SCHEDULE_SETTINGS,
} from '../../../app/interface/schedule.interface';
import {
  addDays,
  bookingTooltip,
  bookingKey,
  localDate,
  scheduleDate,
  scheduleWorkingHours,
} from '../../../app/shared/schedule-utils';
import { StickyTableHeaderDirective } from '../../../app/directive/sticky-table-header.directive';

export interface ScheduleTimelineGroup extends ScheduleGroup {
  resources: ScheduleResource[];
}

@Component({
  selector: 'app-schedule-timeline',
  imports: [DatePipe, StickyTableHeaderDirective],
  templateUrl: './schedule-timeline.component.html',
  styleUrl: './schedule-timeline.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleTimelineComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private positionedAtNow = false;
  protected readonly bookingTooltip = bookingTooltip;
  protected readonly bookingKey = bookingKey;
  readonly groups = input.required<ScheduleTimelineGroup[]>();
  readonly bookings = input.required<ScheduleBooking[]>();
  readonly day = input.required<Date>();
  readonly settings = input<ScheduleSettings>(DEFAULT_SCHEDULE_SETTINGS);
  readonly now = input.required<Date>();
  readonly filter = input<ScheduleFilter>('ALL');
  readonly openBooking = output<ScheduleBooking>();
  readonly hoverBooking = output<{ booking: ScheduleBooking; element: HTMLElement } | null>();
  readonly reserve = output<{ day: Date; end: Date; resourceId: number }>();
  readonly resizeBooking = output<{ booking: ScheduleBooking; finish: () => void }>();
  protected readonly collapsedGroups = signal(new Set<number>());
  protected readonly selection = signal<{
    resourceId: number;
    start: Date;
    end: Date;
  } | null>(null);
  private dragging = false;
  private resizeState: { booking: ScheduleBooking; x: number; width: number; start: Date; end: Date; mode: 'move' | 'resize-start' | 'resize-end' } | null = null;
  private suppressClick = false;
  protected readonly resizing = signal<{ booking: ScheduleBooking; start: Date; end: Date } | null>(null);

  protected startMove(event: PointerEvent, booking: ScheduleBooking): void {
    if (event.button !== 0 || booking.allDay || booking.canEdit === false) return;
    this.hoverBooking.emit(null);
    const lane = (event.currentTarget as HTMLElement).closest('.timeline-lane');
    if (!lane) return;
    this.resizeState = { booking, x: event.clientX, width: lane.getBoundingClientRect().width, start: scheduleDate(booking.start), end: scheduleDate(booking.end), mode: 'move' };
  }

  protected openEvent(booking: ScheduleBooking): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    this.openBooking.emit(booking);
  }

  protected displayStart(booking: ScheduleBooking): Date {
    return this.resizing() && bookingKey(this.resizing()!.booking) === bookingKey(booking) ? this.resizing()!.start : scheduleDate(booking.start);
  }

  protected displayEnd(booking: ScheduleBooking): Date {
    return this.resizing() && bookingKey(this.resizing()!.booking) === bookingKey(booking) ? this.resizing()!.end : scheduleDate(booking.end);
  }

  protected startResize(event: PointerEvent, booking: ScheduleBooking, edge: 'start' | 'end'): void {
    if (event.button !== 0 || booking.allDay || booking.canEdit === false) return;
    this.hoverBooking.emit(null);
    event.preventDefault();
    event.stopPropagation();
    const lane = (event.currentTarget as HTMLElement).closest('.timeline-lane');
    if (!lane) return;
    const end = scheduleDate(booking.end);
    const start = scheduleDate(booking.start);
    this.resizeState = { booking, x: event.clientX, width: lane.getBoundingClientRect().width, start, end, mode: edge === 'start' ? 'resize-start' : 'resize-end' };
    this.resizing.set({ booking, start, end });
  }

  @HostListener('document:pointermove', ['$event'])
  protected moveResize(event: PointerEvent): void {
    const state = this.resizeState;
    if (!state) return;
    const range = this.range();
    const delta = Math.round(((event.clientX - state.x) / state.width) * (range.end.getTime() - range.start.getTime()) / 900000) * 900000;
    if (state.mode === 'move' && Math.abs(event.clientX - state.x) < 3 && !this.resizing()) return;
    const adjusted = state.mode === 'move' ? Math.max(range.start.getTime() - state.start.getTime(), Math.min(delta, range.end.getTime() - state.end.getTime())) : delta;
    const start = new Date(state.mode === 'move' ? state.start.getTime() + adjusted : state.mode === 'resize-start' ? Math.max(range.start.getTime(), Math.min(state.end.getTime() - 900000, state.start.getTime() + adjusted)) : state.start.getTime());
    const end = new Date(state.mode === 'move' ? state.end.getTime() + adjusted : state.mode === 'resize-end' ? Math.min(range.end.getTime(), Math.max(state.start.getTime() + 900000, state.end.getTime() + adjusted)) : state.end.getTime());
    this.resizing.set({ booking: state.booking, start, end });
  }

  constructor() {
    effect(() => {
      const position = this.nowPosition();
      if (this.positionedAtNow || !this.groups().length || position < 0 || position >= 100) return;
      this.positionedAtNow = true;
      requestAnimationFrame(() => {
        const scroll = this.host.nativeElement.querySelector<HTMLElement>('.timeline-scroll');
        const line = scroll?.querySelector<HTMLElement>('.timeline-lane .now-line');
        if (!scroll || !line) {
          this.positionedAtNow = false;
          return;
        }
        const x = line.getBoundingClientRect().left - scroll.getBoundingClientRect().left + scroll.scrollLeft;
        scroll.scrollLeft = x - scroll.clientWidth / 2;
      });
    });
  }

  protected startSelection(
    event: PointerEvent,
    day: Date,
    resourceId: number,
  ): void {
    if (event.button !== 0) return;
    this.dragging = true;
    this.selection.set({ resourceId, start: day, end: day });
  }

  protected extendSelection(day: Date, resourceId: number): void {
    const current = this.selection();
    if (!this.dragging || !current || current.resourceId !== resourceId) return;
    this.selection.set({ ...current, end: day });
  }

  protected isSelected(resourceId: number, day: Date): boolean {
    const current = this.selection();
    if (!current || current.resourceId !== resourceId) return false;
    const start = Math.min(current.start.getTime(), current.end.getTime());
    const end =
      Math.max(current.start.getTime(), current.end.getTime()) + 900000;
    return day.getTime() >= start && day.getTime() < end;
  }

  protected slotEnd(day: Date): Date {
    return new Date(day.getTime() + 900000);
  }

  @HostListener('document:pointerup')
  protected finishSelection(): void {
    if (this.resizeState) {
      const state = this.resizeState;
      const preview = this.resizing();
      this.resizeState = null;
      if (preview && (preview.end.getTime() !== state.end.getTime() || preview.start.getTime() !== state.start.getTime())) {
        const format = (date: Date) => `${localDate(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:00`;
        this.suppressClick = state.mode === 'move';
        if (this.suppressClick) setTimeout(() => (this.suppressClick = false), 0);
        this.resizeBooking.emit({ booking: { ...state.booking, start: format(preview.start), end: format(preview.end) }, finish: () => this.resizing.set(null) });
      } else this.resizing.set(null);
      return;
    }
    if (!this.dragging) return;
    this.dragging = false;
    const current = this.selection();
    this.selection.set(null);
    if (!current) return;
    const start = new Date(
      Math.min(current.start.getTime(), current.end.getTime()),
    );
    const end = this.slotEnd(
      new Date(Math.max(current.start.getTime(), current.end.getTime())),
    );
    this.reserve.emit({ day: start, end, resourceId: current.resourceId });
  }

  @HostListener('document:pointercancel')
  protected cancelSelection(): void {
    this.resizeState = null;
    this.resizing.set(null);
    this.dragging = false;
    this.selection.set(null);
  }

  protected toggleGroup(id: number): void {
    this.collapsedGroups.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  private readonly range = computed(() => {
    const start = new Date(
      this.day().getFullYear(),
      this.day().getMonth(),
      this.day().getDate(),
    );
    const end = new Date(start);
    start.setMinutes(this.minutes(this.settings().openingTime));
    end.setMinutes(this.minutes(this.settings().closingTime));
    return { start, end };
  });
  protected readonly slots = computed(() => {
    const { start, end } = this.range();
    const working = scheduleWorkingHours(this.settings());
    const opening = this.minutes(working.workStartTime),
      closing = this.minutes(working.workEndTime);
    return Array.from(
      { length: Math.round((end.getTime() - start.getTime()) / 900000) },
      (_, index) => {
        const date = new Date(start.getTime() + index * 900000);
        const minutes = date.getHours() * 60 + date.getMinutes();
        return {
          date,
          label: `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
          major: date.getMinutes() === 0,
          halfHour: date.getMinutes() === 30,
          outside: minutes < opening || minutes >= closing,
        };
      },
    );
  });
  protected readonly nowPosition = computed(() => this.position(this.now()));
  private readonly resources = computed(
    () =>
      new Map(
        this.groups()
          .flatMap((group) => group.resources)
          .map((resource) => [resource.id, resource]),
      ),
  );

  protected resourceLabel(id: number | null): string {
    const resource = id === null ? undefined : this.resources().get(id);
    return resource
      ? resource.name + (resource.patrimony ? ' #' + resource.patrimony : '')
      : '';
  }

  protected ongoing(booking: ScheduleBooking): boolean {
    return (
      scheduleDate(booking.start) <= this.now() &&
      scheduleDate(booking.end) > this.now()
    );
  }

  protected timelineBookings(resource: ScheduleResource): ScheduleBooking[] {
    const { start, end } = this.range();
    return this.bookings().filter(
      (booking) =>
        booking.resourceId === resource.id &&
        scheduleDate(booking.end) > start &&
        scheduleDate(booking.start) < end,
    );
  }

  protected placement(booking: ScheduleBooking): {
    left: string;
    width: string;
  } {
    const left = Math.max(0, this.position(this.displayStart(booking)));
    const end = this.displayEnd(booking);
    const right = Math.min(100, this.position(end));
    return { left: left + '%', width: right - left + '%' };
  }

  private minutes(time: string): number {
    return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  }

  private position(date: Date): number {
    const { start, end } = this.range();
    return (
      ((date.getTime() - start.getTime()) / (end.getTime() - start.getTime())) *
      100
    );
  }

  protected eventDescription(booking: ScheduleBooking): string {
    const format = new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      ...(booking.allDay ? {} : { timeStyle: 'short' as const }),
    });
    const end = booking.allDay
      ? addDays(scheduleDate(booking.end), -1)
      : scheduleDate(booking.end);
    return `${booking.title} · ${this.resourceLabel(booking.resourceId)} · ${format.format(scheduleDate(booking.start))} a ${format.format(end)}${booking.allDay ? ' · Dia todo' : ''}${this.ongoing(booking) ? ' · Em andamento' : ''}`;
  }
}
