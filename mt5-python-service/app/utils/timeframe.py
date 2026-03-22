from app.utils.errors import MT5ServiceError

try:
    import MetaTrader5 as mt5
except ImportError:  # pragma: no cover - depends on local MT5 install
    mt5 = None


TIMEFRAME_MAP = {
    "M1": "TIMEFRAME_M1",
    "M5": "TIMEFRAME_M5",
    "M15": "TIMEFRAME_M15",
    "M30": "TIMEFRAME_M30",
    "H1": "TIMEFRAME_H1",
    "H4": "TIMEFRAME_H4",
    "D1": "TIMEFRAME_D1",
}



def timeframe_to_mt5(timeframe: str) -> int:
    normalized = timeframe.upper()
    if normalized not in TIMEFRAME_MAP:
        raise MT5ServiceError("INVALID_TIMEFRAME", f"Unsupported timeframe: {timeframe}", 422)
    if mt5 is None:
        raise MT5ServiceError(
            "MT5_IMPORT_ERROR",
            "MetaTrader5 package is not available in this environment",
            503,
        )
    return getattr(mt5, TIMEFRAME_MAP[normalized])



def timeframe_seconds(timeframe: str) -> int:
    mapping = {
        "M1": 60,
        "M5": 300,
        "M15": 900,
        "M30": 1800,
        "H1": 3600,
        "H4": 14400,
        "D1": 86400,
    }
    normalized = timeframe.upper()
    if normalized not in mapping:
        raise MT5ServiceError("INVALID_TIMEFRAME", f"Unsupported timeframe: {timeframe}", 422)
    return mapping[normalized]
