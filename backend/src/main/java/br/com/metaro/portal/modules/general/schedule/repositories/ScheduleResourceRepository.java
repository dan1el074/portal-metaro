package br.com.metaro.portal.modules.general.schedule.repositories;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleResource;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.*;

public interface ScheduleResourceRepository extends JpaRepository<ScheduleResource, Long> {
    boolean existsByGroupId(Long groupId);

    boolean existsByPatrimonyAndIdNot(String patrimony, Long id);

    boolean existsByPatrimony(String patrimony);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from ScheduleResource r where r.id = :id")
    Optional<ScheduleResource> findForUpdate(Long id);
}
