package br.com.metaro.portal.modules.general.schedule.dto;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleGroup;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleKind;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleGroupDto {
    private Long id;
    private String name;
    private ScheduleKind kind;
    private String color;

    public ScheduleGroupDto(ScheduleGroup group) {
        this(group.getId(), group.getName(), group.getKind(), group.getColor());
    }
}
