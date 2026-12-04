package br.com.metaro.portal.modules.pcp.orderdate.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Getter;
import lombok.NoArgsConstructor;
import java.math.BigDecimal;

@Getter
@NoArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class OrderDateItemDto {
    @JsonAlias("id_ordem")
    private Long orderId;
    @JsonAlias("num_ordem")
    private Long orderNumber;
    @JsonAlias("num_lote")
    private Long lotNumber;
    @JsonAlias("descricao")
    private String description;
    @JsonAlias("quantidade")
    private BigDecimal quantity;
    @JsonAlias("dt_inicial")
    private String initialDate;
    @JsonAlias("dt_final")
    private String finalDate;
}
