package br.com.metaro.portal.modules.general.schedule.dto;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleStateDto {
    private int schema;
    private List<ScheduleGroupDto> groups;
    private List<ScheduleResourceDto> resources;
    private List<ScheduleBookingDto> bookings;
    private ScheduleSettingsDto settings;
}
