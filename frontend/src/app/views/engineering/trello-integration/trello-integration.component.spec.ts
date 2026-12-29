import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TrelloIntegrationComponent } from './trello-integration.component';
import { TrelloIntegrationService } from '../../../services/trello-integration.service';
import { UserService } from '../../../services/user.service';
import { ErrorService } from '../../../services/error.service';
import { ToastrService } from '../../../services/toast.service';

describe('TrelloIntegrationComponent settings disclosures', () => {
  let fixture: ComponentFixture<TrelloIntegrationComponent>;
  let component: any;
  let element: HTMLElement;
  let updateSettings: jasmine.Spy;
  beforeEach(async () => {
    updateSettings = jasmine.createSpy().and.callFake(settings => of(settings));
    await TestBed.configureTestingModule({
      imports: [TrelloIntegrationComponent],
      providers: [
        { provide: TrelloIntegrationService, useValue: { updateSettings } },
        { provide: UserService, useValue: { getCurrentUser: () => null } },
        { provide: ErrorService, useValue: { showError: jasmine.createSpy() } },
        { provide: ToastrService, useValue: { success: jasmine.createSpy(), warning: jasmine.createSpy() } },
      ],
    }).compileComponents();
    spyOn(TrelloIntegrationComponent.prototype, 'ngOnInit').and.stub();
    fixture = TestBed.createComponent(TrelloIntegrationComponent);
    component = fixture.componentInstance;
    component.currentView = 'admin';
    component.canSwitchViews = true;
    fixture.detectChanges();
    await fixture.whenStable();
    element = fixture.nativeElement;
  });
  afterEach(() => fixture.destroy());
  function toggle(index: number) {
    const button = element.querySelectorAll<HTMLButtonElement>('.settings-heading')[index];
    button.click();
    fixture.detectChanges();
    const body = element.querySelector<HTMLElement>('#' + button.getAttribute('aria-controls'))!;
    expect(body.classList.contains('collapsing')).toBeTrue();
    expect(getComputedStyle(body).transitionProperty).toContain('height');
    body.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'height' }));
    fixture.detectChanges();
    return body;
  }
  it('starts closed and animates each settings card independently', () => {
    const buttons = element.querySelectorAll('.settings-heading');
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent).toContain('Retenção e periodicidade');
    expect(buttons[1].textContent).toContain('Destinatários');
    expect([...buttons].every(button => button.getAttribute('aria-expanded') === 'false')).toBeTrue();
    const retention = toggle(0);
    expect(retention.classList.contains('show')).toBeTrue();
    expect(buttons[1].getAttribute('aria-expanded')).toBe('false');
    const recipients = toggle(1);
    expect(recipients.classList.contains('show')).toBeTrue();
    toggle(0);
    expect(retention.inert).toBeTrue();
    expect(buttons[1].getAttribute('aria-expanded')).toBe('true');
  });
  it('preserves edited settings when closed and saves both cards together', async () => {
    const retention = toggle(0);
    const days = retention.querySelector('input')!;
    days.value = '120';
    days.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    toggle(0);
    toggle(0);
    expect(days.value).toBe('120');
    const recipients = toggle(1);
    const email = recipients.querySelector('input')!;
    email.value = 'board@boards.trello.com';
    email.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    toggle(1);
    element.querySelector<HTMLButtonElement>('.settings-actions button')!.click();
    fixture.detectChanges();
    expect(updateSettings).toHaveBeenCalledWith({
      retentionDays: 120,
      erpLookbackDays: 7,
      destinationEmail: 'board@boards.trello.com',
      ccEmail: '',
    });
  });
});
