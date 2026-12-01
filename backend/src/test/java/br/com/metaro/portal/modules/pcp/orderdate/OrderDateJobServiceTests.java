package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.config.websocket.NotificationSessionManager;
import br.com.metaro.portal.core.services.exceptions.ResourceNotFoundException;
import br.com.metaro.portal.core.services.exceptions.UnprocessableEntityException;
import br.com.metaro.portal.modules.pcp.orderdate.dto.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.WebSocketSession;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class OrderDateJobServiceTests {
    private OrderDateService orders;
    private TaskScheduler scheduler;
    private NotificationSessionManager sessions;
    private OrderDateCompletionNotifier notifier;
    private OrderDateJobService jobs;

    @BeforeEach
    void setup() throws Exception {
        orders = mock(OrderDateService.class);
        scheduler = mock(TaskScheduler.class);
        sessions = mock(NotificationSessionManager.class);
        notifier = mock(OrderDateCompletionNotifier.class);
        var mapper = new ObjectMapper();
        jobs = new OrderDateJobService(orders, scheduler, sessions, mapper, notifier);
        when(sessions.getSessions(anyLong())).thenReturn(Set.of());
        when(orders.findByLotNumber(123)).thenReturn(List.of(
                mapper.readValue("{\"orderId\":1,\"orderNumber\":101,\"lotNumber\":123,\"finalDate\":\"2026-11-02T00:00:00\"}", OrderDateItemDto.class),
                mapper.readValue("{\"orderId\":2,\"orderNumber\":102,\"lotNumber\":123,\"finalDate\":\"2026-11-03T00:00:00\"}", OrderDateItemDto.class)));
        when(orders.changeOrderDate(anyLong(), any())).thenAnswer(invocation ->
                new OrderDateResultDto(invocation.getArgument(0), LocalDate.of(2026, 11, 9)));
    }

    @Test
    void acknowledgesBeforeExecutionAndSchedulesForOneSecondLater() {
        Instant before = Instant.now();
        var job = jobs.start(10L, request());
        var time = ArgumentCaptor.forClass(Instant.class);
        verify(scheduler).schedule(any(Runnable.class), time.capture());
        assertThat(time.getValue()).isBetween(before.plusSeconds(1), Instant.now().plusSeconds(1));
        assertThat(job.isCompleted()).isFalse();
        assertThat(job.getRows()).allSatisfy(row -> assertThat(row.getStatus()).isEqualTo("pending"));
        verify(orders, never()).changeOrderDate(anyLong(), any());
        worker().run();
        var finished = jobs.get(10L, job.getJobId());
        assertThat(finished.isCompleted()).isTrue();
        assertThat(finished.getRows()).allSatisfy(row -> assertThat(row.getStatus()).isEqualTo("success"));
        var sequence = inOrder(orders);
        sequence.verify(orders).findByLotNumber(123);
        sequence.verify(orders).changeOrderDate(eq(1L), any());
        sequence.verify(orders).changeOrderDate(eq(2L), any());
        verifyNoInteractions(notifier);
    }

    @Test
    void closesWithoutCancellingAndNotifiesOnceAfterAllOrdersIncludingFailures() {
        when(orders.changeOrderDate(eq(1L), any())).thenThrow(new IllegalStateException("Ordem bloqueada"));
        var job = jobs.start(10L, request());
        jobs.closeProgress(10L, job.getJobId());
        verifyNoInteractions(notifier);
        worker().run();
        var finished = jobs.get(10L, job.getJobId());
        assertThat(finished.getRows().get(0).getStatus()).isEqualTo("error");
        assertThat(finished.getRows().get(0).getMessage()).isEqualTo("Ordem bloqueada");
        assertThat(finished.getRows().get(1).getStatus()).isEqualTo("success");
        verify(notifier).notifyCompletion(10L, job.getJobId(), 1L, 1L);
        jobs.closeProgress(10L, job.getJobId());
        verifyNoMoreInteractions(notifier);
    }

    @Test
    void closeRacingWithCompletionStillGeneratesNotification() {
        var job = jobs.start(10L, request());
        worker().run();
        jobs.closeProgress(10L, job.getJobId());
        verify(notifier).notifyCompletion(10L, job.getJobId(), 2L, 0L);
    }

    @Test
    void usersCannotReadOrCloseEachOthersJobs() {
        var job = jobs.start(10L, request());
        assertThatThrownBy(() -> jobs.get(20L, job.getJobId())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> jobs.closeProgress(20L, job.getJobId())).isInstanceOf(ResourceNotFoundException.class);
        assertThat(jobs.active(20L)).isNull();
        assertThat(jobs.active(10L).getJobId()).isEqualTo(job.getJobId());
    }

    @Test
    void preventsConcurrentDuplicateSubmissionsFromSameUser() {
        jobs.start(10L, request());
        assertThatThrownBy(() -> jobs.start(10L, request())).isInstanceOf(UnprocessableEntityException.class);
        verify(scheduler, times(1)).schedule(any(Runnable.class), any(Instant.class));
    }

    @Test
    void websocketDeliveryFailureDoesNotStopErpProcessing() throws Exception {
        var session = mock(WebSocketSession.class);
        when(session.isOpen()).thenReturn(true);
        doThrow(new java.io.IOException("Disconnected")).when(session).sendMessage(any());
        when(sessions.getSessions(10L)).thenReturn(Set.of(session));
        var job = jobs.start(10L, request());
        worker().run();
        assertThat(jobs.get(10L, job.getJobId()).isCompleted()).isTrue();
        verify(orders, times(2)).changeOrderDate(anyLong(), any());
        verifyNoInteractions(notifier);
    }

    @Test
    void validatesSelectionAgainstAuthoritativeErpLot() {
        var request = request();
        request.setOrderIds(List.of(999L));
        assertThatThrownBy(() -> jobs.start(10L, request)).isInstanceOf(UnprocessableEntityException.class);
        verifyNoInteractions(scheduler);
    }

    @Test
    void retainsPendingSummaryUntilViewedThenDiscardsJobAndNotification() {
        var job = jobs.start(10L, request());
        jobs.closeProgress(10L, job.getJobId());
        worker().run();
        assertThat(jobs.get(10L, job.getJobId()).isCompleted()).isTrue();
        jobs.acknowledge(10L, job.getJobId());
        verify(notifier).acknowledge(10L, job.getJobId());
        assertThatThrownBy(() -> jobs.get(10L, job.getJobId())).isInstanceOf(ResourceNotFoundException.class);
        jobs.acknowledge(10L, job.getJobId());
        verify(notifier, times(1)).acknowledge(10L, job.getJobId());
    }

    @Test
    void discardsViewedResultEvenWhenNoNotificationWasRequested() {
        var job = jobs.start(10L, request());
        worker().run();
        jobs.acknowledge(10L, job.getJobId());
        verify(notifier).acknowledge(10L, job.getJobId());
        verify(notifier, never()).notifyCompletion(anyLong(), any(), anyLong(), anyLong());
        assertThatThrownBy(() -> jobs.get(10L, job.getJobId())).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void preventsAcknowledgingAnotherUsersJobOrDiscardingUnfinishedWork() {
        var job = jobs.start(10L, request());
        assertThatThrownBy(() -> jobs.acknowledge(20L, job.getJobId())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> jobs.acknowledge(10L, job.getJobId())).isInstanceOf(UnprocessableEntityException.class);
        assertThat(jobs.get(10L, job.getJobId()).isCompleted()).isFalse();
        verifyNoInteractions(notifier);
    }

    private Runnable worker() {
        var task = ArgumentCaptor.forClass(Runnable.class);
        verify(scheduler).schedule(task.capture(), any(Instant.class));
        return task.getValue();
    }

    private OrderDateBatchRequestDto request() {
        var request = new OrderDateBatchRequestDto();
        request.setLotNumber(123L);
        request.setDays(5);
        request.setOrderIds(List.of(1L, 2L));
        return request;
    }
}
