from app.mt5_client import MT5Client
from app.utils.mapper import map_position


def get_positions(client: MT5Client, symbol: str | None = None) -> list[dict]:
    positions = client.get_positions(symbol)
    digits_by_symbol: dict[str, int | None] = {}
    result = []
    for position in positions:
        position_symbol = position.symbol
        if position_symbol not in digits_by_symbol:
            digits_by_symbol[position_symbol] = client.get_symbol_info(position_symbol).digits
        result.append(map_position(position, digits_by_symbol[position_symbol]))
    return result
