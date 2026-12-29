package br.com.metaro.portal.modules.general.stepFlow.controller;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import br.com.metaro.portal.modules.general.stepFlow.service.StepFlowService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.util.ReflectionTestUtils;

@SpringJUnitConfig(StepFlowControllerPermissionsTests.SecurityConfiguration.class)
class StepFlowControllerPermissionsTests {

    @Autowired
    private StepFlowController controller;

    @MockBean
    private StepFlowService service;

    @BeforeEach
    void clearInvocations() {
        reset(service);
    }

    @Test
    @WithMockUser(authorities = "ROLE_STEP_FLOW_TOOL_ADMIN")
    void toolAdministratorCanReopenFlowsAndReadTheDashboard() {
        controller.reopen(1L);
        controller.getStepFlowInfo();
        verify(service).reopen(1L);
        verify(service).generateDashboard();
    }

    @Test
    @WithMockUser(authorities = "ROLE_ADMIN")
    void portalAdministratorRetainsAdministrativeActions() {
        controller.reopen(1L);
        verify(service).reopen(1L);
    }

    @Test
    @WithMockUser(authorities = "ROLE_STEP_FLOW_OPERATOR")
    void ordinaryOperatorsCannotUseAdministrativeActions() {
        assertThatThrownBy(() -> controller.reopen(1L)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(service);
    }

    @Configuration
    @EnableMethodSecurity
    static class SecurityConfiguration {

        @Bean
        StepFlowController stepFlowController(StepFlowService service) {
            StepFlowController controller = new StepFlowController();
            ReflectionTestUtils.setField(controller, "stepFlowService", service);
            return controller;
        }
    }
}
