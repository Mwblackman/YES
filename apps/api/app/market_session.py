from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
VALID_MARKET_SESSIONS = {"premarket", "regular", "after-hours", "closed"}

PREMARKET_START = time(4, 0)
REGULAR_START = time(9, 30)
REGULAR_END = time(16, 0)
AFTER_HOURS_END = time(20, 0)


@dataclass(frozen=True)
class MarketStatus:
    session: str
    is_open: bool
    timestamp_et: str


def current_market_status(now: datetime | None = None, override_session: str | None = None) -> MarketStatus:
    now_et = _coerce_to_et(now)
    t = now_et.time()

    if override_session in VALID_MARKET_SESSIONS:
        session = override_session
    elif not _is_nyse_trading_day(now_et.date()):
        session = "closed"
    elif PREMARKET_START <= t < REGULAR_START:
        session = "premarket"
    elif REGULAR_START <= t < REGULAR_END:
        session = "regular"
    elif REGULAR_END <= t < AFTER_HOURS_END:
        session = "after-hours"
    else:
        session = "closed"

    return MarketStatus(
        session=session,
        is_open=session != "closed",
        timestamp_et=now_et.isoformat(),
    )


def _coerce_to_et(now: datetime | None) -> datetime:
    if now is None:
        return datetime.now(ET)
    if now.tzinfo is None:
        return now.replace(tzinfo=ET)
    return now.astimezone(ET)


def _is_nyse_trading_day(day: date) -> bool:
    # Monday=0 ... Sunday=6
    if day.weekday() >= 5:
        return False

    holiday_years = (day.year - 1, day.year, day.year + 1)
    holidays = set()
    for year in holiday_years:
        holidays.update(_nyse_holidays_for_year(year))
    return day not in holidays


def _nyse_holidays_for_year(year: int) -> set[date]:
    holidays = {
        _observed_holiday(date(year, 1, 1)),  # New Year's Day
        _nth_weekday(year, 1, 0, 3),  # Martin Luther King Jr. Day (3rd Monday, Jan)
        _nth_weekday(year, 2, 0, 3),  # Washington's Birthday/Presidents Day (3rd Monday, Feb)
        _good_friday(year),
        _last_weekday(year, 5, 0),  # Memorial Day (last Monday, May)
        _observed_holiday(date(year, 7, 4)),  # Independence Day
        _nth_weekday(year, 9, 0, 1),  # Labor Day (1st Monday, Sep)
        _nth_weekday(year, 11, 3, 4),  # Thanksgiving Day (4th Thursday, Nov)
        _observed_holiday(date(year, 12, 25)),  # Christmas Day
    }

    # Juneteenth became a full NYSE holiday in 2022.
    if year >= 2022:
        holidays.add(_observed_holiday(date(year, 6, 19)))

    return holidays


def _observed_holiday(day: date) -> date:
    if day.weekday() == 5:  # Saturday
        return day - timedelta(days=1)
    if day.weekday() == 6:  # Sunday
        return day + timedelta(days=1)
    return day


def _nth_weekday(year: int, month: int, weekday: int, n: int) -> date:
    d = date(year, month, 1)
    days_until_weekday = (weekday - d.weekday()) % 7
    d += timedelta(days=days_until_weekday)
    d += timedelta(weeks=n - 1)
    return d


def _last_weekday(year: int, month: int, weekday: int) -> date:
    if month == 12:
        d = date(year + 1, 1, 1) - timedelta(days=1)
    else:
        d = date(year, month + 1, 1) - timedelta(days=1)
    while d.weekday() != weekday:
        d -= timedelta(days=1)
    return d


def _good_friday(year: int) -> date:
    return _easter_sunday(year) - timedelta(days=2)


def _easter_sunday(year: int) -> date:
    # Gregorian calendar, Meeus/Jones/Butcher algorithm.
    a = year % 19
    b = year // 100
    c = year % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return date(year, month, day)
