package br.com.metaro.portal.modules.general.schedule.dto;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleKind;
import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleGroupInputDto {
    @NotBlank
    @Size(max = 100)
    private String name;

    @NotNull
    private ScheduleKind kind;

    @Pattern(regexp = "^#[0-9a-fA-F]{6}$", message = "Informe uma cor hexadecimal válida.")
    private String color;
}
