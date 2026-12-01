import { UserSummary } from "./user.interface";
import { OrderDateJob } from './order-date-change.interface';

export interface Notification {
  id: number;
  message: string;
  actionUrl?: string;
  viewed: boolean;
  autoDelete: boolean;
  type: string;
  referenceId: number;
  createdBy: UserSummary;
  createdAt: string;
}

export interface NotificationSocketMessage {
  type: 'NEW_NOTIFICATION' | 'UNREAD_COUNT_UPDATED' | 'NOTIFICATION_VIEWED' | 'ALL_NOTIFICATIONS_VIEWED' | 'NOTIFICATION_REMOVED' | 'NOTIFICATION_REFERENCE_REMOVED' | 'FORCE_LOGOUT' | 'ORDER_DATE_PROGRESS';
  job?: OrderDateJob;
  notification?: Notification;
  unreadCount: number;
  notificationId?: number;
  referenceId?: number;
}

