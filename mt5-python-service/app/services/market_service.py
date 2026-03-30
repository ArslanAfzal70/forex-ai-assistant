from app.mt5_client import MT5Client
from app.utils.mapper import map_candle


def get_candles(client: MT5Client, symbol: str, timeframe: str, count: int, date_from=None, date_to=None) -> dict:
    symbol_info = client.get_symbol_info(symbol)
    candles = client.get_candles_range(symbol, timeframe, date_from, date_to) if date_from and date_to else client.get_candles(symbol, timeframe, count)
    return {
        "symbol": symbol.upper(),
        "timeframe": timeframe.upper(),
        "candles": [map_candle(candle, symbol_info.digits) for candle in candles],
    }
