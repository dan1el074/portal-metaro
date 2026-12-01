package br.com.metaro.portal.modules.pcp.orderdate.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;
import java.time.LocalDate;

@Getter
@AllArgsConstructor
public class OrderDateResultDto {
    private Long orderId;
    private LocalDate finalDate;
}
