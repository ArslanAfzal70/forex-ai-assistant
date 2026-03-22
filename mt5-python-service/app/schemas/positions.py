from pydantic import BaseModel


class PositionResponse(BaseModel):
    ticket: int
    symbol: str
    side: str
    volume: float
    price_open: float
    stop_loss: float | None = None
    take_profit: float | None = None
    profit: float
    time: str | None = None
    raw: dict
