import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { SmartTableComponent } from '@coreui/angular-pro';

import { DepartmentTableComponent } from './department-table.component';

describe('DepartmentTableComponent', () => {
  let component: DepartmentTableComponent;
  let fixture: ComponentFixture<DepartmentTableComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DepartmentTableComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(DepartmentTableComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('finishes resetting the table without requiring another user interaction', fakeAsync(() => {
    fixture.componentRef.setInput('data', []);
    fixture.componentRef.setInput('resetKey', 0);
    fixture.detectChanges();
    flushMicrotasks();
    const table = fixture.debugElement.query(By.directive(SmartTableComponent)).componentInstance;
    expect(table.loading).toBeFalse();
    fixture.componentRef.setInput('resetKey', 1);
    fixture.detectChanges();
    expect((component as any).loading).toBeTrue();
    flushMicrotasks();
    expect(table.loading).toBeFalse();
    fixture.destroy();
  }));
});
