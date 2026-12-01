package br.com.metaro.portal.modules.pcp.orderdate.dto;

import jakarta.validation.constraints.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDate;

@Getter
@Setter
public class OrderDateChangeDto {
    @NotNull
    private LocalDate currentFinalDate;
    @NotNull
    @Min(-100)
    @Max(100)
    private Integer days;

    @AssertTrue(message = "A quantidade de dias deve ser diferente de zero.")
    public boolean isNonZeroDays() {
        return days == null || days != 0;
    }
}
