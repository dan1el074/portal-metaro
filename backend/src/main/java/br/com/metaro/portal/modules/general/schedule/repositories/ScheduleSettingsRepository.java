package br.com.metaro.portal.modules.general.schedule.repositories;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleSettings;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.*;

public interface ScheduleSettingsRepository extends JpaRepository<ScheduleSettings, Long> {
    Optional<ScheduleSettings> findFirstByOrderByIdAsc();

    @Lock(LockModeType.PESSIMISTIC_READ)
    Optional<ScheduleSettings> findTopByOrderByIdAsc();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from ScheduleSettings s where s.id = :id")
    Optional<ScheduleSettings> findForUpdate(Long id);
}
