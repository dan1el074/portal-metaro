package br.com.metaro.portal.modules.general.schedule.dto;

import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleResourceInputDto {
    @NotBlank
    @Size(max = 120)
    private String name;

    @NotNull
    @Positive
    private Long groupId;

    @Size(max = 40)
    private String patrimony;
}
