from pydantic import BaseModel


class SymbolResponse(BaseModel):
    symbol: str | None = None
    digits: int | None = None
    point: float
    trade_mode: int | None = None
    volume_min: float
    volume_max: float
    volume_step: float
    trade_stops_level: int
    spread: int
    tick_value: float
    tick_size: float
    contract_size: float
    margin_initial: float
    margin_maintenance: float
    bid: float | None = None
    ask: float | None = None
    visible: bool
    select: bool
