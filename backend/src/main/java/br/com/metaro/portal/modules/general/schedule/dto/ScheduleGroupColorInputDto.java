package br.com.metaro.portal.modules.general.schedule.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ScheduleGroupColorInputDto {
    @NotBlank
    @Pattern(regexp = "^#[0-9a-fA-F]{6}$", message = "Informe uma cor hexadecimal válida.")
    private String color;
}
