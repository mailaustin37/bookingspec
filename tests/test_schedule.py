import json
import unittest
from datetime import datetime, timedelta, timezone
from importlib.resources import files

from bookingspec import InvalidCase, check, expected_starts, probe_dates


def sample(name):
    return json.loads(
        files("bookingspec")
        .joinpath("samples")
        .joinpath(name + ".json")
        .read_text(encoding="utf-8")
    )


def window(**options):
    case = dict(
        kind="availability",
        zone="UTC",
        date="2026-02-01",
        opens="09:00",
        closes="10:00",
        slot_minutes=30,
    )
    return {**case, **options}


class Examples(unittest.TestCase):
    def test_recorded_and_control_cases(self):
        for name, counts in {
            "london": (2, 1, 1, 0),
            "london-control": (2, 2, 0, 0),
            "toronto": (3, 4, 0, 1),
            "lagos-march": (32, 24, 8, 0),
            "lagos-november": (32, 40, 0, 8),
            "new-york": (20, 20, 4, 4),
            "free-busy": (2, 2, 0, 0),
        }.items():
            with self.subTest(name=name):
                r = check(sample(name))
                self.assertEqual(
                    (r.expected_count, r.observed_count, len(r.missing), len(r.unexpected)), counts
                )
                self.assertEqual(r.ok, counts[2:] == (0, 0))
                self.assertFalse(r.duplicates)

    def test_changing_one_second_changes_final_start(self):
        c = sample("london")
        self.assertEqual(check(c).missing, ("2026-03-30T08:00:00Z",))
        c["until"] = "2026-03-30T07:59:59Z"
        self.assertTrue(check(c).ok)

    def test_extra_meeting_after_cutoff(self):
        c = sample("toronto")
        self.assertEqual(check(c).unexpected, ("2019-04-24T13:00:00Z",))
        c["until"] = "2019-04-24T09:00:00-04:00"
        self.assertTrue(check(c).ok)

    def test_count_alone_would_pass(self):
        r = check(sample("new-york"))
        self.assertEqual(r.observed_count, r.expected_count)
        self.assertFalse(r.ok)
        self.assertEqual(r.missing[0], "2026-03-08T17:00:00Z")
        self.assertEqual(r.unexpected[-1], "2026-03-08T22:45:00Z")

    def test_independent_of_input_order_and_offset(self):
        c = window(observed=["2026-02-01T10:30:00+01:00", "2026-02-01T09:00Z"])
        before = json.dumps(c)
        self.assertTrue(check(c).ok)
        self.assertEqual(before, json.dumps(c))

    def test_extra_copy_and_missing_start(self):
        r = check(window(observed=["2026-02-01T09:00Z", "2026-02-01T10:00+01:00"]))
        self.assertEqual(r.duplicates, ("2026-02-01T09:00:00Z",))
        self.assertEqual(r.missing, ("2026-02-01T09:30:00Z",))
        self.assertFalse(r.unexpected)
        self.assertFalse(r.ok)

    def test_repeated_extra_is_not_counted_twice(self):
        r = check(window(observed=3 * ["2026-02-01T11:00:00.250Z"]))
        self.assertEqual(len(r.unexpected), 1)
        self.assertEqual(len(r.duplicates), 2)
        self.assertEqual(r.unexpected[0], "2026-02-01T11:00:00.250000Z")

    def test_fractional_seconds_preserve_precision_across_offsets(self):
        for digits in range(1, 7):
            with self.subTest(digits=digits):
                part = "123456"[:digits]
                utc = f"2026-02-01T09:00:00.{part.ljust(6, '0')}Z"
                local = f"2026-02-01T10:00:00.{part}+01:00"
                r = check(window(observed=[local, utc]))
                self.assertEqual(r.unexpected, (utc,))
                self.assertEqual(r.duplicates, (utc,))

    def test_empty_and_no_capacity(self):
        self.assertTrue(check(window(observed=[], slot_minutes=61)).ok)
        self.assertEqual(len(check(window(observed=[])).missing), 2)


class CalendarRules(unittest.TestCase):
    def test_daily_interval(self):
        c = sample("london")
        c.update(frequency="daily", interval=3, until="2026-03-29T08:00:00Z")
        self.assertEqual(
            expected_starts(c),
            ["2026-03-23T09:00:00Z", "2026-03-26T09:00:00Z", "2026-03-29T08:00:00Z"],
        )

    def test_weekly_across_autumn(self):
        c = sample("london")
        c.update(start="2026-10-18T09:00", until="2026-10-25T09:00:00Z")
        self.assertEqual(expected_starts(c), ["2026-10-18T08:00:00Z", "2026-10-25T09:00:00Z"])

    def test_local_date_differs_from_utc(self):
        c = sample("london")
        c.update(zone="Pacific/Kiritimati", start="2026-01-01T00:00", until="2025-12-31T10:00:00Z")
        self.assertEqual(expected_starts(c), ["2025-12-31T10:00:00Z"])
        c["until"] = "2025-12-31T09:59:59Z"
        self.assertEqual(expected_starts(c), [])

    def test_leap_day(self):
        c = sample("london")
        c.update(start="2024-02-28T09:00", frequency="daily", until="2024-03-01T09:00Z")
        self.assertEqual(expected_starts(c)[1], "2024-02-29T09:00:00Z")

    def test_gap_and_fold_need_review(self):
        for d, problem in [("2026-03-29", "nonexistent"), ("2026-10-25", "ambiguous")]:
            with self.assertRaisesRegex(InvalidCase, problem):
                expected_starts(window(zone="Europe/London", date=d, opens="01:30", closes="02:30"))
            with self.assertRaisesRegex(InvalidCase, problem):
                expected_starts(dict(sample("london"), start=d + "T01:30", until=d + "T12:00Z"))

    def test_span_clock_change_by_elapsed_minutes(self):
        for d, size in [("2026-03-29", 6), ("2026-10-25", 10)]:
            starts = expected_starts(
                window(zone="Europe/London", date=d, opens="00:00", closes="04:00")
            )
            self.assertEqual(len(starts), size)
            self.assertEqual(len(set(starts)), size)

    def test_half_hour_clock_change(self):
        args = dict(zone="Australia/Lord_Howe", opens="00:00", closes="04:00")
        self.assertEqual(len(expected_starts(window(date="2026-04-05", **args))), 9)
        self.assertEqual(len(expected_starts(window(date="2026-10-04", **args))), 7)

    def test_busy_during_only_one_fold(self):
        c = window(
            zone="Europe/London",
            date="2026-10-25",
            opens="00:00",
            closes="04:00",
            busy=[["2026-10-25T01:00+01:00", "2026-10-25T01:30+01:00"]],
        )
        values = expected_starts(c)
        self.assertIn("2026-10-25T01:00:00Z", values)
        self.assertNotIn("2026-10-25T00:00:00Z", values)

    def test_controls_follow_server_even_when_host_does_not_change(self):
        self.assertEqual(probe_dates(2026, "Africa/Lagos"), [])
        self.assertEqual(
            probe_dates(2026, "Africa/Lagos", "America/Los_Angeles", "America/New_York"),
            ["2026-03-01", "2026-03-08", "2026-03-15", "2026-10-25", "2026-11-01", "2026-11-08"],
        )

    def test_partial_overlaps_and_adjacent_endpoints(self):
        c = window(
            slot_minutes=20, step_minutes=10, busy=[["2026-02-01T09:20Z", "2026-02-01T09:40Z"]]
        )
        self.assertEqual(expected_starts(c), ["2026-02-01T09:00:00Z", "2026-02-01T09:40:00Z"])

    def test_nested_unsorted_busy_blocks(self):
        def at(m):
            return (datetime(2026, 2, 1, 9, tzinfo=timezone.utc) + timedelta(minutes=m)).isoformat()

        blocks = [(15, 16), (45, 76), (5, 25), (-30, -2), (22, 28)]
        for slot in [1, 7, 10, 20]:
            for stride in [1, 3, 5, 15]:
                expected = [
                    at(m).replace("+00:00", "Z")
                    for m in range(0, 61 - slot, stride)
                    if all(m >= b or m + slot <= a for a, b in blocks)
                ]
                actual = expected_starts(
                    window(
                        slot_minutes=slot,
                        step_minutes=stride,
                        busy=[[at(a), at(b)] for a, b in blocks],
                    )
                )
                self.assertEqual(expected, actual)


class Validation(unittest.TestCase):
    def test_rejects_bad_schedules(self):
        for opts in [
            dict(kind="monthly"),
            dict(extra=1),
            dict(date="2026-02-30"),
            dict(zone="Bad/Zone"),
            dict(zone="../London"),
            dict(slot_minutes=True),
            dict(slot_minutes=0),
            dict(step_minutes=1.5),
            dict(closes="08:59"),
            dict(opens="9am"),
            dict(closes="24:00"),
            dict(busy=[["2026-03-01T00:00Z"]]),
            dict(busy=None),
            dict(busy=[["2026-03-01T00:00Z", "2026-03-01T00:00Z"]]),
        ]:
            with self.subTest(opts=opts), self.assertRaises(InvalidCase):
                expected_starts(window(**opts))

    def test_observations_require_offsets(self):
        for bad in [
            None,
            "text",
            {},
            ["2026-03-01T09:00"],
            ["2026-03-01T09:00+02:75"],
            [1],
            ["2026-03-01T09:00:01.1234567Z"],
        ]:
            with self.assertRaises(InvalidCase):
                check(window(observed=bad))
        with self.assertRaises(InvalidCase):
            check(window())

    def test_recurrence_limits_and_types(self):
        for opts in [
            dict(interval=0),
            dict(until="2026-03-01T09:00"),
            dict(start="2026-01-01T00:00Z"),
            dict(frequency="monthly"),
            dict(frequency="daily", until="2090-01-01T00:00Z"),
        ]:
            with self.assertRaises(InvalidCase):
                expected_starts(dict(sample("london"), **opts))

    def test_no_malformed_root_or_year(self):
        with self.assertRaises(InvalidCase):
            check([])
        for args in [(0, "UTC"), (2026,), ("2026", "UTC")]:
            with self.assertRaises(InvalidCase):
                probe_dates(*args)
