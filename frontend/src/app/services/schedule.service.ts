import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { bookingKey } from '../shared/schedule-utils';
import { environment } from '../../environments/environment';
import {
  DEFAULT_SCHEDULE_SETTINGS,
  ScheduleBooking,
  ScheduleGroup,
  ScheduleResource,
  ScheduleSettings,
  ScheduleState,
} from '../interface/schedule.interface';

@Injectable({ providedIn: 'root' })
export class ScheduleService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/api/schedule`;
  readonly state = signal<ScheduleState>({
    schema: 1,
    groups: [],
    resources: [],
    bookings: [],
    settings: DEFAULT_SCHEDULE_SETTINGS,
  });
  private requestVersion = 0;

  async load(start: string, end: string): Promise<void> {
    const version = ++this.requestVersion;
    const state = await firstValueFrom(this.http.get<ScheduleState>(this.api, { params: { start, end } }));
    if (version === this.requestVersion) {
      const current = this.state().settings ?? DEFAULT_SCHEDULE_SETTINGS;
      const received = state.settings ?? DEFAULT_SCHEDULE_SETTINGS;
      this.state.set({ ...state, settings: current.version > received.version ? current : received });
    }
  }

  async saveSettings(settings: ScheduleSettings): Promise<void> {
    const saved = await firstValueFrom(this.http.put<ScheduleSettings>(`${this.api}/settings`, settings));
    this.state.update(state => ({ ...state, settings: saved }));
  }

  async saveBooking(booking: ScheduleBooking): Promise<void> {
    const body = {
      title: booking.title,
      resourceId: booking.resourceId,
      allDay: booking.allDay,
      version: booking.version,
      description: booking.description ?? '',
      recurrence: booking.recurrence ?? 'NONE',
      occurrenceIndex: booking.occurrenceIndex ?? 0,
      start: this.dateTime(booking.start),
      end: this.dateTime(booking.end),
    };
    const saved = await firstValueFrom(
      booking.version === undefined
        ? this.http.post<ScheduleBooking>(`${this.api}/bookings`, body)
        : this.http.put<ScheduleBooking>(`${this.api}/bookings/${booking.id}`, body),
    );
    ++this.requestVersion;
    this.state.update(s => ({ ...s, bookings: [...s.bookings.filter(b => b.id !== saved.id), saved] }));
  }

  async getBooking(booking: ScheduleBooking): Promise<ScheduleBooking> {
    return firstValueFrom(
      this.http.get<ScheduleBooking>(`${this.api}/bookings/${booking.id}`, {
        params: { occurrenceIndex: booking.occurrenceIndex ?? 0 },
      }),
    );
  }

  async deleteBooking(booking: ScheduleBooking, allOccurrences = false): Promise<void> {
    await firstValueFrom(
      this.http.delete(`${this.api}/bookings/${booking.id}`, {
        params: { version: booking.version!, occurrenceIndex: booking.occurrenceIndex ?? 0, allOccurrences },
      }),
    );
    ++this.requestVersion;
    this.state.update(s => ({
      ...s,
      bookings: s.bookings.filter(b => (allOccurrences ? b.id !== booking.id : bookingKey(b) !== bookingKey(booking))),
    }));
  }

  async addGroup(group: Omit<ScheduleGroup, 'id'>): Promise<void> {
    const saved = await firstValueFrom(this.http.post<ScheduleGroup>(`${this.api}/groups`, group));
    this.state.update(s => ({ ...s, groups: [...s.groups, saved] }));
  }

  async addResource(resource: Omit<ScheduleResource, 'id'>): Promise<void> {
    const saved = await firstValueFrom(this.http.post<ScheduleResource>(`${this.api}/resources`, resource));
    this.state.update(s => ({ ...s, resources: [...s.resources, saved] }));
  }

  async updateGroupColor(id: number, color: string): Promise<void> {
    const saved = await firstValueFrom(this.http.patch<ScheduleGroup>(`${this.api}/groups/${id}/color`, { color }));
    this.state.update(state => ({
      ...state,
      groups: state.groups.map(group => (group.id === saved.id ? saved : group)),
    }));
  }

  async updateGroup(id: number, name: string, color: string): Promise<void> {
    const saved = await firstValueFrom(this.http.put<ScheduleGroup>(`${this.api}/groups/${id}`, { name, color }));
    this.state.update(state => ({
      ...state,
      groups: state.groups.map(group => (group.id === saved.id ? saved : group)),
    }));
  }

  async deleteGroup(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.api}/groups/${id}`));
    this.state.update(state => ({ ...state, groups: state.groups.filter(group => group.id !== id) }));
  }

  async updateResource(resource: ScheduleResource): Promise<void> {
    const saved = await firstValueFrom(
      this.http.put<ScheduleResource>(`${this.api}/resources/${resource.id}`, {
        name: resource.name,
        groupId: resource.groupId,
        patrimony: resource.patrimony,
      }),
    );
    this.state.update(state => ({
      ...state,
      resources: state.resources.map(item => (item.id === saved.id ? saved : item)),
    }));
  }

  async deleteResource(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.api}/resources/${id}`));
    this.state.update(state => ({ ...state, resources: state.resources.filter(resource => resource.id !== id) }));
  }

  private dateTime(value: string): string {
    return value.length === 10 ? `${value}T00:00:00` : value.slice(0, 19);
  }
}
