from pydantic import BaseModel


class Candle(BaseModel):
    time: str
    open: float
    high: float
    low: float
    close: float
    tick_volume: int


class MarketCandlesResponse(BaseModel):
    symbol: str
    timeframe: str
    candles: list[Candle]
