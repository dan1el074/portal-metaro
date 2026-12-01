package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.modules.pcp.orderdate.dto.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.UUID;
import br.com.metaro.portal.core.services.UserService;

@Validated
@RestController
@RequestMapping("/api/pcp/order-date-change")
@PreAuthorize("hasAnyRole('ROLE_ADMIN','ROLE_ORDER_DATE_CHANGE')")
public class OrderDateController {
    private final OrderDateService service;
    private final OrderDateJobService jobs;
    private final UserService users;

    public OrderDateController(OrderDateService service, OrderDateJobService jobs, UserService users) {
        this.service = service;
        this.jobs = jobs;
        this.users = users;
    }

    @GetMapping
    public List<OrderDateItemDto> findByLotNumber(@RequestParam @Positive Long lotNumber) {
        return service.findByLotNumber(lotNumber);
    }

    @PostMapping("/jobs")
    public OrderDateJobDto startJob(@RequestBody @Valid OrderDateBatchRequestDto request) {
        return jobs.start(users.authenticate().getId(), request);
    }

    @GetMapping("/jobs/active")
    public OrderDateJobDto activeJob() { return jobs.active(users.authenticate().getId()); }

    @GetMapping("/jobs/{jobId}")
    public OrderDateJobDto getJob(@PathVariable UUID jobId) { return jobs.get(users.authenticate().getId(), jobId); }

    @PostMapping("/jobs/{jobId}/acknowledge")
    public void acknowledge(@PathVariable UUID jobId) { jobs.acknowledge(users.authenticate().getId(), jobId); }

    @PostMapping("/jobs/{jobId}/close-progress")
    public OrderDateJobDto closeProgress(@PathVariable UUID jobId) {
        return jobs.closeProgress(users.authenticate().getId(), jobId);
    }
}
