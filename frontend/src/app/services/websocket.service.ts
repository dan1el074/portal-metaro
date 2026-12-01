import { Injectable, NgZone, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { ToastrService } from './toast.service';
import { Notification, NotificationSocketMessage } from './../interface/notification.interface';
import { UserService } from './user.service';
import { Subject } from 'rxjs';
import { OrderDateJob } from '../interface/order-date-change.interface';

@Injectable({
  providedIn: 'root'
})
export class NotificationWebSocketService {
  public readonly orderDateProgress$ = new Subject<OrderDateJob>();
  public readonly connected$ = new Subject<void>();
  private socket: WebSocket | null = null;
  private reconnectTimeout: any = null;
  private manualDisconnect = false;
  public notifications = signal<Notification[]>([]);
  public unreadCount = signal<number>(0);

  constructor(
    private toasterService: ToastrService,
    private userService: UserService,
    private router: Router,
    private ngZone: NgZone
  ) {}

  public connect() {
    this.manualDisconnect = false;

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const wsBaseUrl = environment.apiUrl.replace(/^http/, 'ws');
    const wsUrl = `${wsBaseUrl}/ws/notifications`;

    this.socket = new WebSocket(wsUrl);
    this.socket.onopen = () => this.ngZone.run(() => this.connected$.next());

    this.socket.onmessage = (event) => {
      this.ngZone.run(() => {
        const data: NotificationSocketMessage = JSON.parse(event.data);

        if (data.type === 'ORDER_DATE_PROGRESS' && data.job) {
          this.orderDateProgress$.next(data.job);
          return;
        }

        if (data.type === 'FORCE_LOGOUT') {
          this.handleUnauthorized();
          return;
        }

        if (data.type === 'NEW_NOTIFICATION' && data.notification) {
          this.notifications.update(current => [data.notification!, ...current]);
          this.unreadCount.set(data.unreadCount);
          this.toasterService.info(data.notification.message, 'Nova notificação');
          return;
        }

        if (data.type === 'UNREAD_COUNT_UPDATED') {
          this.unreadCount.set(data.unreadCount);
          return;
        }

        if (data.type === 'NOTIFICATION_VIEWED' && data.notificationId != null) {
          this.markAsViewedLocal(data.notificationId);
          this.unreadCount.set(data.unreadCount);
          return;
        }

        if (data.type === 'NOTIFICATION_REMOVED' && data.notificationId != null) {
          this.removeLocal(data.notificationId);
          this.unreadCount.set(data.unreadCount);
          return;
        }

        if (data.type === 'NOTIFICATION_REFERENCE_REMOVED' && data.referenceId != null) {
          this.removeByReference(data.referenceId);
          this.unreadCount.set(data.unreadCount);
          return;
        }

        if (data.type === 'ALL_NOTIFICATIONS_VIEWED') {
          this.markAllAsViewedLocal();
          return;
        }
      });
    };

    this.socket.onclose = () => {
      console.warn('WebSocket fechado');
      this.socket = null;

      if (this.manualDisconnect) return;

      this.reconnectTimeout = setTimeout(() => {
        this.connect();
      }, 3000);
    };

    this.socket.onerror = () => {
      console.error('Erro ao conectar WebSocket');
    };
  }

  public disconnect() {
    this.manualDisconnect = true;

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    this.socket?.close();
    this.socket = null;
  }

  public setInitialNotifications(list: Notification[]) {
    this.notifications.set(list);
  }

  public setInitialUnreadCount(count: number) {
    this.unreadCount.set(count);
  }

  public markAsViewedLocal(notificationId: number) {
    this.notifications.update(list =>
      list.map(n => n.id === notificationId ? { ...n, viewed: true } : n)
    );
    this.recalculateNotificationCount();
  }

  public markAllAsViewedLocal() {
    this.notifications.update(list =>
      list.filter(n => !n.autoDelete).map(n => ({ ...n, viewed: true }))
    );

    this.unreadCount.set(0);
  }

  public removeLocal(notificationId: number) {
    this.notifications.update(list => list.filter(n => n.id !== notificationId));
    this.recalculateNotificationCount();
  }

  public removeByReference(referenceId: number) {
    this.notifications.update(list => list.filter(n => n.referenceId !== referenceId));
    this.recalculateNotificationCount();
  }

  private recalculateNotificationCount(): void {
    const unread = this.notifications().filter(n => !n.viewed).length;
    this.unreadCount.set(unread);
  }

  private handleUnauthorized(): void {
    this.disconnect();
    this.userService.clearUser();
    this.toasterService.info('Sua sessão foi desconectada por um administrador.');
    this.router.navigateByUrl('/login');
  }
}
