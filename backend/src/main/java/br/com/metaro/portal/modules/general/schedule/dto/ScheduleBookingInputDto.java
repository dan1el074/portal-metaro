package br.com.metaro.portal.modules.general.schedule.dto;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleRecurrence;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleBookingInputDto {
    @NotBlank
    @Size(max = 160)
    private String title;

    @NotNull
    @Positive
    private Long resourceId;

    @NotNull
    private LocalDateTime start;

    @NotNull
    private LocalDateTime end;

    private boolean allDay;
    private Long version;

    @Size(max = 2000)
    private String description;

    @NotNull
    private ScheduleRecurrence recurrence = ScheduleRecurrence.NONE;

    @PositiveOrZero
    private Long occurrenceIndex = 0L;

    public ScheduleBookingInputDto(
        String title,
        Long resourceId,
        LocalDateTime start,
        LocalDateTime end,
        boolean allDay,
        Long version,
        String description
    ) {
        this(title, resourceId, start, end, allDay, version, description, ScheduleRecurrence.NONE, 0L);
    }
}
