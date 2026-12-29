package br.com.metaro.portal.modules.general.schedule.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(
    name = "tb_schedule_booking_exclusion",
    uniqueConstraints = @UniqueConstraint(columnNames = { "booking_id", "occurrence_index" })
)
@Getter
@Setter
public class ScheduleBookingExclusion {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false)
    private ScheduleBooking booking;

    @Column(name = "occurrence_index", nullable = false)
    private Long occurrenceIndex;
}
