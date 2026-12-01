package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.core.entities.NotificationType;
import br.com.metaro.portal.core.repositories.UserRepository;
import br.com.metaro.portal.core.repositories.NotificationRepository;
import br.com.metaro.portal.core.services.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OrderDateCompletionNotifier {
    private final UserRepository users;
    private final NotificationService notifications;
    private final NotificationRepository notificationRepository;

    @Transactional
    public void notifyCompletion(Long userId, UUID jobId, long success, long failures) {
        var user = users.getReferenceById(userId);
        notifications.create("Alteração de datas de OF concluída: " + success + " com sucesso e " + failures + " com falha.",
                "/pcp/order-date-change?job=" + jobId, true, NotificationType.EVENT, null, user, user);
    }

    @Transactional
    public void acknowledge(Long userId, UUID jobId) {
        notificationRepository.findByUserIdAndActionUrl(userId, "/pcp/order-date-change?job=" + jobId)
                .forEach(notification -> notifications.delete(notification.getId(), userId));
    }
}
