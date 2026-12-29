export type ScheduleKind = 'ASSET' | 'MEETING';
export type ScheduleFilter = ScheduleKind | 'ALL';
export type ScheduleRecurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface ScheduleGroup {
  id: number;
  name: string;
  kind: ScheduleKind;
  color?: string;
}

export interface ScheduleResource {
  id: number;
  name: string;
  groupId: number;
  patrimony: string;
}

export interface ScheduleBooking {
  id: number | null;
  title: string;
  description?: string;
  resourceId: number | null;
  start: string;
  /** Exclusive end, including for all-day bookings. */
  end: string;
  allDay: boolean;
  version?: number;
  createdById?: number | null;
  createdByName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  recurrence?: ScheduleRecurrence;
  occurrenceIndex?: number;
  canEdit?: boolean;
}

export interface ScheduleState {
  schema: 1;
  groups: ScheduleGroup[];
  resources: ScheduleResource[];
  bookings: ScheduleBooking[];
  settings?: ScheduleSettings;
}

export interface ScheduleSettings {
  openingTime: string;
  closingTime: string;
  workStartTime?: string;
  workEndTime?: string;
  version: number;
}

export const DEFAULT_SCHEDULE_SETTINGS: ScheduleSettings = {
  openingTime: '06:00',
  closingTime: '22:00',
  workStartTime: '07:30',
  workEndTime: '18:00',
  version: 0,
};
