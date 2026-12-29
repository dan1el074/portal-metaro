package br.com.metaro.portal.modules.general.schedule.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.time.LocalTime;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleSettingsInputDto {
    @NotNull
    private LocalTime openingTime;

    @NotNull
    private LocalTime closingTime;

    @NotNull
    @PositiveOrZero
    private Long version;

    private LocalTime workStartTime;
    private LocalTime workEndTime;

    public ScheduleSettingsInputDto(LocalTime openingTime, LocalTime closingTime, Long version) {
        this(openingTime, closingTime, version, null, null);
    }
}
