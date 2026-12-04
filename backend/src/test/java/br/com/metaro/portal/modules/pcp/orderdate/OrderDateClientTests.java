package br.com.metaro.portal.modules.pcp.orderdate;

import br.com.metaro.portal.integration.focco.*;
import br.com.metaro.portal.integration.focco.dto.FoccoCredentialsDto;
import br.com.metaro.portal.modules.pcp.orderdate.dto.OrderDateChangeDto;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.*;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import java.time.LocalDate;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class OrderDateClientTests {
    private OrderDateClient client;
    private MockRestServiceServer server;

    @BeforeEach
    void setup() {
        FoccoConfigService config = new FoccoConfigService(null) {
            @Override public FoccoCredentialsDto getCredentials() {
                return new FoccoCredentialsDto("https://focco.example", "test-key", "test-token");
            }
        };
        client = new OrderDateClient(config, new ObjectMapper(), "/lots", "/calendar", "/orders");
        server = MockRestServiceServer.bindTo((RestTemplate) ReflectionTestUtils.getField(client, "restTemplate")).build();
    }

    @Test
    void mapsLotFieldsAndPreservesDateWithoutTimezoneConversion() {
        server.expect(requestTo("https://focco.example/lots?chave=test-key&num_lote=6039000"))
                .andExpect(method(HttpMethod.GET)).andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-token"))
                .andRespond(withSuccess("""
                    {"succeeded":true,"value":[{"id_ordem":401242,"num_ordem":27688,"num_lote":6039000,"quantidade":1.5,"dt_inicial":"2026-09-22T00:00:00","dt_final":"2026-09-24T00:00:00"}]}
                    """, MediaType.APPLICATION_JSON));
        assertThat(client.findByLotNumber(6039000)).singleElement().satisfies(item -> {
            assertThat(item.getOrderId()).isEqualTo(401242);
            assertThat(item.getOrderNumber()).isEqualTo(27688);
            assertThat(item.getLotNumber()).isEqualTo(6039000);
            assertThat(item.getQuantity()).isEqualByComparingTo("1.5");
            assertThat(item.getInitialDate()).isEqualTo("2026-09-22T00:00:00");
            assertThat(item.getFinalDate()).isEqualTo("2026-09-24T00:00:00");
        });
        server.verify();
    }

    @Test
    void mapsLotDescriptionAndExposesItToPortal() {
        server.expect(requestTo("https://focco.example/lots?chave=test-key&num_lote=6039000"))
                .andRespond(withSuccess("""
                    {"succeeded":true,"value":[{"id_ordem":401242,"num_ordem":27688,"num_lote":6039000,"descricao":"123 - EQUIPAMENTO","quantidade":2,"dt_inicial":"2026-09-22T00:00:00","dt_final":"2026-09-24T00:00:00"}]}
                    """, MediaType.APPLICATION_JSON));
        assertThat(client.findByLotNumber(6039000)).singleElement().satisfies(item -> {
            assertThat(item.getOrderId()).isEqualTo(401242);
            assertThat(item.getOrderNumber()).isEqualTo(27688);
            assertThat(item.getLotNumber()).isEqualTo(6039000);
            assertThat(item.getDescription()).isEqualTo("123 - EQUIPAMENTO");
            assertThat(item.getQuantity()).isEqualByComparingTo("2");
            assertThat(item.getInitialDate()).isEqualTo("2026-09-22T00:00:00");
            assertThat(item.getFinalDate()).isEqualTo("2026-09-24T00:00:00");
            var json = new ObjectMapper().valueToTree(item);
            assertThat(json.path("description").asText()).isEqualTo("123 - EQUIPAMENTO");
            assertThat(json.path("orderId").asLong()).isEqualTo(401242);
            assertThat(json.has("descricao")).isFalse();
        });
        server.verify();
    }

    @Test
    void calculatesIndustrialDaysThenPostsBothDatesWithBearerAndWithoutKey() {
        server.expect(requestTo("https://focco.example/calendar?chave=test-key&data=2-11-2026&contagem=-5"))
                .andExpect(method(HttpMethod.GET)).andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-token"))
                .andRespond(withSuccess("""
                    {"succeeded":true,"value":[{"data_calculada":"2026-10-26T00:00:00","contagem":-5}]}
                    """, MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://focco.example/orders/401242"))
                .andExpect(method(HttpMethod.POST)).andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-token"))
                .andExpect(content().json("""
                    {"dataInicial":"2026-10-26","dataFinal":"2026-10-26"}
                    """))
                .andRespond(withSuccess("""
                    {"succeeded":true,"value":{"id":401242,"dataInicial":"2026-10-26","dataFinal":"2026-10-26","roteiros":[]}}
                    """, MediaType.APPLICATION_JSON));
        var request = request(-5);
        var result = new OrderDateService(client).changeOrderDate(401242, request);
        assertThat(result.getFinalDate()).isEqualTo(LocalDate.of(2026, 10, 26));
        server.verify();
    }

    @Test
    void missingCalendarDatePreventsPost() {
        server.expect(anything()).andRespond(withSuccess("{\"succeeded\":true,\"value\":[]}", MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> new OrderDateService(client).changeOrderDate(401242, request(5)))
                .isInstanceOf(FoccoIntegrationException.class).hasMessageContaining("calendário industrial");
        server.verify();
    }

    @Test
    void erpBusinessFailureIsNotTreatedAsSuccess() {
        server.expect(anything()).andRespond(withSuccess("{\"failed\":true,\"errorMessage\":\"Ordem bloqueada\"}", MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> client.changeOrderDate(401242, LocalDate.of(2026, 11, 9)))
                .isInstanceOf(FoccoIntegrationException.class).hasMessage("Ordem bloqueada");
        server.verify();
    }

    @Test
    void exposesErpHttpError() {
        server.expect(anything()).andRespond(withStatus(HttpStatus.UNPROCESSABLE_ENTITY)
                .contentType(MediaType.APPLICATION_JSON).body("{\"detail\":\"Ordem com apontamento\"}"));
        assertThatThrownBy(() -> client.changeOrderDate(401242, LocalDate.of(2026, 11, 9)))
                .isInstanceOf(FoccoIntegrationException.class).hasMessage("Ordem com apontamento");
        server.verify();
    }

    @Test
    void rejectsZeroAndOutOfRangeBeforeContactingErp() {
        for (int days : new int[]{0, -101, 101}) {
            assertThatThrownBy(() -> new OrderDateService(client).changeOrderDate(401242, request(days)))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        server.verify();
    }

    @Test
    void rejectsSuccessResponseThatDoesNotConfirmRequestedDates() {
        server.expect(anything()).andRespond(withSuccess("{\"succeeded\":true,\"value\":{\"id\":401242,\"dataInicial\":\"2026-11-02\",\"dataFinal\":\"2026-11-02\"}}", MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> client.changeOrderDate(401242, LocalDate.of(2026, 11, 9)))
                .isInstanceOf(FoccoIntegrationException.class).hasMessageContaining("não confirmou");
        server.verify();
    }

    private OrderDateChangeDto request(int days) {
        var request = new OrderDateChangeDto();
        request.setCurrentFinalDate(LocalDate.of(2026, 11, 2));
        request.setDays(days);
        return request;
    }
}
