from fastapi import APIRouter, Depends, Query

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.market import MarketCandlesResponse
from app.services.market_service import get_candles

router = APIRouter(prefix="/market", tags=["market"])


@router.get("/candles", response_model=MarketCandlesResponse)
def market_candles(
    symbol: str = Query(...),
    timeframe: str = Query(...),
    count: int = Query(default=300, ge=1, le=5000),
    client: MT5Client = Depends(get_mt5_client),
) -> dict:
    return get_candles(client, symbol, timeframe, count)
