import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ScheduleService } from './schedule.service';
import { environment } from '../../environments/environment';
describe('ScheduleService', () => {
  let service: ScheduleService;
  let http: HttpTestingController;
  const url = environment.apiUrl + '/api/schedule';
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ScheduleService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('ignores stale range responses arriving after the current range', async () => {
    const first = service.load('2026-11-01T00:00:00', '2026-12-01T00:00:00');
    const second = service.load('2026-12-01T00:00:00', '2027-01-01T00:00:00');
    const requests = http.match(r => r.url === url);
    requests[1].flush({ schema: 1, groups: [], resources: [], bookings: [{ id: 202 }] });
    await second;
    requests[0].flush({ schema: 1, groups: [], resources: [], bookings: [{ id: 201 }] });
    await first;
    expect(service.state().bookings[0].id).toBe(202);
  });
  it('serializes date-only boundaries and keeps the returned version on create', async () => {
    const booking = {
      id: null,
      title: 'Reserva',
      description: 'Trazer projetor',
      resourceId: 1,
      start: '2026-12-22',
      end: '2026-12-24',
      allDay: true,
    };
    const done = service.saveBooking(booking);
    const request = http.expectOne(url + '/bookings');
    expect(request.request.method).toBe('POST');
    expect(request.request.body.resourceId).toBe(1);
    expect(request.request.body.description).toBe('Trazer projetor');
    expect(request.request.body.start).toBe('2026-12-22T00:00:00');
    expect(request.request.body.end).toBe('2026-12-24T00:00:00');
    request.flush({ ...booking, id: 501, version: 0 });
    await done;
    expect(service.state().bookings[0].version).toBe(0);
    expect(service.state().bookings[0].description).toBe('Trazer projetor');
  });
  it('persists a group color and preserves the remaining state', async () => {
    service.state.set({
      schema: 1,
      groups: [{ id: 12, name: 'Notebook', kind: 'ASSET', color: '#7953bd' }],
      resources: [],
      bookings: [],
    });
    const done = service.updateGroupColor(12, '#16a34a');
    const request = http.expectOne(url + '/groups/12/color');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ color: '#16a34a' });
    request.flush({ id: 12, name: 'Notebook', kind: 'ASSET', color: '#16a34a' });
    await done;
    expect(service.state().groups[0].color).toBe('#16a34a');
    expect(service.state().groups[0].name).toBe('Notebook');
  });

  it('renames and deletes a type only after successful backend responses', async () => {
    const original = { id: 12, name: 'Notebook', kind: 'ASSET' as const, color: '#7953bd' };
    service.state.set({ schema: 1, groups: [original], resources: [], bookings: [] });
    const saved = service.updateGroup(12, 'Portáteis', '#16a34a');
    const update = http.expectOne(url + '/groups/12');
    expect(update.request.method).toBe('PUT');
    update.flush({ ...original, name: 'Portáteis', color: '#16a34a' });
    await saved;
    expect(service.state().groups[0].name).toBe('Portáteis');
    const failed = service.deleteGroup(12).catch(() => undefined);
    http.expectOne(url + '/groups/12').flush({}, { status: 422, statusText: 'Unprocessable Entity' });
    await failed;
    expect(service.state().groups.length).toBe(1);
    const deleted = service.deleteGroup(12);
    const removal = http.expectOne(url + '/groups/12');
    expect(removal.request.method).toBe('DELETE');
    removal.flush(null);
    await deleted;
    expect(service.state().groups).toEqual([]);
  });

  it('updates resources and preserves them when deletion is rejected', async () => {
    const original = { id: 2, name: 'EPSON', groupId: 12, patrimony: '42' };
    service.state.set({ schema: 1, groups: [], resources: [original], bookings: [] });
    const saved = service.updateResource({ ...original, name: 'EPSON atualizado', patrimony: '' });
    const update = http.expectOne(url + '/resources/2');
    expect(update.request.method).toBe('PUT');
    update.flush({ ...original, name: 'EPSON atualizado', patrimony: '' });
    await saved;
    expect(service.state().resources[0].name).toBe('EPSON atualizado');
    const failed = service.deleteResource(2).catch(() => undefined);
    http.expectOne(url + '/resources/2').flush({}, { status: 422, statusText: 'Unprocessable Entity' });
    await failed;
    expect(service.state().resources.length).toBe(1);
    const removed = service.deleteResource(2);
    const request = http.expectOne(url + '/resources/2');
    expect(request.request.method).toBe('DELETE');
    request.flush(null);
    await removed;
    expect(service.state().resources).toEqual([]);
  });

  it('saves global hours and prevents an older calendar load from overwriting them', async () => {
    const loading = service.load('2026-12-01T00:00:00', '2027-01-01T00:00:00');
    const range = http.expectOne(request => request.url === url);
    const saved = service.saveSettings({
      openingTime: '07:15',
      closingTime: '20:30',
      workStartTime: '09:00',
      workEndTime: '17:00',
      version: 0,
    });
    const update = http.expectOne(url + '/settings');
    expect(update.request.method).toBe('PUT');
    expect(update.request.body.workStartTime).toBe('09:00');
    update.flush({
      openingTime: '07:15:00',
      closingTime: '20:30:00',
      workStartTime: '09:00:00',
      workEndTime: '17:00:00',
      version: 1,
    });
    await saved;
    range.flush({
      schema: 1,
      groups: [],
      resources: [],
      bookings: [],
      settings: { openingTime: '06:00:00', closingTime: '22:00:00', version: 0 },
    });
    await loading;
    expect(service.state().settings?.openingTime).toBe('07:15:00');
    expect(service.state().settings?.version).toBe(1);
    expect(service.state().settings?.workStartTime).toBe('09:00:00');
  });

  it('fetches fresh details for the selected occurrence instead of the first event in the series', async () => {
    const booking = {
      id: 501,
      title: 'Diária',
      resourceId: 1,
      start: '2027-01-02T08:00:00',
      end: '2027-01-02T09:00:00',
      allDay: false,
      version: 0,
      recurrence: 'DAILY' as const,
      occurrenceIndex: 1,
    };
    const read = service.getBooking(booking);
    const request = http.expectOne(
      req => req.url === url + '/bookings/501' && req.params.get('occurrenceIndex') === '1',
    );
    expect(request.request.method).toBe('GET');
    request.flush({ ...booking, createdByName: 'Maria', canEdit: false, version: 2 });
    expect((await read).version).toBe(2);
  });

  it('removes only the chosen occurrence unless the user selects the entire repetition', async () => {
    const first = {
      id: 501,
      title: 'Diária',
      resourceId: 1,
      start: '2027-01-01T08:00:00',
      end: '2027-01-01T09:00:00',
      allDay: false,
      version: 0,
      recurrence: 'DAILY' as const,
      occurrenceIndex: 0,
    };
    const second = { ...first, occurrenceIndex: 1 };
    service.state.set({ schema: 1, groups: [], resources: [], bookings: [first, second] });
    const removeOne = service.deleteBooking(second);
    const request = http.expectOne(req => req.url === url + '/bookings/501');
    expect(request.request.params.get('occurrenceIndex')).toBe('1');
    expect(request.request.params.get('allOccurrences')).toBe('false');
    request.flush(null);
    await removeOne;
    expect(service.state().bookings.map(item => item.occurrenceIndex)).toEqual([0]);
    const removeAll = service.deleteBooking(first, true);
    const all = http.expectOne(req => req.url === url + '/bookings/501');
    expect(all.request.params.get('allOccurrences')).toBe('true');
    all.flush(null);
    await removeAll;
    expect(service.state().bookings).toEqual([]);
  });

  it('does not allow a calendar response started before saving to overwrite the new reservation', async () => {
    const booking = {
      id: 501,
      title: 'Atualizada',
      resourceId: 1,
      start: '2027-01-01T08:00:00',
      end: '2027-01-01T09:00:00',
      allDay: false,
      version: 0,
      createdById: 42,
      canEdit: true,
    };
    const loading = service.load('2027-01-01T00:00:00', '2027-02-01T00:00:00');
    const range = http.expectOne(req => req.url === url);
    const saving = service.saveBooking(booking);
    const update = http.expectOne(url + '/bookings/501');
    expect(update.request.body.createdById).toBeUndefined();
    expect(update.request.body.canEdit).toBeUndefined();
    expect(update.request.body.recurrence).toBe('NONE');
    update.flush({ ...booking, version: 1 });
    await saving;
    range.flush({ schema: 1, groups: [], resources: [], bookings: [] });
    await loading;
    expect(service.state().bookings[0].version).toBe(1);
  });

  it('retains previous data when an update fails', async () => {
    const booking = {
      id: 101,
      title: 'Original',
      resourceId: 1,
      start: '2026-12-22T08:00:00',
      end: '2026-12-22T09:00:00',
      allDay: false,
      version: 0,
    };
    service.state.set({ schema: 1, groups: [], resources: [], bookings: [booking] });
    const done = service.saveBooking({ ...booking, title: 'Nova' }).catch(() => undefined);
    const request = http.expectOne(url + '/bookings/101');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body.version).toBe(0);
    request.flush({ error: 'Conflito' }, { status: 422, statusText: 'Unprocessable Entity' });
    await done;
    expect(service.state().bookings[0].title).toBe('Original');
  });
});
