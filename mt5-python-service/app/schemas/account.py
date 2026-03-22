from pydantic import BaseModel


class AccountResponse(BaseModel):
    login: int | None = None
    server: str | None = None
    trade_mode: str
    balance: float
    equity: float
    margin: float
    free_margin: float
    profit: float
    currency: str | None = None
