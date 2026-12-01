package br.com.metaro.portal.modules.pcp.orderdate.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;
import java.util.List;
import java.util.UUID;

@Getter
@AllArgsConstructor
public class OrderDateJobDto {
    private UUID jobId;
    private long lotNumber;
    private long revision;
    private boolean completed;
    private List<Row> rows;

    @Getter
    @AllArgsConstructor
    public static class Row {
        private OrderDateItemDto item;
        private String status;
        private String message;
        private String finalDate;
    }
}
