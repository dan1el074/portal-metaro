package br.com.metaro.portal.modules.general.schedule.repositories;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleGroup;
import br.com.metaro.portal.modules.general.schedule.entities.ScheduleKind;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.*;

public interface ScheduleGroupRepository extends JpaRepository<ScheduleGroup, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select g from ScheduleGroup g where g.id = :id")
    Optional<ScheduleGroup> findForUpdate(Long id);

    boolean existsByKindAndNameIgnoreCaseAndIdNot(ScheduleKind kind, String name, Long id);

    List<ScheduleGroup> findAllByKind(ScheduleKind kind);

    boolean existsByKindAndNameIgnoreCase(ScheduleKind kind, String name);
}
