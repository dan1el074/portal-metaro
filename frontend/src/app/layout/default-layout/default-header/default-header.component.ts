import { ChangeDetectionStrategy, Component, EventEmitter, inject, Input, input, OnInit, Output, signal } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, PRIMARY_OUTLET, Router, RouterLink } from '@angular/router';
import { AvatarComponent, BadgeComponent, BreadcrumbComponent, BreadcrumbItemComponent, ColorModeService, ContainerComponent, DropdownComponent, DropdownItemDirective, DropdownMenuDirective, DropdownToggleDirective, HeaderComponent, HeaderNavComponent, HeaderTogglerDirective, IBreadcrumbItem, SidebarToggleDirective, ShadowOnScrollDirective } from '@coreui/angular';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { cilBell, cilMenu, cilTask, cilSettings, cilAccountLogout, cilX, cilSun, cilMoon, cilContrast, cilPaperclip, cilCommentBubble, cilTrash } from '@coreui/icons';
import { IconDirective } from '@coreui/icons-angular';
import { Me } from '../../../interface/user.interface';
import { TimeAgoPipe } from './../../../pipes/time-ago.pipe';
import { NotificationWebSocketService } from './../../../services/websocket.service';
import { NotificationService } from './../../../services/notification.service';
import { Notification } from '../../../interface/notification.interface';
import { environment } from '../../../../environments/environment';
import { LayoutButtonSearchComponent } from './layout-button-search/layout-button-search.component';

@Component({
  selector: 'app-default-header',
  templateUrl: './default-header.component.html',
  styleUrl: './default-header.component.scss',
  imports: [
    ContainerComponent,
    HeaderTogglerDirective,
    SidebarToggleDirective,
    IconDirective,
    HeaderNavComponent,
    RouterLink,
    NgTemplateOutlet,
    BreadcrumbComponent,
    BreadcrumbItemComponent,
    HeaderComponent,
    ShadowOnScrollDirective,
    DropdownComponent,
    DropdownToggleDirective,
    AvatarComponent,
    DropdownMenuDirective,
    DropdownItemDirective,
    BadgeComponent,
    TimeAgoPipe,
    LayoutButtonSearchComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DefaultHeaderComponent implements OnInit {
  @Input()
  public user!: Me;
  @Output()
  protected openModal = new EventEmitter<any>();
  protected apiUrl = environment.apiUrl;
  protected readonly isTestEnvironment = inject(DOCUMENT).location?.hostname != 'portal.metaro.com.br';
  readonly icons = { cilBell, cilMenu, cilTask, cilSettings, cilAccountLogout, cilX, cilPaperclip, cilCommentBubble, cilTrash };
  readonly sidebarId = input('sidebar1');
  protected readonly breadcrumbs = signal<IBreadcrumbItem[]>([]);
  readonly #colorModeService = inject(ColorModeService);
  readonly colorMode = this.#colorModeService.colorMode;
  readonly colorModes = [
    { name: 'light', text: 'Claro', icon: cilSun },
    { name: 'dark', text: 'Escuro', icon: cilMoon },
    { name: 'auto', text: 'Automático', icon: cilContrast }
  ];

  constructor(
    protected websocket: NotificationWebSocketService,
    protected notificationService: NotificationService,
    protected router: Router
  ) {
    this.updateBreadcrumbs(this.router.url);
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(),
    ).subscribe((event) => this.updateBreadcrumbs(event.urlAfterRedirects));
  }

  public ngOnInit(): void {
    let theme = this.colorModes.find(mode => localStorage.getItem('theme')?.includes(mode.name))?.name ?? 'light';
    this.colorMode.set(theme);

    if (theme == 'auto') theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    document.documentElement.setAttribute('data-coreui-theme', theme);
  }

  public getIcon(): Array<string> {
    const currentMode = this.colorMode();
    return this.colorModes.find(mode => mode.name === currentMode)?.icon ?? cilSun;
  }

  public openNotification(notification: Notification) {
    if (notification.actionUrl) this.router.navigateByUrl(notification.actionUrl);

    if (notification.autoDelete) {
      this.notificationService.delete(notification.id).subscribe(() => {
        this.websocket.removeLocal(notification.id);
      });
      return;
    }

    if (!notification.viewed) {
      this.notificationService.markAsViewed(notification.id).subscribe(() => {
        this.websocket.markAsViewedLocal(notification.id);
      });
    }
  }

  public openProjectSearchModal(): void {
    this.openModal.emit();
  }

  public markAllAsViewed(): void {
    this.notificationService.markAllAsViewed().subscribe();
  }

  private updateBreadcrumbs(rawUrl: string): void {
    const url = rawUrl.split(/[?#]/, 1)[0].replace(/\/$/, '');
    const memorandoRoot = '/general/memorando';
    if (url === memorandoRoot || url.startsWith(`${memorandoRoot}/`)) {
      const segments = url.slice(memorandoRoot.length).split('/').filter(Boolean);
      const items: IBreadcrumbItem[] = [
        { label: 'Home', url: '/' },
        { label: 'Geral' },
        { label: 'Memorando', url: memorandoRoot },
      ];
      if (segments[0]) items.push({ label: 'Visualização', url: `${memorandoRoot}/${segments[0]}` });
      if (segments[1] === 'edit') items.push({ label: 'Edição' });
      this.breadcrumbs.set(items);
      return;
    }

    const root = '/qualidade/checklist';
    if (url !== root && !url.startsWith(`${root}/`)) {
      // Read the snapshot as well as navigation events so direct visits render immediately.
      const items: IBreadcrumbItem[] = [];
      let route = this.router.routerState.snapshot.root;
      let path = '';
      while (true) {
        const child = route.children.find(child => child.outlet === PRIMARY_OUTLET);
        if (!child) break;
        path += '/' + child.url.map(segment => segment.path).join('/');
        items.push({ label: child.data['title'] ?? child.title ?? '', url: path });
        route = child;
      }
      this.breadcrumbs.set(items.filter((item, index) =>
        item.label && ((typeof item.url === 'string' && item.url.endsWith('/')) || index === items.length - 1)));
      return;
    }

    const items: IBreadcrumbItem[] = [
      { label: 'Home', url: '/' },
      { label: 'Checklist', url: root },
    ];
    const segments = url.slice(root.length).split('/').filter(Boolean);

    if (segments[0] === 'models') {
      items.push({ label: 'Modelos', url: `${root}/models` });
      if (segments[1] === 'new') items.push({ label: 'Novo modelo' });
      else if (segments[1]) items.push({ label: 'Editar modelo' });
    } else if (segments[0] === 'new') {
      items.push({ label: 'Novo checklist' });
    } else if (segments[0]) {
      items.push({ label: 'Inspeção', url: `${root}/${segments[0]}` });
      if (segments[1] === 'edit') items.push({ label: 'Editar checklist' });
    }

    this.breadcrumbs.set(items);
  }
}
