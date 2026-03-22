from pydantic import BaseModel, Field


class MarketOrderRequest(BaseModel):
    symbol: str
    side: str
    volume: float
    stop_loss: float | None = None
    take_profit: float | None = None
    deviation_points: int = Field(default=20, ge=1)
    magic_number: int | None = None
    comment: str | None = None


class CloseOrderRequest(BaseModel):
    position_ticket: int
    deviation_points: int = Field(default=20, ge=1)


class OrderResponse(BaseModel):
    success: bool
    mt5_order_ticket: int | None = None
    mt5_position_ticket: int | None = None
    retcode: int | None = None
    message: str
    raw: dict
