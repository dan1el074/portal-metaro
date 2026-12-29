package br.com.metaro.portal.modules.general.schedule.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "tb_schedule_resource")
@Getter
@Setter
public class ScheduleResource {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String name;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "group_id", nullable = false)
    private ScheduleGroup group;

    @Column(length = 40, unique = true)
    private String patrimony;
}
