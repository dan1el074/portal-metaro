package br.com.metaro.portal.modules.general.schedule.dto;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleSettings;
import java.time.LocalTime;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleSettingsDto {
    private LocalTime openingTime;
    private LocalTime closingTime;
    private Long version;
    private LocalTime workStartTime;
    private LocalTime workEndTime;

    public ScheduleSettingsDto(ScheduleSettings settings) {
        this(
            settings.getOpeningTime(),
            settings.getClosingTime(),
            settings.getVersion(),
            settings.getWorkStartTime(),
            settings.getWorkEndTime()
        );
    }
}
