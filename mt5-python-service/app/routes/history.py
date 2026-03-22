from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.history import HistoryDeal, HistoryOrder
from app.services.history_service import get_deal_history, get_order_history

router = APIRouter(prefix="/history", tags=["history"])



def _parse_datetime(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


@router.get("/orders", response_model=list[HistoryOrder])
def history_orders(
    date_from: str = Query(..., alias="from"),
    date_to: str = Query(..., alias="to"),
    client: MT5Client = Depends(get_mt5_client),
) -> list[dict]:
    return get_order_history(client, _parse_datetime(date_from), _parse_datetime(date_to))


@router.get("/deals", response_model=list[HistoryDeal])
def history_deals(
    date_from: str = Query(..., alias="from"),
    date_to: str = Query(..., alias="to"),
    client: MT5Client = Depends(get_mt5_client),
) -> list[dict]:
    return get_deal_history(client, _parse_datetime(date_from), _parse_datetime(date_to))
