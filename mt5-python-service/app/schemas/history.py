from pydantic import BaseModel


class HistoryOrder(BaseModel):
    ticket: int
    position_id: int | None = None
    symbol: str | None = None
    type: int | None = None
    state: int | None = None
    volume_initial: float
    volume_current: float
    price_open: float
    stop_loss: float
    take_profit: float
    time_setup: str | None = None
    time_done: str | None = None
    raw: dict


class HistoryDeal(BaseModel):
    ticket: int
    order: int | None = None
    position_id: int | None = None
    symbol: str | None = None
    type: int | None = None
    entry: int | None = None
    volume: float
    price: float
    profit: float
    fee: float
    commission: float
    swap: float
    time: str | None = None
    raw: dict
