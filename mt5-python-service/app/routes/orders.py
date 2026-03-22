from fastapi import APIRouter, Depends

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.orders import CloseOrderRequest, MarketOrderRequest, OrderResponse
from app.services.order_service import close_position, place_market_order

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("/market", response_model=OrderResponse)
def market_order(
    payload: MarketOrderRequest,
    client: MT5Client = Depends(get_mt5_client),
) -> dict:
    return place_market_order(client, payload.model_dump())


@router.post("/close", response_model=OrderResponse)
def close_order(
    payload: CloseOrderRequest,
    client: MT5Client = Depends(get_mt5_client),
) -> dict:
    return close_position(client, payload.model_dump())
