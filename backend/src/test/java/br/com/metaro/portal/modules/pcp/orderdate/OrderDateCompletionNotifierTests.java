package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.core.entities.*;
import br.com.metaro.portal.core.repositories.*;
import br.com.metaro.portal.core.services.NotificationService;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.UUID;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class OrderDateCompletionNotifierTests {
    @Test
    void createsNotificationThatDisappearsOnClick() {
        var users = mock(UserRepository.class);
        var notifications = mock(NotificationService.class);
        var repository = mock(NotificationRepository.class);
        var user = new User();
        var id = UUID.randomUUID();
        when(users.getReferenceById(10L)).thenReturn(user);
        new OrderDateCompletionNotifier(users, notifications, repository).notifyCompletion(10L, id, 2, 1);
        verify(notifications).create(anyString(), eq("/pcp/order-date-change?job=" + id),
                eq(true), eq(NotificationType.EVENT), isNull(), same(user), same(user));
    }

    @Test
    void acknowledgementRemovesExistingNotificationsForThisUserAndJob() {
        var users = mock(UserRepository.class);
        var notifications = mock(NotificationService.class);
        var repository = mock(NotificationRepository.class);
        var id = UUID.randomUUID();
        var notification = new Notification();
        notification.setId(42L);
        when(repository.findByUserIdAndActionUrl(10L, "/pcp/order-date-change?job=" + id)).thenReturn(List.of(notification));
        new OrderDateCompletionNotifier(users, notifications, repository).acknowledge(10L, id);
        verify(notifications).delete(42L, 10L);
        verifyNoMoreInteractions(notifications);
    }
}
