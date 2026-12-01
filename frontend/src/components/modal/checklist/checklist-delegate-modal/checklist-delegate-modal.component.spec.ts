import { ChangeDetectorRef, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ChecklistDelegateModalComponent } from './checklist-delegate-modal.component';
import { ChecklistCategoryAccess, ChecklistService } from '../../../../app/services/checklist.service';
import { ChecklistPreviewService } from '../../../../app/services/checklist-preview.service';
import { BackNavigationService } from '../../../../app/services/back-navigation.service';

describe('Checklist delegation operator selection', () => {
  let fixture: ComponentFixture<ChecklistDelegateModalComponent>;
  let store: any;
  let api: any;

  beforeEach(() => {
    api = { listOperators: jasmine.createSpy().and.returnValue(of([
      { id: 1, name: 'Autorizado', activated: true },
      { id: 2, name: 'Inativo', activated: false },
      { id: 3, name: 'Sem acesso ├á categoria', activated: true },
    ])) };
    api.listCategoryAccess = jasmine.createSpy().and.returnValue(of([{ id: 'c', name: 'Assembly', operators: [1, 2] }]));
    store = { state: () => ({ categories: [{ id: 'c', operators: [1, 2] }] }), delegate: jasmine.createSpy().and.resolveTo() };
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(),
      { provide: ChecklistService, useValue: api }, { provide: ChecklistPreviewService, useValue: store },
      { provide: BackNavigationService, useValue: jasmine.createSpyObj('BackNavigationService', ['register', 'unregister']) },
    ] });
    fixture = TestBed.createComponent(ChecklistDelegateModalComponent); fixture.detectChanges();
  });
  afterEach(() => fixture.destroy());

  it('loads operators from the checklist API and filters inactive or unauthorized users', () => {
    fixture.componentInstance.open('1', 'c', null); fixture.detectChanges();
    expect(api.listOperators).toHaveBeenCalledOnceWith();
    const options = fixture.nativeElement.querySelectorAll('select option');
    expect(options.length).toBe(2); expect(options[1].textContent).toContain('Autorizado');
  });

  it('saves the selected operator and emits the refresh only after successful delegation', async () => {
    fixture.componentInstance.open('1', 'c', null); fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    select.selectedIndex = 1; select.dispatchEvent(new Event('change')); fixture.detectChanges();
    const emitted = spyOn(fixture.componentInstance.delegated, 'emit');
    await (fixture.componentInstance as any).save();
    expect(store.delegate).toHaveBeenCalledOnceWith('1', 1); expect(emitted).toHaveBeenCalledTimes(1);
  });
});

describe('Checklist delegation operators', () => {
  let component: ChecklistDelegateModalComponent;
  let api: jasmine.SpyObj<ChecklistService>;
  const users = [
    { id: 1, name: 'Allowed', activated: true },
    { id: 2, name: 'Other category', activated: true },
    { id: 3, name: 'Inactive', activated: false },
  ];
  const view = () => component as unknown as { operators: typeof users; userId: number | null; loading: boolean; error: string };

  beforeEach(() => {
    api = jasmine.createSpyObj('ChecklistService', ['listOperators', 'listCategoryAccess']);
    api.listOperators.and.returnValue(of(users));
    api.listCategoryAccess.and.returnValue(of([
      { id: '1', name: 'Assembly', operators: [1, 3] },
      { id: '2', name: 'Painting', operators: [2] },
      { id: '4', name: 'Installation', operators: [] },
    ]));
    // No configuration state is loaded when the detail page is opened directly.
    component = new ChecklistDelegateModalComponent(
      {} as ChecklistPreviewService, api,
      { detectChanges: () => undefined } as unknown as ChangeDetectorRef,
    );
  });

  afterEach(() => component.ngOnDestroy());

  it('loads active operators allowed for the category without cached configuration', () => {
    component.open('2', '1', 1);
    expect(view().operators).toEqual([users[0]]);
    expect(view().userId).toBe(1);
    expect(view().loading).toBeFalse();
  });

  it('reloads permissions on every opening and clears an owner whose access was removed', () => {
    component.open('2', '1', 1);
    api.listCategoryAccess.and.returnValue(of([{ id: '1', name: 'Assembly', operators: [2] }]));
    component.open('2', '1', 1);
    expect(api.listCategoryAccess).toHaveBeenCalledTimes(2);
    expect(view().operators).toEqual([users[1]]);
    expect(view().userId).toBeNull();
  });

  it('clears the previous list while loading and reports permission request failures', () => {
    component.open('2', '1', 1);
    api.listCategoryAccess.and.returnValue(new Subject<ChecklistCategoryAccess[]>());
    component.open('2', '2', 2);
    expect(view().operators).toEqual([]);
    expect(view().loading).toBeTrue();
    api.listCategoryAccess.and.returnValue(throwError(() => new Error('Network error')));
    component.open('2', '2', 2);
    expect(view().operators).toEqual([]);
    expect(view().loading).toBeFalse();
    expect(view().error).toBeTruthy();
  });
});
