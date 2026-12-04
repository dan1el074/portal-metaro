import { Component, signal } from '@angular/core';
import { NotificationWebSocketService } from '../../../services/websocket.service';
import { NotificationService } from '../../../services/notification.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import {
  AvatarModule,
  BadgeModule,
  BreadcrumbModule,
  ButtonGroupModule,
  DropdownModule,
  GridModule,
  HeaderModule,
  NavModule,
  ProgressModule,
  SidebarModule
} from '@coreui/angular';
import { IconModule, IconSetService } from '@coreui/icons-angular';
import { DefaultHeaderComponent } from './default-header.component';

@Component({ template: '' })
class BreadcrumbTestPage {}

describe('DefaultHeaderComponent', () => {
  let component: DefaultHeaderComponent;
  let fixture: ComponentFixture<DefaultHeaderComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
    imports: [GridModule, HeaderModule, IconModule, NavModule, BadgeModule, AvatarModule, DropdownModule, BreadcrumbModule, SidebarModule, ProgressModule, ButtonGroupModule, ReactiveFormsModule, DefaultHeaderComponent],
    providers: [
      IconSetService,
      { provide: NotificationWebSocketService, useValue: { unreadCount: signal(0), notifications: signal([]) } },
      { provide: NotificationService, useValue: {} },
      provideRouter([
        { path: '', data: { title: 'Home' }, children: [
          { path: 'home', children: [{ path: '', component: BreadcrumbTestPage, data: { title: 'Resumo' } }] },
          { path: 'config', children: [{ path: '', component: BreadcrumbTestPage, data: { title: 'Configurações' } }] },
        ] },
      ]),
    ]
})
      .compileComponents();
  });

  beforeEach(async () => {
    await TestBed.inject(Router).navigateByUrl('/home');
    fixture = TestBed.createComponent(DefaultHeaderComponent);
    component = fixture.componentInstance;
    component.user = {
      id: 1,
      name: 'Usuário',
      email: 'usuario@example.com',
      position: null,
      birthDate: '2000-01-01',
      pictureId: null,
      activated: true,
      username: 'usuario',
      supportToken: null,
      roles: [],
      pendingIssues: []
    };
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders the home breadcrumb when created after initial navigation', () => {
    const items = Array.from(fixture.nativeElement.querySelectorAll('c-breadcrumb-item')) as HTMLElement[];
    expect(items.map(item => item.textContent?.trim())).toEqual(['Home', 'Resumo']);
    expect(items[1].getAttribute('aria-current')).toBe('page');
  });

  it('updates breadcrumbs when visiting config and returning home', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/config');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('c-breadcrumb').textContent).toContain('Configurações');
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    const items = Array.from(fixture.nativeElement.querySelectorAll('c-breadcrumb-item')) as HTMLElement[];
    expect(items.map(item => item.textContent?.trim())).toEqual(['Home', 'Resumo']);
  });

  it('keeps only the toolbar sticky and the breadcrumb in normal flow', () => {
    expect(getComputedStyle(fixture.nativeElement).display).toBe('contents');
    expect(getComputedStyle(fixture.nativeElement.querySelector('c-header')).position).toBe('sticky');
    expect(getComputedStyle(fixture.nativeElement.querySelector('.header-breadcrumb')).position).toBe('static');
  });

  it('shows the complete checklist model hierarchy', () => {
    (component as any).updateBreadcrumbs('/qualidade/checklist/models/new');
    expect((component as any).breadcrumbs().map((item: { label: string }) => item.label))
      .toEqual(['Home', 'Checklist', 'Modelos', 'Novo modelo']);
  });

  it('shows the complete checklist editing hierarchy', () => {
    (component as any).updateBreadcrumbs('/qualidade/checklist/registro-1/edit');
    expect((component as any).breadcrumbs().map((item: { label: string }) => item.label))
      .toEqual(['Home', 'Checklist', 'Inspeção', 'Editar checklist']);
  });

  it('shows the complete memorando visualization hierarchy', () => {
    (component as any).updateBreadcrumbs('/general/memorando/1');
    expect((component as any).breadcrumbs().map((item: { label: string }) => item.label))
      .toEqual(['Home', 'Geral', 'Memorando', 'Visualização']);
  });
});
