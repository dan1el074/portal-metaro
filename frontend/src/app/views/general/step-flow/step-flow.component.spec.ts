import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { StepFlowComponent } from './step-flow.component';
import { StepFlowService } from '../../../services/step-flow.service';
import { UserService } from '../../../services/user.service';
import { ToastrService } from '../../../services/toast.service';

describe('StepFlowComponent access levels', () => {
  let fixture: ComponentFixture<StepFlowComponent>;
  let component: any;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StepFlowComponent],
      providers: [
        { provide: StepFlowService, useValue: {} },
        { provide: UserService, useValue: { getCurrentUser: () => null } },
        { provide: ToastrService, useValue: {} },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(StepFlowComponent);
    component = fixture.componentInstance;
    spyOn(component, 'ngOnInit').and.stub();
    component.steps = [
      { id: 1, title: 'Consulta' },
      { id: 2, title: 'Montagem Final' },
      { id: 3, title: 'PCP' },
    ];
  });
  afterEach(() => fixture.destroy());
  function assign(authority: string, activated = true) {
    component.user = { position: 'PCP', roles: [{ authority, activated }] };
    component.views = component.buildViews();
    component.getStepAccess();
  }
  it('removes the obsolete administrator profile from the view selector', () => {
    assign('ROLE_ADMIN');
    expect(component.views.map((view: any) => view.title)).toEqual(['Consulta', 'Montagem Final', 'PCP']);
  });
  for (const authority of ['ROLE_ADMIN', 'ROLE_STEP_FLOW_TOOL_ADMIN']) {
    it('grants full tool administration to ' + authority, () => {
      assign(authority);
      expect(component.isAdmin).toBeTrue();
      expect(component.hasConsultationAccess).toBeTrue();
      expect(component.views[component.currentStepIndex].title).toBe('Consulta');
      expect(component.views[0].activated).toBeTrue();
    });
  }
  it('keeps ordinary operators in their department and rejects inactive tool permissions', () => {
    assign('ROLE_STEP_FLOW_OPERATOR');
    expect(component.isAdmin).toBeFalse();
    expect(component.views[component.currentStepIndex].title).toBe('PCP');
    assign('ROLE_STEP_FLOW_TOOL_ADMIN', false);
    expect(component.isAdmin).toBeFalse();
    expect(component.currentStepIndex).toBe(-1);
  });
});
