from app.mt5_client import MT5Client
from app.utils.mapper import map_symbol



def get_symbol(client: MT5Client, symbol: str) -> dict:
    return map_symbol(client.get_symbol_info(symbol))
