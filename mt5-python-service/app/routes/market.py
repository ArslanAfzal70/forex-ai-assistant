from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.market import MarketCandlesResponse
from app.services.market_service import get_candles

router = APIRouter(prefix="/market", tags=["market"])


def _parse_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


@router.get("/candles", response_model=MarketCandlesResponse)
def market_candles(
    symbol: str = Query(...),
    timeframe: str = Query(...),
    count: int = Query(default=300, ge=1, le=5000),
    date_from: str | None = Query(default=None, alias="from"),
    date_to: str | None = Query(default=None, alias="to"),
    client: MT5Client = Depends(get_mt5_client),
) -> dict:
    return get_candles(client, symbol, timeframe, count, _parse_datetime(date_from), _parse_datetime(date_to))
