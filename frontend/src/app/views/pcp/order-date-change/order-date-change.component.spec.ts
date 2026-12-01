import { ChangeDetectorRef } from '@angular/core';
import { NEVER, of, Subject } from 'rxjs';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { NotificationWebSocketService } from '../../../services/websocket.service';
import { OrderDateChangeComponent } from './order-date-change.component';
import { OrderDateChangeService } from '../../../services/order-date-change.service';
import { ToastrService } from '../../../services/toast.service';
import { OrderDateJob } from '../../../interface/order-date-change.interface';

describe('OrderDateChangeComponent', () => {
  let state: any;
  let service: jasmine.SpyObj<OrderDateChangeService>;
  let progressEvents: Subject<OrderDateJob>;
  let connected: Subject<void>;

  beforeEach(() => {
    service = jasmine.createSpyObj('OrderDateChangeService', ['findByLotNumber', 'startJob', 'getJob', 'getActiveJob', 'closeProgress', 'acknowledge']);
    service.acknowledge.and.returnValue(of(undefined));
    service.getActiveJob.and.returnValue(of(null));
    service.getJob.and.returnValue(NEVER);
    progressEvents = new Subject<OrderDateJob>();
    connected = new Subject<void>();
    const toast = jasmine.createSpyObj('ToastrService', ['success', 'warning', 'error', 'info']);
    state = new OrderDateChangeComponent(service, toast as ToastrService,
      { markForCheck: () => {} } as ChangeDetectorRef,
      { orderDateProgress$: progressEvents, connected$: connected } as NotificationWebSocketService,
      { queryParamMap: of(convertToParamMap({})) } as ActivatedRoute);
    state.items = [1, 2, 3].map(id => ({ orderId: id, orderNumber: 100 + id, lotNumber: 123, quantity: 1, initialDate: '2026-10-30T00:00:00', finalDate: '2026-11-02T00:00:00' }));
    state.searchedLot = '123';
  });

  afterEach(() => state.ngOnDestroy());

  it('selects and deselects ranges with Shift', () => {
    const click = (checked: boolean, shiftKey = false) => ({ target: { checked }, shiftKey });
    state.toggleItem(0, click(true));
    state.toggleItem(2, click(true, true));
    expect([...state.selectedOrderIds]).toEqual([1, 2, 3]);
    state.toggleItem(0, click(false, true));
    expect(state.selectedCount).toBe(0);
  });

  it('validates integer bounds and skips zero with the buttons', () => {
    for (const value of [null, 0, -101, 101, 1.5]) {
      state.days = value;
      expect(state.validDays).toBeFalse();
    }
    for (const value of [-100, -1, 1, 100]) {
      state.days = value;
      expect(state.validDays).toBeTrue();
    }
    state.days = -1;
    state.changeDays(1);
    expect(state.days).toBe(1);
    state.changeDays(-1);
    expect(state.days).toBe(-1);
  });

  it('submits one batch and updates the UI from websocket snapshots', () => {
    const job = makeJob();
    service.startJob.and.returnValue(of(job));
    state.ngOnInit();
    state.selectedOrderIds = new Set([1, 2, 3]);
    state.confirmChanges();
    expect(service.startJob).toHaveBeenCalledOnceWith('123', [1, 2, 3], 1);
    expect(state.updating).toBeTrue();
    const completed: OrderDateJob = { ...job, revision: 7, completed: true, rows: job.rows.map((row, index) => ({
      ...row, status: index === 1 ? 'error' : 'success', message: index === 1 ? 'Ordem bloqueada' : 'Datas atualizadas',
      finalDate: index === 1 ? undefined : '2026-11-03'
    })) };
    progressEvents.next(completed);
    expect(state.updating).toBeFalse();
    expect(state.progressVisible).toBeTrue();
    expect(state.successCount).toBe(2);
    expect(state.failureCount).toBe(1);
    expect([...state.selectedOrderIds]).toEqual([2]);
    expect(state.items[0].finalDate).toBe('2026-11-03');
    expect(state.items[0].initialDate).toBe('2026-11-03');
    expect(state.items[1].finalDate).toBe('2026-11-02T00:00:00');
    expect(state.progress[1].message).toBe('Ordem bloqueada');
    expect(service.acknowledge).toHaveBeenCalledOnceWith('job-1');
    progressEvents.next(job);
    expect(state.updating).toBeFalse();
    expect(service.startJob).toHaveBeenCalledTimes(1);
  });

  it('requests a notification only when closing an unfinished job', () => {
    const job = makeJob();
    state.applyJob(job);
    state.progressVisible = true;
    service.closeProgress.and.returnValue(of(job));
    state.closeProgress();
    expect(service.closeProgress).toHaveBeenCalledOnceWith('job-1');
    expect(state.progressVisible).toBeFalse();
    expect(state.updating).toBeTrue();
    expect(service.acknowledge).not.toHaveBeenCalled();
    state.applyJob({ ...job, revision: 1, completed: true });
    state.closeProgress();
    expect(service.closeProgress).toHaveBeenCalledTimes(1);
  });

  it('recovers the latest state after websocket reconnection without scheduling again', () => {
    const job = makeJob();
    state.ngOnInit();
    state.applyJob(job);
    connected.next();
    expect(service.getJob).toHaveBeenCalledOnceWith('job-1');
    expect(service.startJob).not.toHaveBeenCalled();
    expect(service.closeProgress).not.toHaveBeenCalled();
    state.ngOnDestroy();
    progressEvents.next({ ...job, completed: true, revision: 3 });
    expect(state.updating).toBeTrue();
  });

  it('discards the completed job only after loading and opening its summary', () => {
    const job = { ...makeJob(), completed: true, revision: 7 };
    service.getJob.and.returnValue(of(job));
    service.acknowledge.and.callFake(() => {
      expect(state.progressVisible).toBeTrue();
      expect(state.progress.length).toBe(3);
      return of(undefined);
    });
    state.refreshJob('job-1', true);
    expect(service.acknowledge).toHaveBeenCalledOnceWith('job-1');
    state.closeProgress();
    expect(state.progress).toEqual([]);
    expect(state.job).toBeNull();
  });

  function makeJob(): OrderDateJob {
    return { jobId: 'job-1', lotNumber: 123, revision: 0, completed: false,
      rows: state.items.map((item: any) => ({ item, status: 'pending' })) };
  }
});
