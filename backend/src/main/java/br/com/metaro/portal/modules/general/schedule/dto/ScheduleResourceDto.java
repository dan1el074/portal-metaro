package br.com.metaro.portal.modules.general.schedule.dto;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleResource;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleResourceDto {
    private Long id;
    private String name;
    private Long groupId;
    private String patrimony;

    public ScheduleResourceDto(ScheduleResource resource) {
        this(
            resource.getId(),
            resource.getName(),
            resource.getGroup().getId(),
            resource.getPatrimony() == null ? "" : resource.getPatrimony()
        );
    }
}
