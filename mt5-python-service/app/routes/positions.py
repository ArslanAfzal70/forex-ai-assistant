from fastapi import APIRouter, Depends, Query

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.positions import PositionResponse
from app.services.position_service import get_positions

router = APIRouter(prefix="/positions", tags=["positions"])


@router.get("", response_model=list[PositionResponse])
def positions(
    symbol: str | None = Query(default=None),
    client: MT5Client = Depends(get_mt5_client),
) -> list[dict]:
    return get_positions(client, symbol=symbol)
