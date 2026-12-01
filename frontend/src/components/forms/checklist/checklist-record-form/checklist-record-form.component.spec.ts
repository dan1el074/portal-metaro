import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ChecklistRecordFormComponent } from './checklist-record-form.component';
import { ChecklistPreviewService } from '../../../../app/services/checklist-preview.service';
import { ChecklistMediaPreviewService } from '../../../../app/services/checklist-media-preview.service';
import { PostitionService } from '../../../../app/services/position.service';
import { BackNavigationService } from '../../../../app/services/back-navigation.service';
import { emptyChecklistCategory } from '../../../../app/shared/checklist-factory';
import { ChecklistService } from '../../../../app/services/checklist.service';
import { By } from '@angular/platform-browser';
import { ChecklistNokModalComponent } from '../../../modal/checklist/checklist-nok-modal/checklist-nok-modal.component';
import { ModalComponent } from '@coreui/angular';

@Component({
  imports: [ChecklistRecordFormComponent],
  template: '<app-checklist-record-form [record]="record" [flow]="flow" (cancelRecord)="leave()" />',
})
class RecordFormHost {
  record: any;
  flow: any;
  leave = jasmine.createSpy('leave');
}

describe('Checklist editable media gallery', () => {
  let fixture: ComponentFixture<ChecklistRecordFormComponent>;
  let record: any;
  let previews: ChecklistMediaPreviewService;
  const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aV0AAAAASUVORK5CYII=';
  beforeEach(async () => {
    const category = { ...emptyChecklistCategory(), erp: false, serial: false, media: true };
    const flow = { id: 'f', clientId: '', plan: [{ category, template: { id: 't', name: 'Modelo', sections: [] } }] };
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(),
      { provide: ChecklistPreviewService, useValue: { state: () => ({ records: [], nokFields: [{ id: 'files', label: 'Fotos', type: 'files', required: false }], items: [], defects: [] }), flow: () => flow } },
      { provide: ChecklistService, useValue: { listCatalog: () => of([]), listDepartments: () => of([]) } },
      { provide: PostitionService, useValue: { list: () => of([]), findAll: () => of([]) } },
      { provide: BackNavigationService, useValue: jasmine.createSpyObj('BackNavigationService', ['register', 'unregister']) },
    ] });
    fixture = TestBed.createComponent(ChecklistRecordFormComponent);
    previews = TestBed.inject(ChecklistMediaPreviewService);
    record = { id: '1', templateId: 't', fields: {}, answers: {}, departments: [], media: [
      { id: 'one', name: 'Primeira.png', type: 'image/png', dataUrl: pixel },
      { id: 'two', name: 'Segunda.png', type: 'image/png', dataUrl: pixel },
    ] };
    fixture.componentRef.setInput('record', record); fixture.componentRef.setInput('flow', flow);
    fixture.detectChanges(); await fixture.whenStable();
  });
  afterEach(() => { record.media.forEach((item: any) => previews.remove(item.id)); fixture.destroy(); });

  it('removes the selected attachment directly from the gallery and refreshes the remaining previews', async () => {
    expect(fixture.nativeElement.querySelector('.media-file-list')).toBeNull();
    const figures = fixture.nativeElement.querySelectorAll('.editable-gallery figure');
    expect(figures.length).toBe(2);
    expect(figures[0].querySelector('figcaption').textContent).toBe('Primeira.png');
    const changed = spyOn(fixture.componentInstance.changed, 'emit');
    (figures[0].querySelector('.evidence-remove') as HTMLButtonElement).click(); await fixture.whenStable();
    expect(record.media.map((item: any) => item.id)).toEqual(['two']);
    expect(fixture.nativeElement.querySelectorAll('.editable-gallery figure').length).toBe(1);
    expect(fixture.nativeElement.querySelector('figcaption').textContent).toBe('Segunda.png');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('shows newly selected files immediately and allows removal before saving', async () => {
    const input = fixture.nativeElement.querySelector('.media-input') as HTMLInputElement;
    const file = new File(['image'], 'Nova.png', { type: 'image/png' });
    const files = new DataTransfer(); files.items.add(file); input.files = files.files;
    input.dispatchEvent(new Event('change')); await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('.editable-gallery figure').length).toBe(3);
    const id = record.media[2].id;
    expect(previews.getFile(id)).toBe(file);
    (fixture.nativeElement.querySelector('button[aria-label="Excluir Nova.png"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('.editable-gallery figure').length).toBe(2);
    expect(previews.getFile(id)).toBeUndefined();
  });

  it('ignores native file-picker cancellation but still handles the form Cancel button', async () => {
    const host = TestBed.createComponent(RecordFormHost);
    host.componentInstance.record = record;
    host.componentInstance.flow = fixture.componentInstance.flow;
    host.detectChanges(); await host.whenStable();
    const input = host.nativeElement.querySelector('.media-input') as HTMLInputElement;
    input.dispatchEvent(new Event('cancel', { bubbles: true }));
    await host.whenStable();
    expect(host.componentInstance.leave).not.toHaveBeenCalled();
    (host.nativeElement.querySelector('.page-actions button') as HTMLButtonElement).click();
    expect(host.componentInstance.leave).toHaveBeenCalledTimes(1);
    host.destroy();
  });

  it('does not mark the checklist changed when the file selection is empty', () => {
    const changed = spyOn(fixture.componentInstance.changed, 'emit');
    const input = fixture.nativeElement.querySelector('.media-input') as HTMLInputElement;
    input.dispatchEvent(new Event('change'));
    expect(changed).not.toHaveBeenCalled();
    expect(record.media.length).toBe(2);
  });

  it('preserves the nonconformity draft when file selection is canceled or confirmation is canceled', async () => {
    const nok = fixture.debugElement.query(By.directive(ChecklistNokModalComponent));
    nok.componentInstance.open([]);
    fixture.detectChanges(); await fixture.whenStable();
    const draft = nok.componentInstance.problems;
    draft[0].description = 'Unsaved problem';
    const modal = nok.query(By.directive(ModalComponent)).componentInstance as ModalComponent;
    const input = nok.nativeElement.querySelector('input[type=file]') as HTMLInputElement;
    input.dispatchEvent(new Event('cancel', { bubbles: true }));
    await fixture.whenStable();
    expect(modal.visible()).toBeTrue();
    fixture.componentRef.setInput('modalSuspended', true);
    fixture.detectChanges(); await fixture.whenStable();
    expect(modal.visible()).toBeFalse();
    fixture.componentRef.setInput('modalSuspended', false);
    fixture.detectChanges(); await fixture.whenStable();
    expect(modal.visible()).toBeTrue();
    expect(nok.componentInstance.problems).toBe(draft);
    expect(draft[0].description).toBe('Unsaved problem');
    expect(TestBed.inject(BackNavigationService).register).toHaveBeenCalledTimes(2);
  });

  it('closes the nonconformity modal on Back without saving or closing the checklist', async () => {
    const nok = fixture.debugElement.query(By.directive(ChecklistNokModalComponent));
    const saved = spyOn(nok.componentInstance.saved, 'emit');
    const cancel = spyOn(fixture.componentInstance.cancelRecord, 'emit');
    nok.componentInstance.open([]);
    fixture.detectChanges(); await fixture.whenStable();
    const back = TestBed.inject(BackNavigationService);
    const register = back.register as jasmine.Spy;
    expect(register).toHaveBeenCalledTimes(1);

    register.calls.mostRecent().args[0]();
    fixture.detectChanges(); await fixture.whenStable();

    const modal = nok.query(By.directive(ModalComponent)).componentInstance as ModalComponent;
    expect(modal.visible()).toBeFalse();
    expect(nok.componentInstance.visible).toBeFalse();
    expect(nok.componentInstance.problems).toEqual([]);
    expect(saved).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    expect(back.unregister).not.toHaveBeenCalled();
  });
});
