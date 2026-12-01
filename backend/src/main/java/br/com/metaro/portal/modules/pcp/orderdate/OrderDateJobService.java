package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.config.websocket.NotificationSessionManager;
import br.com.metaro.portal.core.services.exceptions.ResourceNotFoundException;
import br.com.metaro.portal.core.services.exceptions.UnprocessableEntityException;
import br.com.metaro.portal.modules.pcp.orderdate.dto.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.TextMessage;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderDateJobService {
    private final OrderDateService orders;
    private final TaskScheduler scheduler;
    private final NotificationSessionManager sessions;
    private final ObjectMapper mapper;
    private final OrderDateCompletionNotifier notifier;
    private final Map<UUID, Job> jobs = new ConcurrentHashMap<>();

    public synchronized OrderDateJobDto start(Long userId, OrderDateBatchRequestDto request) {
        if (jobs.values().stream().anyMatch(job -> job.userId.equals(userId) && !job.completed)) {
            throw new UnprocessableEntityException("Você já possui uma alteração de datas em andamento.");
        }
        var ids = new HashSet<>(request.getOrderIds());
        var items = orders.findByLotNumber(request.getLotNumber()).stream()
                .filter(item -> ids.contains(item.getOrderId())).toList();
        if (items.isEmpty() || items.size() != ids.size()) {
            throw new UnprocessableEntityException("Uma ou mais ordens não pertencem ao lote. Consulte o lote novamente.");
        }
        var job = new Job(userId, request.getLotNumber(), request.getDays(), items);
        jobs.put(job.id, job);
        try {
            scheduler.schedule(() -> execute(job), Instant.now().plusSeconds(1));
        } catch (RuntimeException exception) {
            jobs.remove(job.id);
            throw exception;
        }
        return snapshot(job);
    }

    public OrderDateJobDto get(Long userId, UUID jobId) { return snapshot(ownedJob(userId, jobId)); }

    public void acknowledge(Long userId, UUID jobId) {
        Job job = jobs.get(jobId);
        if (job == null) return;
        if (!job.userId.equals(userId)) throw new ResourceNotFoundException();
        synchronized (job) {
            if (!job.completed) throw new UnprocessableEntityException("O processamento ainda não foi concluído.");
            notifier.acknowledge(userId, jobId);
            job.acknowledged = true;
            jobs.remove(jobId, job);
        }
    }

    public OrderDateJobDto active(Long userId) {
        return jobs.values().stream().filter(job -> job.userId.equals(userId) && !job.completed)
                .findFirst().map(this::snapshot).orElse(null);
    }

    // This flag is set only by an explicit close of the progress modal, never by a disconnect.
    public OrderDateJobDto closeProgress(Long userId, UUID jobId) {
        var job = ownedJob(userId, jobId);
        synchronized (job) { job.notifyWhenFinished = true; }
        notifyIfRequested(job);
        return snapshot(job);
    }

    private void execute(Job job) {
        for (int index = 0; index < job.rows.size(); index++) {
            var row = job.rows.get(index);
            updateRow(job, index, new OrderDateJobDto.Row(row.getItem(), "running", null, null));
            try {
                var request = new OrderDateChangeDto();
                request.setDays(job.days);
                request.setCurrentFinalDate(LocalDate.parse(row.getItem().getFinalDate().substring(0, 10)));
                var result = orders.changeOrderDate(row.getItem().getOrderId(), request);
                updateRow(job, index, new OrderDateJobDto.Row(row.getItem(), "success", "Datas atualizadas", result.getFinalDate().toString()));
            } catch (Exception exception) {
                log.warn("Falha ao alterar a ordem {} no processamento {}", row.getItem().getOrderId(), job.id, exception);
                updateRow(job, index, new OrderDateJobDto.Row(row.getItem(), "error",
                        exception.getMessage() == null ? "Não foi possível alterar a ordem." : exception.getMessage(), null));
            }
        }
        synchronized (job) { job.completed = true; job.revision++; }
        publish(job);
        notifyIfRequested(job);
    }

    private void updateRow(Job job, int index, OrderDateJobDto.Row row) {
        synchronized (job) { job.rows.set(index, row); job.revision++; }
        publish(job);
    }

    private void notifyIfRequested(Job job) {
        synchronized (job) {
            if (!job.completed || !job.notifyWhenFinished || job.notified || job.acknowledged) return;
            long success = job.rows.stream().filter(row -> row.getStatus().equals("success")).count();
            try {
                notifier.notifyCompletion(job.userId, job.id, success, job.rows.size() - success);
                job.notified = true;
            } catch (Exception exception) {
                log.error("Falha ao notificar a conclusão do processamento {}", job.id, exception);
                scheduler.schedule(() -> notifyIfRequested(job), Instant.now().plusSeconds(10));
            }
        }
    }

    private void publish(Job job) {
        try {
            var message = new TextMessage(mapper.writeValueAsString(Map.of("type", "ORDER_DATE_PROGRESS", "job", snapshot(job))));
            for (var session : sessions.getSessions(job.userId)) {
                try {
                    synchronized (session) { if (session.isOpen()) session.sendMessage(message); }
                } catch (Exception exception) {
                    log.debug("Não foi possível enviar progresso da alteração de OF", exception);
                }
            }
        } catch (Exception exception) {
            // A failed progress delivery must never interrupt ERP processing.
            log.warn("Falha ao publicar progresso do processamento {}", job.id, exception);
        }
    }

    private OrderDateJobDto snapshot(Job job) {
        synchronized (job) {
            return new OrderDateJobDto(job.id, job.lotNumber, job.revision, job.completed, List.copyOf(job.rows));
        }
    }

    private Job ownedJob(Long userId, UUID jobId) {
        Job job = jobs.get(jobId);
        if (job == null || !job.userId.equals(userId)) throw new ResourceNotFoundException();
        return job;
    }

    private static class Job {
        final UUID id = UUID.randomUUID();
        final Long userId;
        final long lotNumber;
        final int days;
        final List<OrderDateJobDto.Row> rows;
        long revision;
        volatile boolean completed;
        boolean notifyWhenFinished;
        boolean notified;
        boolean acknowledged;

        Job(Long userId, long lotNumber, int days, List<OrderDateItemDto> items) {
            this.userId = userId;
            this.lotNumber = lotNumber;
            this.days = days;
            this.rows = new ArrayList<>(items.stream().map(item -> new OrderDateJobDto.Row(item, "pending", null, null)).toList());
        }
    }
}
