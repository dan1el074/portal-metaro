package br.com.metaro.portal.modules.general.schedule.repositories;

import br.com.metaro.portal.modules.general.schedule.entities.ScheduleBookingExclusion;
import java.util.*;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ScheduleBookingExclusionRepository extends JpaRepository<ScheduleBookingExclusion, Long> {
    List<ScheduleBookingExclusion> findByBookingIdIn(Collection<Long> ids);
    List<ScheduleBookingExclusion> findByBookingId(Long id);
    boolean existsByBookingIdAndOccurrenceIndex(Long id, Long occurrenceIndex);
    void deleteByBookingId(Long id);
}
