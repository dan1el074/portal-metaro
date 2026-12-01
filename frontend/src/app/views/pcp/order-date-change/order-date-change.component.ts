import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ButtonCloseDirective, CardBodyComponent, CardComponent, ContainerComponent, FormControlDirective, ModalBodyComponent, ModalComponent, ModalFooterComponent, ModalHeaderComponent, ModalTitleDirective, SpinnerComponent } from '@coreui/angular';
import { Subscription } from 'rxjs';
import { ModalBackNavigationDirective } from '../../../directive/modal-back-navigation.directive';
import { OrderDateItem, OrderDateJob, OrderDateProgress } from '../../../interface/order-date-change.interface';
import { OrderDateChangeService } from '../../../services/order-date-change.service';
import { ToastrService } from '../../../services/toast.service';
import { OrderDateStickyActionsDirective } from './order-date-sticky-actions.directive';
import { NotificationWebSocketService } from '../../../services/websocket.service';

@Component({
  selector: 'app-order-date-change',
  imports: [
    CommonModule,
    FormsModule,
    ContainerComponent,
    CardComponent,
    CardBodyComponent,
    FormControlDirective,
    SpinnerComponent,
    ModalComponent,
    ModalBackNavigationDirective,
    ModalHeaderComponent,
    ModalTitleDirective,
    ModalBodyComponent,
    ModalFooterComponent,
    ButtonCloseDirective,
    OrderDateStickyActionsDirective
  ],
  templateUrl: './order-date-change.component.html',
  styleUrl: './order-date-change.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OrderDateChangeComponent implements OnInit, OnDestroy {
  protected lotNumber = '';
  protected searchedLot: string | null = null;
  protected items: OrderDateItem[] = [];
  protected selectedOrderIds = new Set<number>();
  protected searching = false;
  protected updating = false;
  protected editorVisible = false;
  protected progressVisible = false;
  protected days: number | null = 1;
  protected progress: OrderDateProgress[] = [];
  protected saving = false;
  protected closingProgress = false;
  private job: OrderDateJob | null = null;
  private acknowledgedJobId: string | null = null;
  private subscriptions = new Subscription();
  private selectionAnchor: number | null = null;

  constructor(
    private service: OrderDateChangeService,
    private toaster: ToastrService,
    private cdr: ChangeDetectorRef,
    private websocket: NotificationWebSocketService,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(this.websocket.orderDateProgress$.subscribe(job => {
      if (job.jobId === this.job?.jobId) this.applyJob(job);
    }));
    this.subscriptions.add(this.websocket.connected$.subscribe(() => {
      if (this.job && !this.job.completed) this.refreshJob(this.job.jobId);
    }));
    this.subscriptions.add(this.route.queryParamMap.subscribe(params => {
      const jobId = params.get('job');
      if (jobId) this.refreshJob(jobId, true);
      else this.subscriptions.add(this.service.getActiveJob().subscribe({
        next: job => { if (job) { this.applyJob(job); this.progressVisible = true; this.cdr.markForCheck(); } },
        error: () => {}
      }));
    }));
  }

  ngOnDestroy(): void { this.subscriptions.unsubscribe(); }

  protected get progressPercent(): number {
    return this.progress.length ? Math.round(this.completedCount / this.progress.length * 100) : 0;
  }

  protected get selectedItems(): OrderDateItem[] {
    return this.items.filter(item => this.selectedOrderIds.has(item.orderId));
  }
  protected get selectedCount(): number {
    return this.selectedOrderIds.size;
  }

  protected get allSelected(): boolean {
    return this.items.length > 0 && this.selectedCount === this.items.length;
  }

  protected get someSelected(): boolean {
    return this.selectedCount > 0 && !this.allSelected;
  }

  protected get validDays(): boolean {
    return this.days !== null && Number.isInteger(this.days) && this.days !== 0 && this.days >= -100 && this.days <= 100;
  }

  protected get completedCount(): number {
    return this.progress.filter(row => row.status === 'success' || row.status === 'error').length;
  }

  protected get successCount(): number {
    return this.progress.filter(row => row.status === 'success').length;
  }

  protected get failureCount(): number {
    return this.progress.filter(row => row.status === 'error').length;
  }

  protected search(): void {
    if (this.searching || this.updating || this.saving) return;

    const lot = this.lotNumber.trim();

    if (!/^\d+$/.test(lot) || Number(lot) <= 0) {
      this.toaster.warning('Informe um número de lote válido.');
      return;
    }

    this.searching = true;
    this.items = [];
    this.searchedLot = null;
    this.selectedOrderIds = new Set();
    this.selectionAnchor = null;
    this.service.findByLotNumber(lot).subscribe({
      next: items => {
        this.items = items;
        this.selectedOrderIds = new Set(items.map(item => item.orderId));
        this.searchedLot = lot;
        this.searching = false;
        if (!items.length) this.toaster.info(`Nenhuma ordem encontrada para o lote ${lot}.`);
        this.cdr.markForCheck();
      },
      error: error => {
        this.searching = false;
        this.toaster.error(this.errorMessage(error, 'Não foi possível consultar o lote no ERP.'));
        this.cdr.markForCheck();
      }
    });
  }

  protected toggleAll(event: Event): void {
    if (this.updating || this.saving) return;
    this.selectedOrderIds = (event.target as HTMLInputElement).checked ? new Set(this.items.map(item => item.orderId)) : new Set();
    this.selectionAnchor = null;
  }

  protected toggleItem(index: number, event: MouseEvent): void {
    if (this.updating || this.saving) return;

    const checked = (event.target as HTMLInputElement).checked;
    const selection = new Set(this.selectedOrderIds);
    const start = event.shiftKey && this.selectionAnchor !== null ? Math.min(index, this.selectionAnchor) : index;
    const end = event.shiftKey && this.selectionAnchor !== null ? Math.max(index, this.selectionAnchor) : index;

    for (let i = start; i <= end; i++) {
      if (checked) selection.add(this.items[i].orderId);
      else selection.delete(this.items[i].orderId);
    }

    this.selectedOrderIds = selection;
    this.selectionAnchor = index;
  }

  protected openEditor(): void {
    if (!this.selectedCount || this.updating || this.saving) return;
    this.days = 1;
    this.editorVisible = true;
  }

  protected changeDays(direction: number): void {
    let value = Number.isInteger(this.days) ? this.days! + direction : direction;
    if (value === 0) value = direction;
    this.days = Math.max(-100, Math.min(100, value));
  }

  protected confirmChanges(): void {
    if (!this.validDays || !this.selectedCount || this.updating || this.saving || !this.searchedLot) return;
    this.saving = true;
    this.subscriptions.add(this.service.startJob(this.searchedLot, [...this.selectedOrderIds], this.days!).subscribe({
      next: job => {
        this.saving = false;
        this.editorVisible = false;
        this.applyJob(job);
        this.progressVisible = true;
        this.acknowledgeSummary();
        this.cdr.markForCheck();
        // Recover any progress sent between the HTTP response and the local subscription state.
        this.refreshJob(job.jobId);
      },
      error: error => {
        this.saving = false;
        this.toaster.error(this.errorMessage(error, 'Não foi possível agendar as alterações.'));
        this.cdr.markForCheck();
      }
    }));
  }

  protected closeProgress(): void {
    if (this.closingProgress) return;
    if (!this.updating || !this.job) {
      this.progressVisible = false;
      this.progress = [];
      this.job = null;
      this.acknowledgedJobId = null;
      return;
    }

    this.closingProgress = true;
    this.subscriptions.add(this.service.closeProgress(this.job.jobId).subscribe({
      next: job => {
        this.applyJob(job);
        this.progressVisible = false;
        this.closingProgress = false;
        this.cdr.markForCheck();
      },
      error: error => {
        this.closingProgress = false;
        this.toaster.error(this.errorMessage(error, 'Não foi possível ativar a notificação de conclusão. Tente fechar novamente.'));
        this.cdr.markForCheck();
      }
    }));
  }

  private refreshJob(jobId: string, show = false): void {
    this.subscriptions.add(this.service.getJob(jobId).subscribe({
      next: job => {
        if (!show && this.job && this.job.jobId !== job.jobId) return;
        this.applyJob(job);
        if (show) this.progressVisible = true;
        this.acknowledgeSummary();
        this.cdr.markForCheck();
      },
      error: error => {
        if (show) this.toaster.error(this.errorMessage(error, 'Não foi possível consultar o processamento.'));
      }
    }));
  }

  private applyJob(job: OrderDateJob): void {
    if (this.job?.jobId === job.jobId && job.revision <= this.job.revision) return;

    const justCompleted = this.job?.jobId === job.jobId && !this.job.completed && job.completed;
    this.job = job;
    this.progress = job.rows;
    this.updating = !job.completed;

    if (!this.items.length) {
      this.items = job.rows.map(row => row.item);
      this.lotNumber = this.searchedLot = String(job.lotNumber);
      this.selectedOrderIds = new Set(job.rows.map(row => row.item.orderId));
    }

    for (const row of job.rows) {
      if (row.status !== 'success' || !row.finalDate) continue;
      this.items = this.items.map(item => item.orderId === row.item.orderId
        ? { ...item, initialDate: row.finalDate!, finalDate: row.finalDate! } : item);
      this.selectedOrderIds.delete(row.item.orderId);
    }

    this.selectedOrderIds = new Set(this.selectedOrderIds);

    if (justCompleted && this.progressVisible && !this.closingProgress) {
      if (!this.failureCount) this.toaster.success(`${this.successCount} ordem(ns) atualizada(s) com sucesso no ERP.`);
      else this.toaster.warning(`${this.successCount} ordem(ns) atualizada(s) e ${this.failureCount} com falha. Confira os detalhes.`);
    }

    this.acknowledgeSummary();
    this.cdr.markForCheck();
  }

  private acknowledgeSummary(): void {
    if (!this.job?.completed || !this.progressVisible || this.closingProgress || this.acknowledgedJobId === this.job.jobId) return;
    const jobId = this.job.jobId;
    this.acknowledgedJobId = jobId;
    this.subscriptions.add(this.service.acknowledge(jobId).subscribe({
      error: () => { if (this.acknowledgedJobId === jobId) this.acknowledgedJobId = null; }
    }));
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse && typeof error.error?.error === 'string' && error.error.error.trim()) {
      return error.error.error;
    }
    return fallback;
  }
}
