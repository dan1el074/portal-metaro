package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.modules.pcp.orderdate.dto.*;
import org.springframework.stereotype.Service;
import java.util.List;

@Service
public class OrderDateService {
    private final OrderDateClient client;

    public OrderDateService(OrderDateClient client) {
        this.client = client;
    }

    public List<OrderDateItemDto> findByLotNumber(long lotNumber) {
        return client.findByLotNumber(lotNumber);
    }

    // Serialize ERP writes across requests handled by this application instance as well.
    public synchronized OrderDateResultDto changeOrderDate(long orderId, OrderDateChangeDto request) {
        if (request.getDays() == null || request.getDays() == 0 || Math.abs((long) request.getDays()) > 100
                || request.getCurrentFinalDate() == null) {
            throw new IllegalArgumentException("Informe de -100 a 100 dias úteis, exceto zero, e uma data final válida.");
        }
        var date = client.calculateDate(request.getCurrentFinalDate(), request.getDays());
        return client.changeOrderDate(orderId, date);
    }
}
