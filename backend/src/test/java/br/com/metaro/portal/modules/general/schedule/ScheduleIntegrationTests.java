package br.com.metaro.portal.modules.general.schedule;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import br.com.metaro.portal.core.entities.User;
import br.com.metaro.portal.core.repositories.UserRepository;
import br.com.metaro.portal.core.services.exceptions.UnprocessableEntityException;
import br.com.metaro.portal.modules.general.schedule.dto.*;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleKind;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleRecurrence;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleBookingRepository;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleGroupRepository;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleResourceRepository;
import br.com.metaro.portal.modules.general.schedule.services.ScheduleService;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(
    properties = {
        "external.datasource.jdbc-url=jdbc:h2:mem:schedule-external",
        "external.datasource.driver-class-name=org.h2.Driver",
        "external.datasource.username=sa",
        "external.datasource.password=",
    }
)
@WithMockUser(username = "schedule-owner", authorities = "ROLE_ADMIN")
class ScheduleIntegrationTests {

    @Autowired
    UserRepository users;

    @Autowired
    ScheduleService service;

    @Autowired
    ScheduleBookingRepository bookings;

    @Autowired
    ScheduleResourceRepository resources;

    @Autowired
    ScheduleGroupRepository groups;

    @Autowired
    MockMvc mvc;

    Long resourceId;
    LocalDateTime start = LocalDateTime.of(2026, 12, 22, 8, 0);

    @BeforeEach
    void setup() {
        for (String username : List.of("schedule-owner", "schedule-other", "user")) {
            if (users.findByUsername(username).isEmpty()) {
                var account = new User();
                account.setUsername(username);
                account.setName(username.equals("schedule-owner") ? "Autor da reserva" : "Outro usuário");
                account.setEmail(username + "@example.test");
                account.setActivated(true);
                users.saveAndFlush(account);
            }
        }
        bookings.deleteAll();
        resources.deleteAll();
        var config = service.load(start, start.plusDays(1)).getSettings();
        service.updateSettings(
            new ScheduleSettingsInputDto(LocalTime.of(6, 0), LocalTime.of(22, 0), config.getVersion())
        );
        var group = service.createGroup(
            new ScheduleGroupInputDto("Local " + UUID.randomUUID(), ScheduleKind.MEETING, null)
        );
        resourceId = service.createResource(new ScheduleResourceInputDto("Sala A", group.getId(), "")).getId();
    }

    ScheduleBookingInputDto booking(LocalDateTime from, LocalDateTime to) {
        return new ScheduleBookingInputDto("Reunião", resourceId, from, to, false, null, null);
    }

    @Test
    void persistsQueriesUpdatesAndDeletesWithVersionChecks() {
        var saved = service.createBooking(booking(start, start.plusHours(1)));
        assertThat(saved.getId()).isPositive();
        assertThat(saved.getResourceId()).isEqualTo(resourceId);
        assertThat(service.load(start.minusHours(1), start.plusDays(1)).getBookings()).hasSize(1);
        assertThat(service.load(start.plusHours(1), start.plusDays(1)).getBookings()).isEmpty();
        var updated = service.updateBooking(
            saved.getId(),
            new ScheduleBookingInputDto(
                "Planejamento",
                resourceId,
                start,
                start.plusHours(2),
                false,
                saved.getVersion(),
                null
            )
        );
        assertThat(updated.getTitle()).isEqualTo("Planejamento");
        assertThat(updated.getVersion()).isGreaterThan(saved.getVersion());
        assertThatThrownBy(() ->
            service.updateBooking(
                saved.getId(),
                new ScheduleBookingInputDto(
                    "Antiga",
                    resourceId,
                    start,
                    start.plusHours(1),
                    false,
                    saved.getVersion(),
                    null
                )
            )
        ).isInstanceOf(UnprocessableEntityException.class);
        assertThatThrownBy(() -> service.deleteBooking(saved.getId(), saved.getVersion())).isInstanceOf(
            UnprocessableEntityException.class
        );
        service.deleteBooking(updated.getId(), updated.getVersion());
        assertThat(bookings.findAll()).isEmpty();
    }

    @Test
    void rejectsOverlapsButAllowsAdjacentReservationsAndOtherResources() {
        service.createBooking(booking(start, start.plusHours(1)));
        assertThatThrownBy(() ->
            service.createBooking(booking(start.plusMinutes(30), start.plusHours(2)))
        ).hasMessageContaining("já possui");
        service.createBooking(booking(start.plusHours(1), start.plusHours(2)));
        assertThat(bookings.findAll()).hasSize(2);
        assertThatThrownBy(() -> service.createBooking(booking(start, start))).hasMessageContaining("posterior");
    }

    @Test
    void allDayEndIsExclusiveAndMustBeMidnight() {
        var day = start.toLocalDate().atStartOfDay();
        service.createBooking(
            new ScheduleBookingInputDto("Dia todo", resourceId, day, day.plusDays(2), true, null, null)
        );
        assertThatThrownBy(() -> service.createBooking(booking(start, start.plusHours(1)))).hasMessageContaining(
            "já possui"
        );
        service.createBooking(booking(day.plusDays(2).plusHours(6), day.plusDays(2).plusHours(7)));
        assertThatThrownBy(() ->
            service.createBooking(
                new ScheduleBookingInputDto("Inválida", resourceId, start, start.plusDays(1), true, null, null)
            )
        ).hasMessageContaining("meia-noite");
    }

    @Test
    void concurrentRequestsCannotDoubleBookOneResource() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        var ready = new CountDownLatch(2);
        var begin = new CountDownLatch(1);
        var taskAuthentication = SecurityContextHolder.getContext().getAuthentication();
        Callable<Boolean> task = () -> {
            var taskContext = SecurityContextHolder.createEmptyContext();
            taskContext.setAuthentication(taskAuthentication);
            SecurityContextHolder.setContext(taskContext);
            ready.countDown();
            begin.await();
            try {
                service.createBooking(booking(start, start.plusHours(1)));
                return true;
            } catch (UnprocessableEntityException error) {
                return false;
            } finally {
                SecurityContextHolder.clearContext();
            }
        };
        try {
            var first = executor.submit(task);
            var second = executor.submit(task);
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            begin.countDown();
            assertThat(
                List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS))
            ).containsExactlyInAnyOrder(true, false);
            assertThat(bookings.findAll()).hasSize(1);
        } finally {
            begin.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    @WithMockUser
    void anyAuthenticatedUserCanReadAndReserveButCannotManageResources() throws Exception {
        mvc.perform(
            get("/api/schedule").param("start", start.toString()).param("end", start.plusDays(1).toString())
        ).andExpect(status().isOk());
        mvc.perform(
            post("/api/schedule/bookings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"title":"Reserva","resourceId":%s,"start":"2026-12-22T08:00:00","end":"2026-12-22T09:00:00","allDay":false}
                    """.formatted(resourceId)
                )
        ).andExpect(status().isCreated());
        mvc.perform(
            post("/api/schedule/groups")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"name":"Novo local","kind":"MEETING"}
                    """
                )
        ).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(authorities = "ROLE_SCHEDULE_ADMIN")
    void scheduleAdministratorCanCreateLocationsAndAssets() throws Exception {
        mvc.perform(
            post("/api/schedule/groups")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"name":"Pavilhão adicional","kind":"MEETING"}
                    """
                )
        ).andExpect(status().isCreated());
        var group = service.createGroup(
            new ScheduleGroupInputDto("Projetor " + UUID.randomUUID(), ScheduleKind.ASSET, null)
        );
        var asset = service.createResource(new ScheduleResourceInputDto("EPSON", group.getId(), "42"));
        assertThat(asset.getPatrimony()).isEqualTo("42");
        assertThatThrownBy(() ->
            service.createResource(new ScheduleResourceInputDto("Outro", group.getId(), "42"))
        ).hasMessageContaining("patrimonial");
        var withoutPatrimony = service.createResource(
            new ScheduleResourceInputDto("Sem patrimônio", group.getId(), "")
        );
        var anotherWithoutPatrimony = service.createResource(
            new ScheduleResourceInputDto("Outro sem patrimônio", group.getId(), null)
        );
        var whitespacePatrimony = service.createResource(
            new ScheduleResourceInputDto("Patrimônio em branco", group.getId(), "   ")
        );
        assertThat(withoutPatrimony.getPatrimony()).isEmpty();
        assertThat(anotherWithoutPatrimony.getPatrimony()).isEmpty();
        assertThat(whitespacePatrimony.getPatrimony()).isEmpty();
        assertThat(resources.findById(withoutPatrimony.getId()).orElseThrow().getPatrimony()).isNull();
        assertThat(withoutPatrimony.getId()).isPositive();
        assertThat(anotherWithoutPatrimony.getId()).isGreaterThan(withoutPatrimony.getId());
    }

    @Test
    void rejectsUnboundedQueries() {
        assertThatThrownBy(() -> service.load(start, start.plusYears(2))).isInstanceOf(
            UnprocessableEntityException.class
        );
    }

    @Test
    void rejectsGroupNamesIgnoringCaseWithinTheSameKindAndPreservesDisplayName() {
        String name = "Escritório " + UUID.randomUUID();
        var group = service.createGroup(new ScheduleGroupInputDto("  " + name + "  ", ScheduleKind.MEETING, null));
        assertThat(group.getName()).isEqualTo(name);
        assertThatThrownBy(() ->
            service.createGroup(new ScheduleGroupInputDto(name.toUpperCase(Locale.ROOT), ScheduleKind.MEETING, null))
        )
            .isInstanceOf(UnprocessableEntityException.class)
            .hasMessageContaining("já está cadastrado");

        var otherKind = service.createGroup(
            new ScheduleGroupInputDto(name.toLowerCase(Locale.ROOT), ScheduleKind.ASSET, null)
        );
        assertThat(otherKind.getId()).isNotEqualTo(group.getId());
        assertThat(otherKind.getName()).isEqualTo(name.toLowerCase(Locale.ROOT));
    }

    @Test
    void persistsDescriptionOnCreateUpdateAndRangeQueriesAndAllowsClearingIt() {
        var input = booking(start, start.plusHours(1));
        input.setDescription("  Preparar material\nTrazer projetor  ");
        var saved = service.createBooking(input);
        assertThat(saved.getDescription()).isEqualTo("Preparar material\nTrazer projetor");
        assertThat(service.load(start, start.plusDays(1)).getBookings().getFirst().getDescription()).isEqualTo(
            saved.getDescription()
        );
        input.setVersion(saved.getVersion());
        input.setDescription("Observação atualizada");
        var updated = service.updateBooking(saved.getId(), input);
        assertThat(updated.getDescription()).isEqualTo("Observação atualizada");
        input.setVersion(updated.getVersion());
        input.setDescription(null);
        assertThat(service.updateBooking(saved.getId(), input).getDescription()).isEmpty();
        assertThat(bookings.findById(saved.getId()).orElseThrow().getDescription()).isEmpty();
    }

    @Test
    @WithMockUser
    void rejectsDescriptionsLongerThanTwoThousandCharacters() throws Exception {
        mvc.perform(
            post("/api/schedule/bookings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"title":"Reserva","resourceId":%s,"start":"2026-12-22T08:00:00","end":"2026-12-22T09:00:00","allDay":false,"description":"%s"}
                    """.formatted(resourceId, "x".repeat(2001))
                )
        ).andExpect(status().isNotAcceptable());
        assertThat(bookings.findAll()).isEmpty();
    }

    @Test
    void persistsSuggestedAndCustomColorsAndKeepsExistingLocationsStable() {
        var first = service.createGroup(
            new ScheduleGroupInputDto("Local azul " + UUID.randomUUID(), ScheduleKind.MEETING, "#ff0000")
        );
        var second = service.createGroup(
            new ScheduleGroupInputDto("Outro local " + UUID.randomUUID(), ScheduleKind.MEETING, null)
        );
        assertThat(first.getColor()).startsWith("#").hasSize(7);
        assertThat(first.getColor()).isNotEqualTo("#ff0000");
        assertThat(second.getColor()).isNotEqualTo(first.getColor());
        assertThat(groups.findById(first.getId()).orElseThrow().getColor()).isEqualTo(first.getColor());
        var custom = service.createGroup(
            new ScheduleGroupInputDto("Notebook " + UUID.randomUUID(), ScheduleKind.ASSET, "#A855F7")
        );
        assertThat(custom.getColor()).isEqualTo("#a855f7");
        var suggested = service.createGroup(
            new ScheduleGroupInputDto("Tablet " + UUID.randomUUID(), ScheduleKind.ASSET, null)
        );
        assertThat(suggested.getColor()).matches("#[0-9a-f]{6}");
        var updated = service.updateGroupColor(custom.getId(), new ScheduleGroupColorInputDto("#16A34A"));
        assertThat(updated.getColor()).isEqualTo("#16a34a");
        assertThat(service.load(start, start.plusDays(1)).getGroups()).anySatisfy(group -> {
            assertThat(group.getId()).isEqualTo(custom.getId());
            assertThat(group.getColor()).isEqualTo("#16a34a");
        });
        assertThatThrownBy(() ->
            service.updateGroupColor(first.getId(), new ScheduleGroupColorInputDto("#ff0000"))
        ).isInstanceOf(UnprocessableEntityException.class);
    }

    @Test
    @WithMockUser
    void ordinaryUsersCannotChangeAssetColors() throws Exception {
        mvc.perform(
            patch("/api/schedule/groups/{id}/color", groups.findAll().getFirst().getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"color\":\"#16a34a\"}")
        ).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(authorities = "ROLE_SCHEDULE_ADMIN")
    void administratorCanChangeAssetColorsAndInvalidColorsAreRejected() throws Exception {
        var group = service.createGroup(
            new ScheduleGroupInputDto("Tipo colorido " + UUID.randomUUID(), ScheduleKind.ASSET, null)
        );
        mvc.perform(
            patch("/api/schedule/groups/{id}/color", group.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"color\":\"#16A34A\"}")
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.color").value("#16a34a"));
        for (String color : List.of("red", "#fff", "", "#zzzzzz", "#12345678", "url(test)")) {
            mvc.perform(
                patch("/api/schedule/groups/{id}/color", group.getId())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"color\":\"" + color + "\"}")
            ).andExpect(status().isNotAcceptable());
        }
        mvc.perform(
            post("/api/schedule/groups")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Invalid color\",\"kind\":\"ASSET\",\"color\":\"red\"}")
        ).andExpect(status().isNotAcceptable());
        assertThat(groups.findById(group.getId()).orElseThrow().getColor()).isEqualTo("#16a34a");
    }

    @Test
    void renamesTypesWithoutLosingResourcesOrReservationsAndDeletesOnlyUnusedTypes() {
        var first = service.createGroup(
            new ScheduleGroupInputDto("Notebook " + UUID.randomUUID(), ScheduleKind.ASSET, "#7953bd")
        );
        var duplicate = service.createGroup(
            new ScheduleGroupInputDto("Tablet " + UUID.randomUUID(), ScheduleKind.ASSET, null)
        );
        var asset = service.createResource(new ScheduleResourceInputDto("Notebook de teste", first.getId(), null));
        var input = booking(start, start.plusHours(1));
        input.setResourceId(asset.getId());
        var reservation = service.createBooking(input);
        var updated = service.updateGroup(
            first.getId(),
            new ScheduleGroupUpdateDto("  Portáteis " + first.getId() + "  ", "#16A34A")
        );
        assertThat(updated.getName()).isEqualTo("Portáteis " + first.getId());
        assertThat(updated.getColor()).isEqualTo("#16a34a");
        assertThat(
            service
                .updateGroup(
                    first.getId(),
                    new ScheduleGroupUpdateDto(updated.getName().toUpperCase(Locale.ROOT), "#16a34a")
                )
                .getId()
        ).isEqualTo(first.getId());
        assertThatThrownBy(() ->
            service.updateGroup(
                first.getId(),
                new ScheduleGroupUpdateDto(duplicate.getName().toUpperCase(Locale.ROOT), "#16a34a")
            )
        ).isInstanceOf(UnprocessableEntityException.class);
        assertThatThrownBy(() -> service.deleteGroup(first.getId())).hasMessageContaining("ativos vinculados");
        assertThat(resources.findById(asset.getId())).isPresent();
        assertThat(bookings.findById(reservation.getId())).isPresent();
        service.deleteGroup(duplicate.getId());
        assertThat(groups.findById(duplicate.getId())).isEmpty();
        var location = groups.findById(resources.findById(resourceId).orElseThrow().getGroup().getId()).orElseThrow();
        assertThatThrownBy(() -> service.deleteGroup(location.getId())).isInstanceOf(
            UnprocessableEntityException.class
        );
        var renamedLocation = service.updateGroup(location.getId(), new ScheduleGroupUpdateDto("Novo nome", "#16a34a"));
        assertThat(renamedLocation.getName()).isEqualTo("Novo nome");
        assertThat(renamedLocation.getColor()).isEqualTo(location.getColor());
    }

    @Test
    @WithMockUser
    void ordinaryUsersCannotRenameOrDeleteTypes() throws Exception {
        var type = service.createGroup(
            new ScheduleGroupInputDto("Tipo protegido " + UUID.randomUUID(), ScheduleKind.ASSET, null)
        );
        mvc.perform(
            put("/api/schedule/groups/{id}", type.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Renomeado\",\"color\":\"#16a34a\"}")
        ).andExpect(status().isForbidden());
        mvc.perform(delete("/api/schedule/groups/{id}", type.getId())).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(authorities = "ROLE_SCHEDULE_ADMIN")
    void toolAdministratorsCanRenameAndDeleteTypesAndInvalidNamesAreRejected() throws Exception {
        var type = service.createGroup(
            new ScheduleGroupInputDto("Tipo editável " + UUID.randomUUID(), ScheduleKind.ASSET, null)
        );
        mvc.perform(
            put("/api/schedule/groups/{id}", type.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Tipo renomeado\",\"color\":\"#16a34a\"}")
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Tipo renomeado"));
        mvc.perform(
            put("/api/schedule/groups/{id}", type.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\" \",\"color\":\"#16a34a\"}")
        ).andExpect(status().isNotAcceptable());
        mvc.perform(delete("/api/schedule/groups/{id}", type.getId())).andExpect(status().isNoContent());
        assertThat(groups.findById(type.getId())).isEmpty();
    }

    @Test
    void editsRoomsAndAssetsWithoutLosingBookingsAndDeletesOnlyUnreservedResources() {
        var newLocation = service.createGroup(
            new ScheduleGroupInputDto("Escritório " + UUID.randomUUID(), ScheduleKind.MEETING, null)
        );
        var reservation = service.createBooking(booking(start, start.plusHours(1)));
        var updatedRoom = service.updateResource(
            resourceId,
            new ScheduleResourceInputDto("Sala atualizada", newLocation.getId(), "99")
        );
        assertThat(updatedRoom.getName()).isEqualTo("Sala atualizada");
        assertThat(updatedRoom.getGroupId()).isEqualTo(newLocation.getId());
        assertThat(updatedRoom.getPatrimony()).isEmpty();
        assertThat(bookings.findById(reservation.getId()).orElseThrow().getResource().getId()).isEqualTo(resourceId);
        assertThatThrownBy(() -> service.deleteResource(resourceId)).hasMessageContaining("reservas vinculadas");
        var type = service.createGroup(
            new ScheduleGroupInputDto("Notebook " + UUID.randomUUID(), ScheduleKind.ASSET, null)
        );
        var asset = service.createResource(new ScheduleResourceInputDto("Dell", type.getId(), "88"));
        service.createResource(new ScheduleResourceInputDto("Outro", type.getId(), "89"));
        assertThat(
            service
                .updateResource(asset.getId(), new ScheduleResourceInputDto("Dell atualizado", type.getId(), "88"))
                .getPatrimony()
        ).isEqualTo("88");
        assertThatThrownBy(() ->
            service.updateResource(asset.getId(), new ScheduleResourceInputDto("Conflito", type.getId(), "89"))
        ).hasMessageContaining("patrimonial");
        assertThat(
            service
                .updateResource(asset.getId(), new ScheduleResourceInputDto("Sem patrimônio", type.getId(), null))
                .getPatrimony()
        ).isEmpty();
        assertThatThrownBy(() ->
            service.updateResource(
                asset.getId(),
                new ScheduleResourceInputDto("Categoria inválida", newLocation.getId(), null)
            )
        ).isInstanceOf(UnprocessableEntityException.class);
        service.deleteResource(asset.getId());
        assertThat(resources.findById(asset.getId())).isEmpty();
        var unusedLocation = service.createGroup(
            new ScheduleGroupInputDto("Local vazio " + UUID.randomUUID(), ScheduleKind.MEETING, null)
        );
        service.deleteGroup(unusedLocation.getId());
        assertThat(groups.findById(unusedLocation.getId())).isEmpty();
    }

    @Test
    @WithMockUser
    void ordinaryUsersCannotEditOrDeleteResources() throws Exception {
        mvc.perform(
            put("/api/schedule/resources/{id}", resourceId)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Sala alterada\",\"groupId\":%s}".formatted(
                        resources.findById(resourceId).orElseThrow().getGroup().getId()
                    )
                )
        ).andExpect(status().isForbidden());
        mvc.perform(delete("/api/schedule/resources/{id}", resourceId)).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(authorities = "ROLE_SCHEDULE_ADMIN")
    void administratorsCanEditAndDeleteResources() throws Exception {
        mvc.perform(
            put("/api/schedule/resources/{id}", resourceId)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Sala alterada\",\"groupId\":%s}".formatted(
                        resources.findById(resourceId).orElseThrow().getGroup().getId()
                    )
                )
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Sala alterada"));
        mvc.perform(delete("/api/schedule/resources/{id}", resourceId)).andExpect(status().isNoContent());
    }

    @Test
    void appliesGlobalBusinessHoursToNewAndUpdatedTimedBookingsButPreservesAllDayReservations() {
        assertThat(service.load(start, start.plusDays(1)).getSettings().getOpeningTime()).isEqualTo(LocalTime.of(6, 0));
        var day = start.toLocalDate().atStartOfDay();
        assertThatThrownBy(() ->
            service.createBooking(booking(day.plusHours(5).plusMinutes(45), day.plusHours(6).plusMinutes(30)))
        ).hasMessageContaining("atendimento");
        assertThatThrownBy(() ->
            service.createBooking(booking(day.plusHours(21).plusMinutes(45), day.plusHours(22).plusMinutes(15)))
        ).hasMessageContaining("atendimento");
        var atOpening = service.createBooking(booking(day.plusHours(6), day.plusHours(7)));
        service.createBooking(booking(day.plusHours(21), day.plusHours(22)));
        var update = booking(day.plusHours(5), day.plusHours(7));
        update.setVersion(atOpening.getVersion());
        assertThatThrownBy(() -> service.updateBooking(atOpening.getId(), update)).hasMessageContaining("atendimento");
        service.createBooking(
            new ScheduleBookingInputDto("Dia todo", resourceId, day.plusDays(1), day.plusDays(3), true, null, "")
        );
        var current = service.load(start, start.plusDays(1)).getSettings();
        var saved = service.updateSettings(
            new ScheduleSettingsInputDto(LocalTime.of(9, 15), LocalTime.of(18, 45), current.getVersion())
        );
        assertThat(saved.getVersion()).isGreaterThan(current.getVersion());
        assertThatThrownBy(() ->
            service.updateSettings(
                new ScheduleSettingsInputDto(LocalTime.of(9, 0), LocalTime.of(18, 0), current.getVersion())
            )
        ).hasMessageContaining("outra pessoa");
        assertThatThrownBy(() ->
            service.createBooking(booking(start.plusDays(4), start.plusDays(4).plusHours(1)))
        ).hasMessageContaining("09:15");
        service.createBooking(
            booking(day.plusDays(4).plusHours(9).plusMinutes(15), day.plusDays(4).plusHours(18).plusMinutes(45))
        );
        assertThat(service.load(start, start.plusDays(5)).getSettings().getClosingTime()).isEqualTo(
            LocalTime.of(18, 45)
        );
        assertThatThrownBy(() ->
            service.updateSettings(
                new ScheduleSettingsInputDto(LocalTime.of(18, 0), LocalTime.of(9, 0), saved.getVersion())
            )
        ).isInstanceOf(UnprocessableEntityException.class);
    }

    @Test
    void workingHoursAreVisualAndMustStayWithinServiceHours() {
        var current = service.load(start, start.plusDays(1)).getSettings();
        var saved = service.updateSettings(
            new ScheduleSettingsInputDto(
                LocalTime.of(6, 0),
                LocalTime.of(22, 0),
                current.getVersion(),
                LocalTime.of(8, 15),
                LocalTime.of(17, 45)
            )
        );
        assertThat(saved.getWorkStartTime()).isEqualTo(LocalTime.of(8, 15));
        assertThat(saved.getWorkEndTime()).isEqualTo(LocalTime.of(17, 45));
        var day = start.toLocalDate().atStartOfDay();
        service.createBooking(booking(day.plusHours(6), day.plusHours(7)));
        service.createBooking(booking(day.plusHours(20), day.plusHours(21)));
        for (LocalTime[] range : new LocalTime[][] {
            { LocalTime.of(5, 45), LocalTime.of(18, 0) },
            { LocalTime.of(8, 0), LocalTime.of(22, 15) },
            { LocalTime.of(18, 0), LocalTime.of(8, 0) },
            { LocalTime.of(8, 10), LocalTime.of(18, 0) },
        }) {
            assertThatThrownBy(() ->
                service.updateSettings(
                    new ScheduleSettingsInputDto(
                        LocalTime.of(6, 0),
                        LocalTime.of(22, 0),
                        saved.getVersion(),
                        range[0],
                        range[1]
                    )
                )
            ).hasMessageContaining("expediente");
        }
        assertThatThrownBy(() ->
            service.createBooking(booking(day.plusHours(5), day.plusHours(6)))
        ).hasMessageContaining("atendimento");
    }

    @Test
    @WithMockUser
    void ordinaryUsersCannotChangeBusinessHours() throws Exception {
        mvc.perform(
            put("/api/schedule/settings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"openingTime":"08:00","closingTime":"18:00","version":0}
                    """
                )
        ).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(authorities = "ROLE_SCHEDULE_ADMIN")
    void administratorsCanChangeGlobalBusinessHours() throws Exception {
        Long version = service.load(start, start.plusDays(1)).getSettings().getVersion();
        mvc.perform(
            put("/api/schedule/settings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"openingTime":"07:15","closingTime":"20:30","version":%s}
                    """.formatted(version)
                )
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.openingTime").value("07:15:00"));
        mvc.perform(
            put("/api/schedule/settings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"openingTime":"07:10","closingTime":"20:30","version":%s}
                    """.formatted(version + 1)
                )
        ).andExpect(status().isUnprocessableEntity());
    }

    private ScheduleBookingInputDto repeating(String title, LocalDateTime from, ScheduleRecurrence recurrence) {
        return new ScheduleBookingInputDto(
            title,
            resourceId,
            from,
            from.plusHours(1),
            false,
            null,
            "Observações",
            recurrence,
            0L
        );
    }

    @Test
    void recordsTheAuthenticatedCreatorAndRejectsOtherUsersChangingTheReservation() throws Exception {
        var saved = service.createBooking(booking(start, start.plusHours(1)));
        assertThat(saved.getCreatedById()).isEqualTo(users.findByUsername("schedule-owner").orElseThrow().getId());
        assertThat(saved.getCreatedByName()).isEqualTo("Autor da reserva");
        mvc.perform(get("/api/schedule/bookings/{id}", saved.getId()).with(user("schedule-other").roles("USER")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.createdByName").value("Autor da reserva"))
            .andExpect(jsonPath("$.canEdit").value(false));
        String body =
            "{\"title\":\"Tentativa\",\"resourceId\":" +
            resourceId +
            ",\"start\":\"2026-12-22T08:00:00\",\"end\":\"2026-12-22T09:00:00\",\"version\":" +
            saved.getVersion() +
            "}";
        mvc.perform(
            put("/api/schedule/bookings/{id}", saved.getId())
                .with(user("schedule-other").roles("USER"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
        ).andExpect(status().isForbidden());
        mvc.perform(
            delete("/api/schedule/bookings/{id}", saved.getId())
                .with(user("schedule-other").roles("USER"))
                .param("version", saved.getVersion().toString())
        ).andExpect(status().isForbidden());
        mvc.perform(
            put("/api/schedule/bookings/{id}", saved.getId())
                .with(user("schedule-other").authorities(() -> "ROLE_SCHEDULE_ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.createdById").value(saved.getCreatedById()));
    }

    @Test
    @WithMockUser(username = "schedule-owner", roles = "USER")
    void letsTheOwnerEditWithoutAnAdministrationRole() {
        var saved = service.createBooking(booking(start, start.plusHours(1)));
        var input = booking(start.plusHours(1), start.plusHours(2));
        input.setVersion(saved.getVersion());
        assertThat(service.updateBooking(saved.getId(), input).isCanEdit()).isTrue();
    }

    @Test
    void expandsUnboundedDailyWeeklyAndMonthlyRulesOnlyInTheRequestedPeriod() {
        service.createBooking(repeating("Diária", start, ScheduleRecurrence.DAILY));
        service.createBooking(repeating("Semanal", start.plusHours(2), ScheduleRecurrence.WEEKLY));
        service.createBooking(repeating("Mensal", LocalDateTime.of(2027, 1, 31, 12, 0), ScheduleRecurrence.MONTHLY));
        var feb = service.load(LocalDateTime.of(2028, 2, 1, 0, 0), LocalDateTime.of(2028, 3, 1, 0, 0)).getBookings();
        assertThat(feb.stream().filter(b -> b.getRecurrence() == ScheduleRecurrence.DAILY)).hasSize(29);
        assertThat(feb.stream().filter(b -> b.getRecurrence() == ScheduleRecurrence.WEEKLY)).allMatch(
            b -> b.getStart().getDayOfWeek() == start.getDayOfWeek()
        );
        assertThat(feb.stream().filter(b -> b.getRecurrence() == ScheduleRecurrence.MONTHLY))
            .singleElement()
            .satisfies(b -> assertThat(b.getStart().getDayOfMonth()).isEqualTo(29));
        var future = service.load(LocalDateTime.of(2040, 3, 1, 0, 0), LocalDateTime.of(2040, 4, 1, 0, 0)).getBookings();
        assertThat(future.stream().filter(b -> b.getRecurrence() == ScheduleRecurrence.MONTHLY))
            .singleElement()
            .satisfies(b -> assertThat(b.getStart().getDayOfMonth()).isEqualTo(31));
        assertThat(bookings.count()).isEqualTo(3);
    }

    @Test
    void editsPastAndFutureOccurrencesTogetherAndPreservesTheMonthlyAnchorInShortMonths() {
        var base = LocalDateTime.of(2027, 1, 31, 8, 0);
        var saved = service.createBooking(repeating("Original", base, ScheduleRecurrence.MONTHLY));
        var input = repeating("Atualizada", LocalDateTime.of(2027, 2, 28, 9, 0), ScheduleRecurrence.MONTHLY);
        input.setOccurrenceIndex(1L);
        input.setVersion(saved.getVersion());
        service.updateBooking(saved.getId(), input);
        assertThat(service.booking(saved.getId(), 0L).getStart()).isEqualTo(base.plusHours(1));
        assertThat(service.booking(saved.getId(), 2L).getStart()).isEqualTo(LocalDateTime.of(2027, 3, 31, 9, 0));
        assertThat(service.booking(saved.getId(), 25L).getTitle()).isEqualTo("Atualizada");
        assertThat(bookings.count()).isEqualTo(1);
        assertThatThrownBy(() -> service.updateBooking(saved.getId(), input)).hasMessageContaining("outra pessoa");
    }

    @Test
    void detectsFutureConflictsBeforeSavingTheWholeRepetition() {
        var future = LocalDateTime.of(2045, 5, 20, 8, 0);
        service.createBooking(booking(future, future.plusHours(1)));
        assertThatThrownBy(() ->
            service.createBooking(repeating("Diária", start, ScheduleRecurrence.DAILY))
        ).hasMessageContaining("já possui");
        assertThat(bookings.count()).isEqualTo(1);
        service.createBooking(repeating("Segundas", LocalDateTime.of(2027, 1, 4, 10, 0), ScheduleRecurrence.WEEKLY));
        service.createBooking(repeating("Terças", LocalDateTime.of(2027, 1, 5, 10, 0), ScheduleRecurrence.WEEKLY));
        assertThatThrownBy(() ->
            service.createBooking(repeating("Mensal", LocalDateTime.of(2027, 1, 10, 10, 0), ScheduleRecurrence.MONTHLY))
        ).hasMessageContaining("já possui");
        assertThat(bookings.count()).isEqualTo(3);
    }

    @Test
    void deletesOnlyOneOccurrenceOrTheWholeSeriesAndRetainsTheSingleDeletionAfterAnEdit() {
        var base = LocalDateTime.of(2027, 1, 1, 8, 0);
        var saved = service.createBooking(repeating("Diária", base, ScheduleRecurrence.DAILY));
        service.deleteBooking(saved.getId(), saved.getVersion(), 1L, false);
        assertThat(service.load(base.minusHours(1), base.plusDays(3)).getBookings())
            .extracting(ScheduleBookingDto::getOccurrenceIndex)
            .containsExactly(0L, 2L);
        var independent = service.createBooking(booking(base.plusDays(1), base.plusDays(1).plusHours(1)));
        var current = service.booking(saved.getId(), 0L);
        var input = repeating("Nova descrição", base, ScheduleRecurrence.DAILY);
        input.setVersion(current.getVersion());
        var updated = service.updateBooking(saved.getId(), input);
        assertThat(
            service
                .load(base.minusHours(1), base.plusDays(3))
                .getBookings()
                .stream()
                .filter(b -> b.getId().equals(saved.getId()))
        )
            .extracting(ScheduleBookingDto::getOccurrenceIndex)
            .containsExactly(0L, 2L);
        service.deleteBooking(saved.getId(), updated.getVersion(), 2L, true);
        assertThat(bookings.findAll())
            .extracting(b -> b.getId())
            .containsExactly(independent.getId());
    }
}
