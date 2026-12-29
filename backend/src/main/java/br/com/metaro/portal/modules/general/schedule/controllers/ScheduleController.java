package br.com.metaro.portal.modules.general.schedule.controllers;

import br.com.metaro.portal.modules.general.schedule.dto.*;
import br.com.metaro.portal.modules.general.schedule.services.ScheduleService;
import jakarta.validation.Valid;
import java.time.*;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/schedule")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class ScheduleController {

    private final ScheduleService service;

    @GetMapping
    public ScheduleStateDto load(
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime start,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime end
    ) {
        return service.load(start, end);
    }

    @PutMapping("/settings")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public ScheduleSettingsDto updateSettings(@Valid @RequestBody ScheduleSettingsInputDto input) {
        return service.updateSettings(input);
    }

    @PostMapping("/groups")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public ScheduleGroupDto createGroup(@Valid @RequestBody ScheduleGroupInputDto input) {
        return service.createGroup(input);
    }

    @PatchMapping("/groups/{id}/color")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public ScheduleGroupDto updateGroupColor(
        @PathVariable Long id,
        @Valid @RequestBody ScheduleGroupColorInputDto input
    ) {
        return service.updateGroupColor(id, input);
    }

    @PutMapping("/groups/{id}")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public ScheduleGroupDto updateGroup(@PathVariable Long id, @Valid @RequestBody ScheduleGroupUpdateDto input) {
        return service.updateGroup(id, input);
    }

    @DeleteMapping("/groups/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public void deleteGroup(@PathVariable Long id) {
        service.deleteGroup(id);
    }

    @PostMapping("/resources")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public ScheduleResourceDto createResource(@Valid @RequestBody ScheduleResourceInputDto input) {
        return service.createResource(input);
    }

    @PutMapping("/resources/{id}")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public ScheduleResourceDto updateResource(
        @PathVariable Long id,
        @Valid @RequestBody ScheduleResourceInputDto input
    ) {
        return service.updateResource(id, input);
    }

    @DeleteMapping("/resources/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_SCHEDULE_ADMIN')")
    public void deleteResource(@PathVariable Long id) {
        service.deleteResource(id);
    }

    @PostMapping("/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    public ScheduleBookingDto createBooking(@Valid @RequestBody ScheduleBookingInputDto input) {
        return service.createBooking(input);
    }

    @GetMapping("/bookings/{id}")
    public ScheduleBookingDto booking(@PathVariable Long id, @RequestParam(defaultValue = "0") Long occurrenceIndex) {
        return service.booking(id, occurrenceIndex);
    }

    @PutMapping("/bookings/{id}")
    public ScheduleBookingDto updateBooking(@PathVariable Long id, @Valid @RequestBody ScheduleBookingInputDto input) {
        return service.updateBooking(id, input);
    }

    @DeleteMapping("/bookings/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteBooking(
        @PathVariable Long id,
        @RequestParam Long version,
        @RequestParam(defaultValue = "0") Long occurrenceIndex,
        @RequestParam(defaultValue = "false") boolean allOccurrences
    ) {
        service.deleteBooking(id, version, occurrenceIndex, allOccurrences);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, String>> duplicate(DataIntegrityViolationException error) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(
            Map.of("error", "Já existe um cadastro com esses dados. Atualize a agenda.")
        );
    }
}
