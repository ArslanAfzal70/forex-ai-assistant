from app.mt5_client import MT5Client
from app.utils.mapper import map_position



def get_positions(client: MT5Client, symbol: str | None = None) -> list[dict]:
    digits = client.get_symbol_info(symbol).digits if symbol else None
    return [map_position(position, digits) for position in client.get_positions(symbol)]
