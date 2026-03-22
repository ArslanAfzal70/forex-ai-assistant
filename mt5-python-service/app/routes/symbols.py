from fastapi import APIRouter, Depends

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.symbols import SymbolResponse
from app.services.symbol_service import get_symbol

router = APIRouter(prefix="/symbols", tags=["symbols"])


@router.get("/{symbol}", response_model=SymbolResponse)
def symbol(symbol: str, client: MT5Client = Depends(get_mt5_client)) -> dict:
    return get_symbol(client, symbol)
