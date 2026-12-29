package br.com.metaro.portal.modules.general.schedule;

import static org.assertj.core.api.Assertions.*;

import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

class ScheduleMigrationTests {

    @Test
    void createsNumericIdentifiersRelationshipsAndOptionalPatrimonyInOneMigration() throws Exception {
        String url = "jdbc:h2:mem:schedule-migration-" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1";
        Flyway previous = Flyway.configure()
            .dataSource(url, "sa", "")
            .locations("classpath:db/migration")
            .placeholders(schedulePlaceholders())
            .target("22")
            .load();
        previous.migrate();
        try (
            var connection = DriverManager.getConnection(url, "sa", "");
            var tables = connection.getMetaData().getTables(null, "PUBLIC", "TB_SCHEDULE_BOOKING", null)
        ) {
            assertThat(tables.next()).isFalse();
        }

        Flyway schedule = Flyway.configure()
            .dataSource(url, "sa", "")
            .locations("classpath:db/migration")
            .placeholders(schedulePlaceholders())
            .target("23")
            .load();
        assertThat(schedule.migrate().migrationsExecuted).isEqualTo(1);
        schedule.validate();
        assertThat(schedule.info().current().getVersion().toString()).isEqualTo("23");
        try (
            var connection = DriverManager.getConnection(url, "sa", "");
            var statement = connection.createStatement();
            var rows = statement.executeQuery("SELECT COUNT(*) FROM tb_role WHERE authority = 'ROLE_RANCH_TRANSFER'")
        ) {
            assertThat(rows.next()).isTrue();
            assertThat(rows.getInt(1)).isZero();
        }

        try (
            var connection = DriverManager.getConnection(url, "sa", "");
            var statement = connection.createStatement()
        ) {
            try (var rows = statement.executeQuery("SELECT COUNT(*) FROM tb_schedule_group WHERE kind = 'MEETING'")) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(1);
            }
            try (var rows = statement.executeQuery("SELECT COUNT(*) FROM tb_schedule_group WHERE kind = 'ASSET'")) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(1);
            }
            try (
                var rows = statement.executeQuery(
                    "SELECT COUNT(*) FROM tb_role WHERE authority = 'ROLE_SCHEDULE_ADMIN'"
                )
            ) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(1);
            }
            for (String table : new String[] { "TB_SCHEDULE_GROUP", "TB_SCHEDULE_RESOURCE", "TB_SCHEDULE_BOOKING" }) {
                try (var columns = connection.getMetaData().getColumns(null, "PUBLIC", table, "ID")) {
                    assertThat(columns.next()).isTrue();
                    assertThat(columns.getInt("DATA_TYPE")).isEqualTo(java.sql.Types.BIGINT);
                    assertThat(columns.getString("IS_AUTOINCREMENT")).isEqualTo("YES");
                }
            }
            try (var columns = connection.getMetaData().getColumns(null, "PUBLIC", "TB_SCHEDULE_GROUP", "NAME_KEY")) {
                assertThat(columns.next()).isFalse();
            }
            assertThatThrownBy(() ->
                statement.execute(
                    "INSERT INTO tb_schedule_group(name, kind, color) VALUES ('projetor', 'ASSET', '#7953bd')"
                )
            ).isInstanceOf(SQLException.class);
            statement.execute(
                "INSERT INTO tb_schedule_group(name, kind, color) VALUES ('projetor', 'MEETING', '#2878bf')"
            );
            try (
                var rows = statement.executeQuery(
                    "SELECT name FROM tb_schedule_group WHERE kind = 'ASSET' AND name = 'projetor'"
                )
            ) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isEqualTo("Projetor");
            }
            long groupId;
            try (
                var insert = connection.prepareStatement(
                    "INSERT INTO tb_schedule_group(name, kind, color) VALUES ('Novo tipo', 'ASSET', '#7953bd')",
                    Statement.RETURN_GENERATED_KEYS
                )
            ) {
                insert.executeUpdate();
                try (var keys = insert.getGeneratedKeys()) {
                    assertThat(keys.next()).isTrue();
                    groupId = keys.getLong(1);
                    assertThat(groupId).isGreaterThan(2);
                }
            }
            long resourceId = 0;
            for (String name : new String[] { "Notebook A", "Notebook B" }) {
                try (
                    var insert = connection.prepareStatement(
                        "INSERT INTO tb_schedule_resource(name, group_id) VALUES (?, ?)",
                        Statement.RETURN_GENERATED_KEYS
                    )
                ) {
                    insert.setString(1, name);
                    insert.setLong(2, groupId);
                    insert.executeUpdate();
                    try (var keys = insert.getGeneratedKeys()) {
                        assertThat(keys.next()).isTrue();
                        long nextId = keys.getLong(1);
                        assertThat(nextId).isGreaterThan(resourceId);
                        resourceId = nextId;
                    }
                }
            }
            try (
                var rows = statement.executeQuery("SELECT COUNT(*) FROM tb_schedule_resource WHERE patrimony IS NULL")
            ) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(2);
            }
            try (
                var insert = connection.prepareStatement(
                    """
                    INSERT INTO tb_schedule_booking(version, title, resource_id, starts_at, ends_at, all_day)
                    VALUES (0, 'Nova reserva', ?, TIMESTAMP '2026-12-23 08:00:00', TIMESTAMP '2026-12-23 09:00:00', FALSE)
                    """,
                    Statement.RETURN_GENERATED_KEYS
                )
            ) {
                insert.setLong(1, resourceId);
                insert.executeUpdate();
                try (var keys = insert.getGeneratedKeys()) {
                    assertThat(keys.next()).isTrue();
                    assertThat(keys.getLong(1)).isPositive();
                }
            }
            try (
                var rows = statement.executeQuery(
                    """
                    SELECT b.title, r.id, g.id
                    FROM tb_schedule_booking b
                    JOIN tb_schedule_resource r ON r.id = b.resource_id
                    JOIN tb_schedule_group g ON g.id = r.group_id
                    """
                )
            ) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isEqualTo("Nova reserva");
                assertThat(rows.getLong(2)).isEqualTo(resourceId);
                assertThat(rows.getLong(3)).isEqualTo(groupId);
            }
        }
        assertThat(schedule.migrate().migrationsExecuted).isZero();
    }

    @Test
    void createsTheFinalScheduleColumnsColorsAndDefaultHoursTogether() throws Exception {
        String url = "jdbc:h2:mem:schedule-schema-" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1";
        Flyway schema = Flyway.configure()
            .dataSource(url, "sa", "")
            .locations("classpath:db/migration")
            .placeholders(schedulePlaceholders())
            .load();
        schema.migrate();
        schema.validate();
        try (
            var connection = DriverManager.getConnection(url, "sa", "");
            var statement = connection.createStatement()
        ) {
            try (
                var rows = statement.executeQuery(
                    "SELECT opening_time, closing_time, work_start_time, work_end_time FROM tb_schedule_settings"
                )
            ) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getTime(1).toLocalTime()).isEqualTo(java.time.LocalTime.of(6, 0));
                assertThat(rows.getTime(2).toLocalTime()).isEqualTo(java.time.LocalTime.of(22, 0));
                assertThat(rows.getTime(3).toLocalTime()).isEqualTo(java.time.LocalTime.of(7, 30));
                assertThat(rows.getTime(4).toLocalTime()).isEqualTo(java.time.LocalTime.of(18, 0));
                assertThat(rows.next()).isFalse();
            }
            try (var rows = statement.executeQuery("SELECT color FROM tb_schedule_group")) {
                int count = 0;
                while (rows.next()) {
                    assertThat(rows.getString(1)).matches("#[0-9a-f]{6}");
                    count++;
                }
                assertThat(count).isEqualTo(2);
            }
            try (
                var column = connection.getMetaData().getColumns(null, "PUBLIC", "TB_SCHEDULE_BOOKING", "DESCRIPTION")
            ) {
                assertThat(column.next()).isTrue();
                assertThat(column.getString("IS_NULLABLE")).isEqualTo("NO");
                assertThat(column.getInt("COLUMN_SIZE")).isEqualTo(2000);
            }
            assertThatThrownBy(() ->
                statement.executeUpdate("UPDATE tb_schedule_settings SET work_start_time = TIME '05:00:00'")
            ).isInstanceOf(SQLException.class);
        }
    }

    @Test
    void rerunningTheConsolidatedMigrationPreservesReservationsAndCustomizedResourcesAndHours() throws Exception {
        String url = "jdbc:h2:mem:schedule-preserve-" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1";
        Flyway schema = Flyway.configure()
            .dataSource(url, "sa", "")
            .locations("classpath:db/migration")
            .placeholders(schedulePlaceholders())
            .load();
        schema.migrate();
        try (
            var connection = DriverManager.getConnection(url, "sa", "");
            var statement = connection.createStatement()
        ) {
            statement.executeUpdate("UPDATE tb_schedule_settings SET version = 1, work_start_time = TIME '09:00:00'");
            statement.executeUpdate("UPDATE tb_schedule_group SET color = '#7953bd' WHERE kind = 'MEETING'");
            statement.execute(
                "INSERT INTO tb_schedule_resource (name, group_id) SELECT 'Sala existente', id FROM tb_schedule_group WHERE kind = 'MEETING' LIMIT 1"
            );
            statement.execute(
                "INSERT INTO tb_schedule_booking (title, description, resource_id, starts_at, ends_at, all_day, version) SELECT 'Reserva existente', 'Observações preservadas', id, TIMESTAMP '2026-12-22 08:00:00', TIMESTAMP '2026-12-22 09:00:00', FALSE, 0 FROM tb_schedule_resource LIMIT 1"
            );
        }
        assertThat(schema.migrate().migrationsExecuted).isZero();
        schema.validate();
        try (
            var connection = DriverManager.getConnection(url, "sa", "");
            var statement = connection.createStatement()
        ) {
            try (var rows = statement.executeQuery("SELECT work_start_time FROM tb_schedule_settings")) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getTime(1).toLocalTime()).isEqualTo(java.time.LocalTime.of(9, 0));
            }
            try (
                var rows = statement.executeQuery(
                    "SELECT b.title, b.description, g.color FROM tb_schedule_booking b JOIN tb_schedule_resource r ON r.id = b.resource_id JOIN tb_schedule_group g ON g.id = r.group_id"
                )
            ) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isEqualTo("Reserva existente");
                assertThat(rows.getString(2)).isEqualTo("Observações preservadas");
                assertThat(rows.getString(3)).isEqualTo("#7953bd");
            }
        }
    }

    private Map<String, String> schedulePlaceholders() {
        return Map.of(
            "schedule_group_before_create",
            "SET IGNORECASE TRUE;",
            "schedule_group_kind_type",
            "VARCHAR_CASESENSITIVE(16)",
            "schedule_group_after_create",
            "SET IGNORECASE FALSE;",
            "schedule_group_name_index",
            "name",
            "schedule_group_before_alter",
            "SET MODE REGULAR;",
            "schedule_group_after_alter",
            "SET MODE PostgreSQL;"
        );
    }
}
