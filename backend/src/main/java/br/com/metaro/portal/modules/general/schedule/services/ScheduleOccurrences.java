package br.com.metaro.portal.modules.general.schedule.services;

import br.com.metaro.portal.core.services.exceptions.UnprocessableEntityException;
import br.com.metaro.portal.modules.general.schedule.entities.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import lombok.AllArgsConstructor;
import lombok.Getter;

public final class ScheduleOccurrences {

    private ScheduleOccurrences() {}

    @Getter
    @AllArgsConstructor
    public static class Occurrence {
        private final long index;
        private final LocalDateTime start;
        private final LocalDateTime end;
    }

    public static LocalDateTime at(ScheduleBooking booking, long index) {
        if (
            index < 0 || (booking.getRecurrence() == ScheduleRecurrence.NONE && index != 0)
        ) throw new UnprocessableEntityException("Ocorrência inválida.");
        try {
            return switch (booking.getRecurrence()) {
                case NONE -> booking.getStart();
                case DAILY -> booking.getStart().plusDays(index);
                case WEEKLY -> booking.getStart().plusWeeks(index);
                case MONTHLY -> booking.getStart().plusMonths(index);
            };
        } catch (DateTimeException | ArithmeticException error) {
            throw new UnprocessableEntityException("Ocorrência inválida.");
        }
    }

    public static void validate(ScheduleBooking booking) {
        Duration length = Duration.between(booking.getStart(), booking.getEnd());
        long limit = switch (booking.getRecurrence()) {
            case NONE -> Long.MAX_VALUE;
            case DAILY -> 1;
            case WEEKLY -> 7;
            case MONTHLY -> 28;
        };
        if (
            !length.isPositive() ||
            (booking.getRecurrence() != ScheduleRecurrence.NONE && length.compareTo(Duration.ofDays(limit)) > 0)
        ) throw new UnprocessableEntityException("A duração da reserva sobrepõe outra ocorrência da repetição.");
    }

    public static List<Occurrence> inRange(
        ScheduleBooking booking,
        LocalDateTime from,
        LocalDateTime to,
        Set<Long> excluded
    ) {
        List<Occurrence> result = new ArrayList<>();
        iterator(booking, from, to, excluded).forEachRemaining(result::add);
        return result;
    }

    private static Iterator<Occurrence> iterator(
        ScheduleBooking booking,
        LocalDateTime from,
        LocalDateTime to,
        Set<Long> excluded
    ) {
        Duration length = Duration.between(booking.getStart(), booking.getEnd());
        LocalDateTime cutoff = from.minus(length);
        long initial = switch (booking.getRecurrence()) {
            case NONE -> 0;
            case DAILY -> ChronoUnit.DAYS.between(booking.getStart().toLocalDate(), cutoff.toLocalDate());
            case WEEKLY -> Math.floorDiv(
                ChronoUnit.DAYS.between(booking.getStart().toLocalDate(), cutoff.toLocalDate()),
                7
            );
            case MONTHLY -> ChronoUnit.MONTHS.between(YearMonth.from(booking.getStart()), YearMonth.from(cutoff));
        };
        return new Iterator<>() {
            private long index = Math.max(0, initial);
            private Occurrence next = findNext();

            private Occurrence findNext() {
                while (booking.getRecurrence() != ScheduleRecurrence.NONE || index == 0) {
                    long candidate = index++;
                    LocalDateTime start = at(booking, candidate);
                    if (!start.isBefore(to)) return null;
                    LocalDateTime end = start.plus(length);
                    if (end.isAfter(from) && !excluded.contains(candidate)) return new Occurrence(
                        candidate,
                        start,
                        end
                    );
                }
                return null;
            }

            @Override
            public boolean hasNext() {
                return next != null;
            }

            @Override
            public Occurrence next() {
                if (next == null) throw new NoSuchElementException();
                Occurrence result = next;
                next = findNext();
                return result;
            }
        };
    }

    public static boolean conflicts(ScheduleBooking a, Set<Long> excludedA, ScheduleBooking b, Set<Long> excludedB) {
        if (a.getRecurrence() == ScheduleRecurrence.NONE) return !inRange(
            b,
            a.getStart(),
            a.getEnd(),
            excludedB
        ).isEmpty();
        if (b.getRecurrence() == ScheduleRecurrence.NONE) return !inRange(
            a,
            b.getStart(),
            b.getEnd(),
            excludedA
        ).isEmpty();
        if (
            !a.isAllDay() &&
            !b.isAllDay() &&
            (!a.getStart().toLocalTime().isBefore(b.getEnd().toLocalTime()) ||
                !a.getEnd().toLocalTime().isAfter(b.getStart().toLocalTime()))
        ) return false;
        // Gregorian dates and weekdays repeat every 400 years. Finite exclusions cannot
        // remove conflicts that recur indefinitely, so compare one complete cycle lazily.
        LocalDateTime from = LocalDateTime.of(2000, 2, 1, 0, 0),
            to = from.plusYears(400);
        Iterator<Occurrence> first = iterator(pattern(a), from, to, Set.of()),
            second = iterator(pattern(b), from, to, Set.of());
        Occurrence x = first.hasNext() ? first.next() : null,
            y = second.hasNext() ? second.next() : null;
        while (x != null && y != null) {
            if (x.getStart().isBefore(y.getEnd()) && x.getEnd().isAfter(y.getStart())) return true;
            if (!x.getEnd().isAfter(y.getStart())) x = first.hasNext() ? first.next() : null;
            else y = second.hasNext() ? second.next() : null;
        }
        return false;
    }

    private static ScheduleBooking pattern(ScheduleBooking source) {
        LocalDate start = LocalDate.of(2000, 1, 1);
        if (source.getRecurrence() == ScheduleRecurrence.WEEKLY) start = start.plusDays(
            Math.floorMod(source.getStart().getDayOfWeek().getValue() - start.getDayOfWeek().getValue(), 7)
        );
        else if (source.getRecurrence() == ScheduleRecurrence.MONTHLY) start = start.withDayOfMonth(
            source.getStart().getDayOfMonth()
        );
        ScheduleBooking booking = new ScheduleBooking();
        booking.setRecurrence(source.getRecurrence());
        booking.setStart(start.atTime(source.getStart().toLocalTime()));
        booking.setEnd(booking.getStart().plus(Duration.between(source.getStart(), source.getEnd())));
        booking.setAllDay(source.isAllDay());
        return booking;
    }
}
