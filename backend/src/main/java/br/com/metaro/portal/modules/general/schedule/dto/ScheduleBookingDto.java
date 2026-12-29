package br.com.metaro.portal.modules.general.schedule.dto;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleBooking;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleRecurrence;
import java.time.LocalDateTime;
import lombok.*;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleBookingDto {
    private Long id;
    private String title;
    private Long resourceId;
    private LocalDateTime start;
    private LocalDateTime end;
    private boolean allDay;
    private Long version;
    private String description;
    private Long createdById;
    private String createdByName;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private ScheduleRecurrence recurrence;
    private Long occurrenceIndex;
    private boolean canEdit;

    public ScheduleBookingDto(
        ScheduleBooking booking,
        LocalDateTime start,
        LocalDateTime end,
        Long occurrenceIndex,
        boolean canEdit
    ) {
        this(
            booking.getId(),
            booking.getTitle(),
            booking.getResource().getId(),
            start,
            end,
            booking.isAllDay(),
            booking.getVersion(),
            booking.getDescription(),
            booking.getCreatedBy() == null ? null : booking.getCreatedBy().getId(),
            booking.getCreatedBy() == null ? null : booking.getCreatedBy().getName(),
            booking.getCreatedAt(),
            booking.getUpdatedAt(),
            booking.getRecurrence(),
            occurrenceIndex,
            canEdit
        );
    }
}
