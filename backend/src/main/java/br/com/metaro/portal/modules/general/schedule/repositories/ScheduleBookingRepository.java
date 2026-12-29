package br.com.metaro.portal.modules.general.schedule.repositories;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleBooking;
import jakarta.persistence.LockModeType;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.data.jpa.repository.*;

public interface ScheduleBookingRepository extends JpaRepository<ScheduleBooking, Long> {
    boolean existsByResourceId(Long resourceId);
    List<ScheduleBooking> findByResourceId(Long resourceId);

    @Query(
        "select b from ScheduleBooking b join fetch b.resource r join fetch r.group left join fetch b.createdBy where b.start < :end and (b.recurrence <> br.com.metaro.portal.modules.general.schedule.entities.ScheduleRecurrence.NONE or b.end > :start) order by b.start"
    )
    List<ScheduleBooking> findInRange(LocalDateTime start, LocalDateTime end);

    @Query(
        "select count(b) from ScheduleBooking b where b.resource.id = :resourceId and (:id is null or b.id <> :id) and b.start < :end and b.end > :start"
    )
    long countConflicts(Long resourceId, Long id, LocalDateTime start, LocalDateTime end);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from ScheduleBooking b where b.id = :id")
    Optional<ScheduleBooking> findForUpdate(Long id);
}
