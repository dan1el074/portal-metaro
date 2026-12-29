package br.com.metaro.portal.modules.general.schedule.services;

import br.com.metaro.portal.core.entities.User;
import br.com.metaro.portal.core.repositories.UserRepository;
import br.com.metaro.portal.core.services.exceptions.ForbiddenException;
import br.com.metaro.portal.core.services.exceptions.ResourceNotFoundException;
import br.com.metaro.portal.core.services.exceptions.UnprocessableEntityException;
import br.com.metaro.portal.modules.general.schedule.dto.*;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleBooking;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleBookingExclusion;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleGroup;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleKind;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleRecurrence;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleResource;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleSettings;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleBookingExclusionRepository;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleBookingRepository;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleGroupRepository;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleResourceRepository;
import br.com.metaro.portal.modules.general.schedule.repositories.ScheduleSettingsRepository;
import java.time.*;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ScheduleService {

    private static final List<String> MEETING_COLORS = List.of(
        "#2878bf",
        "#1d4ed8",
        "#0284c7",
        "#3b82f6",
        "#0369a1",
        "#1e40af",
        "#2563eb",
        "#60a5fa"
    );
    private static final List<String> ASSET_COLORS = List.of(
        "#7953bd",
        "#d97706",
        "#059669",
        "#dc2626",
        "#db2777",
        "#0891b2",
        "#4f46e5",
        "#65a30d"
    );
    private final ScheduleGroupRepository groups;
    private final ScheduleResourceRepository resources;
    private final ScheduleBookingRepository bookings;
    private final ScheduleSettingsRepository settings;
    private final ScheduleBookingExclusionRepository exclusions;
    private final UserRepository users;

    public ScheduleStateDto load(LocalDateTime start, LocalDateTime end) {
        if (start == null || end == null || !end.isAfter(start) || end.isAfter(start.plusYears(1))) {
            throw new UnprocessableEntityException("Informe um período válido de até um ano.");
        }
        User actor = currentUser();
        List<ScheduleBooking> roots = bookings.findInRange(start, end);
        Map<Long, Set<Long>> excluded = new HashMap<>();
        if (!roots.isEmpty()) for (var item : exclusions.findByBookingIdIn(
            roots.stream().map(ScheduleBooking::getId).toList()
        ))
            excluded.computeIfAbsent(item.getBooking().getId(), key -> new HashSet<>()).add(item.getOccurrenceIndex());
        List<ScheduleBookingDto> visible = new ArrayList<>();
        for (var root : roots)
            for (var occurrence : ScheduleOccurrences.inRange(
                root,
                start,
                end,
                excluded.getOrDefault(root.getId(), Set.of())
            ))
                visible.add(
                    new ScheduleBookingDto(
                        root,
                        occurrence.getStart(),
                        occurrence.getEnd(),
                        occurrence.getIndex(),
                        canEdit(root, actor)
                    )
                );
        visible.sort(Comparator.comparing(ScheduleBookingDto::getStart).thenComparing(ScheduleBookingDto::getId));
        return new ScheduleStateDto(
            1,
            groups.findAll(Sort.by("kind", "name")).stream().map(ScheduleGroupDto::new).toList(),
            resources.findAll(Sort.by("name")).stream().map(ScheduleResourceDto::new).toList(),
            visible,
            new ScheduleSettingsDto(currentSettings())
        );
    }

    private ScheduleSettings currentSettings() {
        return settings.findFirstByOrderByIdAsc().orElseThrow(() -> new ResourceNotFoundException());
    }

    @Transactional
    public ScheduleSettingsDto updateSettings(ScheduleSettingsInputDto input) {
        ScheduleSettings config = settings
            .findForUpdate(currentSettings().getId())
            .orElseThrow(() -> new ResourceNotFoundException());
        if (!Objects.equals(config.getVersion(), input.getVersion())) throw new UnprocessableEntityException(
            "O horário de atendimento foi alterado por outra pessoa. Atualize a agenda antes de continuar."
        );
        LocalTime opening = input.getOpeningTime(),
            closing = input.getClosingTime();
        if (
            opening == null ||
            closing == null ||
            !closing.isAfter(opening) ||
            opening.getMinute() % 15 != 0 ||
            closing.getMinute() % 15 != 0 ||
            opening.getSecond() != 0 ||
            closing.getSecond() != 0 ||
            opening.getNano() != 0 ||
            closing.getNano() != 0
        ) {
            throw new UnprocessableEntityException(
                "Informe um horário de atendimento válido, com término após o início e minutos de 15 em 15."
            );
        }
        if ((input.getWorkStartTime() == null) != (input.getWorkEndTime() == null)) {
            throw new UnprocessableEntityException("Informe o início e o término do expediente.");
        }
        boolean explicitWorkHours = input.getWorkStartTime() != null;
        LocalTime workStart = explicitWorkHours ? input.getWorkStartTime() : config.getWorkStartTime();
        LocalTime workEnd = explicitWorkHours ? input.getWorkEndTime() : config.getWorkEndTime();
        if (!explicitWorkHours) {
            if (workStart.isBefore(opening)) workStart = opening;
            if (workEnd.isAfter(closing)) workEnd = closing;
            if (!workEnd.isAfter(workStart)) {
                workStart = opening;
                workEnd = closing;
            }
        }
        if (
            !workEnd.isAfter(workStart) ||
            workStart.isBefore(opening) ||
            workEnd.isAfter(closing) ||
            workStart.getMinute() % 15 != 0 ||
            workEnd.getMinute() % 15 != 0 ||
            workStart.getSecond() != 0 ||
            workEnd.getSecond() != 0 ||
            workStart.getNano() != 0 ||
            workEnd.getNano() != 0
        ) {
            throw new UnprocessableEntityException(
                "Informe um expediente válido dentro do horário de atendimento, com término após o início e minutos de 15 em 15."
            );
        }
        config.setWorkStartTime(workStart);
        config.setWorkEndTime(workEnd);
        config.setOpeningTime(opening);
        config.setClosingTime(closing);
        return new ScheduleSettingsDto(settings.saveAndFlush(config));
    }

    @Transactional
    public ScheduleGroupDto createGroup(ScheduleGroupInputDto input) {
        String name = input.getName().strip();
        if (groups.existsByKindAndNameIgnoreCase(input.getKind(), name)) throw new UnprocessableEntityException(
            "Este agrupamento já está cadastrado."
        );
        ScheduleGroup group = new ScheduleGroup();
        group.setName(name);
        group.setKind(input.getKind());
        group.setColor(
            input.getKind() == ScheduleKind.ASSET && input.getColor() != null
                ? input.getColor().toLowerCase(Locale.ROOT)
                : nextGroupColor(input.getKind())
        );
        return new ScheduleGroupDto(groups.saveAndFlush(group));
    }

    private String nextGroupColor(ScheduleKind kind) {
        List<String> palette = kind == ScheduleKind.MEETING ? MEETING_COLORS : ASSET_COLORS;
        List<ScheduleGroup> existing = groups.findAllByKind(kind);
        return palette
            .stream()
            .filter(color -> existing.stream().noneMatch(group -> color.equals(group.getColor())))
            .findFirst()
            .orElse(palette.get(existing.size() % palette.size()));
    }

    @Transactional
    public ScheduleGroupDto updateGroupColor(Long id, ScheduleGroupColorInputDto input) {
        ScheduleGroup group = groups.findForUpdate(id).orElseThrow(ResourceNotFoundException::new);
        if (group.getKind() != ScheduleKind.ASSET) throw new UnprocessableEntityException(
            "A cor dos locais é definida automaticamente."
        );
        group.setColor(input.getColor().toLowerCase(Locale.ROOT));
        return new ScheduleGroupDto(groups.saveAndFlush(group));
    }

    @Transactional
    public ScheduleGroupDto updateGroup(Long id, ScheduleGroupUpdateDto input) {
        ScheduleGroup group = groups.findForUpdate(id).orElseThrow(ResourceNotFoundException::new);
        String name = input.getName().strip();
        if (groups.existsByKindAndNameIgnoreCaseAndIdNot(group.getKind(), name, id)) {
            throw new UnprocessableEntityException("Este agrupamento já está cadastrado.");
        }
        group.setName(name);
        if (group.getKind() == ScheduleKind.ASSET) group.setColor(input.getColor().toLowerCase(Locale.ROOT));
        return new ScheduleGroupDto(groups.saveAndFlush(group));
    }

    @Transactional
    public void deleteGroup(Long id) {
        ScheduleGroup group = groups.findForUpdate(id).orElseThrow(ResourceNotFoundException::new);
        if (resources.existsByGroupId(id)) {
            throw new UnprocessableEntityException(
                group.getKind() == ScheduleKind.ASSET
                    ? "Este tipo possui ativos vinculados e não pode ser excluído."
                    : "Este local possui salas vinculadas e não pode ser excluído."
            );
        }
        groups.delete(group);
        groups.flush();
    }

    @Transactional
    public ScheduleResourceDto createResource(ScheduleResourceInputDto input) {
        ScheduleGroup group = groups.findForUpdate(input.getGroupId()).orElseThrow(ResourceNotFoundException::new);
        return writeResource(new ScheduleResource(), group, input);
    }

    @Transactional
    public ScheduleResourceDto updateResource(Long id, ScheduleResourceInputDto input) {
        ScheduleGroup group = groups.findForUpdate(input.getGroupId()).orElseThrow(ResourceNotFoundException::new);
        ScheduleResource resource = resources.findForUpdate(id).orElseThrow(ResourceNotFoundException::new);
        if (resource.getGroup().getKind() != group.getKind()) {
            throw new UnprocessableEntityException("Selecione um agrupamento da mesma categoria do recurso.");
        }
        return writeResource(resource, group, input);
    }

    private ScheduleResourceDto writeResource(
        ScheduleResource resource,
        ScheduleGroup group,
        ScheduleResourceInputDto input
    ) {
        String patrimony = input.getPatrimony() == null ? "" : input.getPatrimony().strip();
        if (group.getKind() == ScheduleKind.ASSET && !patrimony.isBlank()) {
            boolean duplicate =
                resource.getId() == null
                    ? resources.existsByPatrimony(patrimony)
                    : resources.existsByPatrimonyAndIdNot(patrimony, resource.getId());
            if (duplicate) throw new UnprocessableEntityException("Este número patrimonial já está cadastrado.");
        }
        resource.setName(input.getName().strip());
        resource.setGroup(group);
        resource.setPatrimony(group.getKind() == ScheduleKind.ASSET && !patrimony.isBlank() ? patrimony : null);
        return new ScheduleResourceDto(resources.saveAndFlush(resource));
    }

    @Transactional
    public void deleteResource(Long id) {
        ScheduleResource resource = resources.findForUpdate(id).orElseThrow(ResourceNotFoundException::new);
        if (bookings.existsByResourceId(id)) {
            throw new UnprocessableEntityException("Este recurso possui reservas vinculadas e não pode ser excluído.");
        }
        resources.delete(resource);
        resources.flush();
    }

    private User currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (
            auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken
        ) throw new ForbiddenException("Entre no Portal para acessar a agenda.");
        String username = auth.getPrincipal() instanceof Jwt jwt ? jwt.getClaimAsString("username") : auth.getName();
        if (username == null) throw new ForbiddenException("Usuário não identificado.");
        return users.findByUsername(username).orElseThrow(() -> new ForbiddenException("Usuário não encontrado."));
    }

    private boolean canEdit(ScheduleBooking booking, User actor) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        boolean admin =
            auth != null &&
            auth
                .getAuthorities()
                .stream()
                .anyMatch(role -> Set.of("ROLE_ADMIN", "ROLE_SCHEDULE_ADMIN").contains(role.getAuthority()));
        return (
            admin || (booking.getCreatedBy() != null && Objects.equals(booking.getCreatedBy().getId(), actor.getId()))
        );
    }

    private void requireOwner(ScheduleBooking booking, User actor) {
        if (!canEdit(booking, actor)) throw new ForbiddenException(
            "Somente o autor da reserva ou um administrador da Agenda pode alterar ou excluir esta reserva."
        );
    }

    private Set<Long> excluded(Long id) {
        Set<Long> result = new HashSet<>();
        for (var item : exclusions.findByBookingId(id)) result.add(item.getOccurrenceIndex());
        return result;
    }

    private long occurrenceIndex(ScheduleBooking booking, Long index) {
        if (index == null) index = 0L;
        ScheduleOccurrences.at(booking, index);
        if (
            exclusions.existsByBookingIdAndOccurrenceIndex(booking.getId(), index)
        ) throw new ResourceNotFoundException();
        return index;
    }

    public ScheduleBookingDto booking(Long id, Long index) {
        User actor = currentUser();
        ScheduleBooking booking = bookings.findById(id).orElseThrow(ResourceNotFoundException::new);
        long selected = occurrenceIndex(booking, index);
        LocalDateTime start = ScheduleOccurrences.at(booking, selected);
        return new ScheduleBookingDto(
            booking,
            start,
            start.plus(Duration.between(booking.getStart(), booking.getEnd())),
            selected,
            canEdit(booking, actor)
        );
    }

    @Transactional
    public ScheduleBookingDto createBooking(ScheduleBookingInputDto input) {
        User actor = currentUser();
        ScheduleBooking booking = new ScheduleBooking();
        booking.setCreatedBy(actor);
        booking.setCreatedAt(LocalDateTime.now());
        return writeBooking(booking, input, input.getStart(), actor);
    }

    @Transactional
    public ScheduleBookingDto updateBooking(Long id, ScheduleBookingInputDto input) {
        User actor = currentUser();
        ScheduleBooking booking = bookings.findForUpdate(id).orElseThrow(ResourceNotFoundException::new);
        requireOwner(booking, actor);
        checkVersion(booking, input.getVersion());
        long index = occurrenceIndex(booking, input.getOccurrenceIndex());
        LocalDateTime selected = ScheduleOccurrences.at(booking, index);
        if (input.getStart() == null) throw new UnprocessableEntityException("Informe o início da reserva.");
        LocalDateTime rootStart = switch (booking.getRecurrence()) {
            case NONE -> input.getStart();
            case DAILY -> input.getStart().minusDays(index);
            case WEEKLY -> input.getStart().minusWeeks(index);
            case MONTHLY -> selected.toLocalDate().equals(input.getStart().toLocalDate())
                ? booking.getStart().toLocalDate().atTime(input.getStart().toLocalTime())
                : input.getStart().minusMonths(index);
        };
        if (input.getRecurrence() != booking.getRecurrence()) exclusions.deleteByBookingId(id);
        return writeBooking(booking, input, rootStart, actor);
    }

    private ScheduleBookingDto writeBooking(
        ScheduleBooking booking,
        ScheduleBookingInputDto input,
        LocalDateTime rootStart,
        User actor
    ) {
        if (
            input.getStart() == null || input.getEnd() == null || !input.getEnd().isAfter(input.getStart())
        ) throw new UnprocessableEntityException("O término deve ser posterior ao início.");
        if (
            input.isAllDay() &&
            (!input.getStart().toLocalTime().equals(LocalTime.MIDNIGHT) ||
                !input.getEnd().toLocalTime().equals(LocalTime.MIDNIGHT))
        ) throw new UnprocessableEntityException(
            "Reservas de dia todo devem começar e terminar à meia-noite; o término é exclusivo."
        );
        if (!input.isAllDay()) {
            var config = settings.findTopByOrderByIdAsc().orElseThrow(ResourceNotFoundException::new);
            if (
                !input.getStart().toLocalDate().equals(input.getEnd().toLocalDate()) ||
                input.getStart().toLocalTime().isBefore(config.getOpeningTime()) ||
                input.getEnd().toLocalTime().isAfter(config.getClosingTime())
            ) throw new UnprocessableEntityException(
                "As reservas devem respeitar o horário de atendimento: " +
                    config.getOpeningTime() +
                    " às " +
                    config.getClosingTime() +
                    "."
            );
        }
        var resource = resources.findForUpdate(input.getResourceId()).orElseThrow(ResourceNotFoundException::new);
        booking.setResource(resource);
        booking.setTitle(input.getTitle().strip());
        booking.setDescription(input.getDescription() == null ? "" : input.getDescription().strip());
        booking.setStart(rootStart);
        booking.setEnd(rootStart.plus(Duration.between(input.getStart(), input.getEnd())));
        booking.setAllDay(input.isAllDay());
        booking.setRecurrence(input.getRecurrence() == null ? ScheduleRecurrence.NONE : input.getRecurrence());
        booking.setUpdatedAt(LocalDateTime.now());
        ScheduleOccurrences.validate(booking);
        Set<Long> ownExclusions = booking.getId() == null ? Set.of() : excluded(booking.getId());
        for (var other : bookings.findByResourceId(resource.getId())) {
            if (Objects.equals(other.getId(), booking.getId())) continue;
            if (
                ScheduleOccurrences.conflicts(booking, ownExclusions, other, excluded(other.getId()))
            ) throw new UnprocessableEntityException("Este recurso já possui uma reserva nesse período.");
        }
        bookings.saveAndFlush(booking);
        return new ScheduleBookingDto(booking, booking.getStart(), booking.getEnd(), 0L, canEdit(booking, actor));
    }

    @Transactional
    public void deleteBooking(Long id, Long version) {
        deleteBooking(id, version, 0L, false);
    }

    @Transactional
    public void deleteBooking(Long id, Long version, Long index, boolean allOccurrences) {
        User actor = currentUser();
        var booking = bookings.findForUpdate(id).orElseThrow(ResourceNotFoundException::new);
        requireOwner(booking, actor);
        checkVersion(booking, version);
        long selected = occurrenceIndex(booking, index);
        if (booking.getRecurrence() == ScheduleRecurrence.NONE || allOccurrences) {
            bookings.delete(booking);
            bookings.flush();
        } else {
            var item = new ScheduleBookingExclusion();
            item.setBooking(booking);
            item.setOccurrenceIndex(selected);
            exclusions.save(item);
            booking.setUpdatedAt(LocalDateTime.now());
            bookings.saveAndFlush(booking);
        }
    }

    private void checkVersion(ScheduleBooking booking, Long version) {
        if (version == null || !Objects.equals(booking.getVersion(), version)) throw new UnprocessableEntityException(
            "A reserva foi alterada por outra pessoa. Atualize a agenda antes de continuar."
        );
    }
}
