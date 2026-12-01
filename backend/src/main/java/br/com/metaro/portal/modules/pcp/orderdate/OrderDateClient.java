package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.integration.focco.FoccoConfigService;
import br.com.metaro.portal.integration.focco.FoccoIntegrationException;
import br.com.metaro.portal.modules.pcp.orderdate.dto.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.*;
import org.springframework.web.util.UriComponentsBuilder;
import java.net.URI;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

@Component
public class OrderDateClient {
    private final FoccoConfigService config;
    private final ObjectMapper mapper;
    private final String lotEndpoint;
    private final String calendarEndpoint;
    private final String ordersEndpoint;
    private final RestTemplate restTemplate;

    public OrderDateClient(FoccoConfigService config, ObjectMapper mapper,
            @Value("${focco.module.order-date-lot}") String lotEndpoint,
            @Value("${focco.module.order-calendar}") String calendarEndpoint,
            @Value("${focco.module.manufacturing-orders}") String ordersEndpoint) {
        this.config = config;
        this.mapper = mapper;
        this.lotEndpoint = lotEndpoint;
        this.calendarEndpoint = calendarEndpoint;
        this.ordersEndpoint = ordersEndpoint;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(10_000);
        factory.setReadTimeout(30_000);
        this.restTemplate = new RestTemplate(factory);
    }

    public List<OrderDateItemDto> findByLotNumber(long lotNumber) {
        var credentials = config.getCredentials();
        URI uri = url(credentials.getBaseUrl(), lotEndpoint)
                .queryParam("chave", credentials.getKey()).queryParam("num_lote", lotNumber)
                .build().encode().toUri();
        JsonNode value = exchange(uri, HttpMethod.GET, null, credentials.getToken());
        if (!value.isArray()) throw new FoccoIntegrationException("O FoccoERP não retornou uma lista de ordens válida.");
        return mapper.convertValue(value, mapper.getTypeFactory().constructCollectionType(List.class, OrderDateItemDto.class));
    }

    public LocalDate calculateDate(LocalDate currentDate, int days) {
        var credentials = config.getCredentials();
        URI uri = url(credentials.getBaseUrl(), calendarEndpoint)
                .queryParam("chave", credentials.getKey())
                .queryParam("data", currentDate.format(DateTimeFormatter.ofPattern("d-M-yyyy")))
                .queryParam("contagem", days).build().encode().toUri();
        JsonNode value = exchange(uri, HttpMethod.GET, null, credentials.getToken());
        if (!value.isArray() || value.size() != 1 || !value.get(0).hasNonNull("data_calculada")) {
            throw new FoccoIntegrationException("O calendário industrial não retornou uma data para " + currentDate + " e " + days + " dias úteis.");
        }
        try {
            return LocalDate.parse(value.get(0).get("data_calculada").asText().substring(0, 10));
        } catch (RuntimeException exception) {
            throw new FoccoIntegrationException("O calendário industrial retornou uma data inválida.", exception);
        }
    }

    public OrderDateResultDto changeOrderDate(long orderId, LocalDate date) {
        var credentials = config.getCredentials();
        URI uri = url(credentials.getBaseUrl(), ordersEndpoint).pathSegment(Long.toString(orderId))
                .build().encode().toUri();
        JsonNode value = exchange(uri, HttpMethod.POST,
                Map.of("dataInicial", date.toString(), "dataFinal", date.toString()), credentials.getToken());
        if (value.path("id").asLong() != orderId
                || !date.toString().equals(value.path("dataInicial").asText())
                || !date.toString().equals(value.path("dataFinal").asText())) {
            throw new FoccoIntegrationException("O FoccoERP não confirmou as datas da ordem " + orderId + ". Consulte o lote novamente antes de tentar outra vez.");
        }
        return new OrderDateResultDto(orderId, date);
    }

    private JsonNode exchange(URI uri, HttpMethod method, Object body, String token) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        try {
            JsonNode response = restTemplate.exchange(uri, method, new HttpEntity<>(body, headers), JsonNode.class).getBody();
            if (response == null) throw new FoccoIntegrationException("O FoccoERP retornou uma resposta vazia.");
            if (!response.path("succeeded").asBoolean() || response.path("failed").asBoolean()
                    || response.path("allFailed").asBoolean()) {
                throw new FoccoIntegrationException(errorDetail(response, "O FoccoERP não concluiu a operação."));
            }
            return response.path("value");
        } catch (HttpStatusCodeException exception) {
            String detail = "O FoccoERP recusou a operação (" + exception.getStatusCode().value() + ").";
            try {
                detail = errorDetail(mapper.readTree(exception.getResponseBodyAsString()), detail);
            } catch (Exception ignored) { }
            throw new FoccoIntegrationException(detail, exception);
        } catch (RestClientException exception) {
            throw new FoccoIntegrationException("Falha de comunicação com o FoccoERP. Consulte o lote novamente antes de repetir uma alteração.", exception);
        }
    }

    private String errorDetail(JsonNode response, String fallback) {
        for (String field : List.of("errorMessage", "baseErrorMessage", "detail", "title", "value")) {
            JsonNode value = response.path(field);
            if (value.isTextual() && !value.asText().isBlank()) return value.asText();
        }
        return fallback;
    }

    private UriComponentsBuilder url(String base, String endpoint) {
        return UriComponentsBuilder.fromUriString(base.replaceAll("/+$", "") + "/" + endpoint.replaceAll("^/+", ""));
    }
}
