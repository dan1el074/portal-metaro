package br.com.metaro.portal.core.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import br.com.metaro.portal.core.entities.Role;
import br.com.metaro.portal.core.repositories.RoleRepository;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class RoleServiceTests {

    @Test
    void sortsGroupsToolsAndNestedLevelsInPortugueseOrder() {
        Role agenda = role(1L, "Agenda", "Geral", null);
        Role flow = role(2L, "Fluxo de etapas", "Geral", null);
        Role operator = role(3L, "Operador", "Geral", flow);
        Role administrator = role(4L, "Administrador da ferramenta", "Geral", flow);
        Role consultation = role(5L, "Consulta", "Geral", flow);
        Role users = role(6L, "Usuários", "Administração", null);
        RoleRepository repository = mock(RoleRepository.class);
        when(repository.findAll()).thenReturn(List.of(operator, flow, consultation, users, agenda, administrator));
        RoleService service = new RoleService();
        ReflectionTestUtils.setField(service, "roleRepository", repository);
        var groups = service.findAll();
        assertThat(groups)
            .extracting(group -> group.getTitle())
            .containsExactly("Administração", "Geral");
        assertThat(groups.get(1).getChildrens())
            .extracting(role -> role.getAuthority())
            .containsExactly("Agenda", "Fluxo de etapas");
        assertThat(groups.get(1).getChildrens().get(1).getChildrens())
            .extracting(role -> role.getAuthority())
            .containsExactly("Administrador da ferramenta", "Consulta", "Operador");
    }

    private Role role(Long id, String title, String parent, Role father) {
        Role role = new Role(id, "ROLE_TEST_" + id, title, null, parent, null);
        role.setFather(father);
        return role;
    }
}
