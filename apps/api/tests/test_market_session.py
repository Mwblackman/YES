from datetime import datetime

import pytest

from app.market_session import current_market_status


@pytest.mark.parametrize(
    ("dt", "expected_session", "expected_is_open"),
    [
        (datetime(2026, 4, 9, 8, 0), "premarket", True),
        (datetime(2026, 4, 9, 10, 0), "regular", True),
        (datetime(2026, 4, 9, 18, 0), "after-hours", True),
        (datetime(2026, 4, 9, 21, 0), "closed", False),
        (datetime(2026, 4, 11, 10, 0), "closed", False),  # Saturday
        (datetime(2026, 4, 3, 10, 0), "closed", False),  # Good Friday
        (datetime(2026, 6, 19, 10, 0), "closed", False),  # Juneteenth
        (datetime(2026, 12, 25, 10, 0), "closed", False),  # Christmas
        (datetime(2021, 12, 31, 10, 0), "closed", False),  # Observed New Year (2022-01-01 is Saturday)
    ],
)
def test_market_session_honors_nyse_hours_and_holidays(
    dt: datetime, expected_session: str, expected_is_open: bool
) -> None:
    status = current_market_status(dt)
    assert status.session == expected_session
    assert status.is_open is expected_is_open


def test_market_session_override_forces_requested_session() -> None:
    status = current_market_status(datetime(2026, 4, 11, 10, 0), override_session="regular")
    assert status.session == "regular"
    assert status.is_open is True
