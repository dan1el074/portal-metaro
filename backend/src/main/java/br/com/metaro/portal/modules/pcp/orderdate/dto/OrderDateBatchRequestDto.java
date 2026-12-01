package br.com.metaro.portal.modules.pcp.orderdate.dto;

import jakarta.validation.constraints.*;
import lombok.Getter;
import lombok.Setter;
import java.util.List;

@Getter
@Setter
public class OrderDateBatchRequestDto {
    @NotNull @Positive
    private Long lotNumber;
    @NotNull @Min(-100) @Max(100)
    private Integer days;
    @NotEmpty
    private List<@NotNull @Positive Long> orderIds;

    @AssertTrue(message = "A quantidade de dias deve ser diferente de zero.")
    public boolean isNonZeroDays() { return days == null || days != 0; }
}
