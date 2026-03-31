from datetime import UTC, datetime

from app.utils.numbers import normalize_price, normalize_volume

try:
    import MetaTrader5 as mt5
except ImportError:  # pragma: no cover
    mt5 = None


def _record_to_dict(record) -> dict:
    if record is None:
        return {}
    if hasattr(record, "_asdict"):
        return record._asdict()

    dtype = getattr(record, "dtype", None)
    names = getattr(dtype, "names", None)
    if names:
        normalized = {}
        for name in names:
            value = record[name]
            normalized[name] = value.item() if hasattr(value, "item") else value
        return normalized

    return dict(record)


def _utc_iso(timestamp: int | float | None) -> str | None:
    if timestamp in (None, 0):
        return None
    return datetime.fromtimestamp(timestamp, tz=UTC).isoformat().replace("+00:00", "Z")


def map_trade_mode(account_or_symbol: dict) -> str:
    trade_mode_value = account_or_symbol.get("trade_mode")
    if mt5 is not None:
        if trade_mode_value == getattr(mt5, "ACCOUNT_TRADE_MODE_DEMO", object()):
            return "demo"
        if trade_mode_value == getattr(mt5, "ACCOUNT_TRADE_MODE_REAL", object()):
            return "real"
        if trade_mode_value == getattr(mt5, "ACCOUNT_TRADE_MODE_CONTEST", object()):
            return "contest"
    server = str(account_or_symbol.get("server", "")).lower()
    if "demo" in server:
        return "demo"
    if "contest" in server:
        return "contest"
    return "real" if server else "unknown"


def map_account(account) -> dict:
    raw = _record_to_dict(account)
    return {
        "login": raw.get("login"),
        "server": raw.get("server"),
        "trade_mode": map_trade_mode(raw),
        "balance": float(raw.get("balance", 0)),
        "equity": float(raw.get("equity", 0)),
        "margin": float(raw.get("margin", 0)),
        "free_margin": float(raw.get("margin_free", raw.get("free_margin", 0))),
        "profit": float(raw.get("profit", 0)),
        "currency": raw.get("currency"),
    }


def map_symbol(info) -> dict:
    raw = _record_to_dict(info)
    digits = raw.get("digits")
    return {
        "symbol": raw.get("name") or raw.get("symbol"),
        "digits": digits,
        "point": float(raw.get("point", 0)),
        "trade_mode": raw.get("trade_mode"),
        "volume_min": float(raw.get("volume_min", 0)),
        "volume_max": float(raw.get("volume_max", 0)),
        "volume_step": float(raw.get("volume_step", 0)),
        "trade_stops_level": int(raw.get("trade_stops_level", 0)),
        "spread": int(raw.get("spread", 0)),
        "tick_value": float(raw.get("trade_tick_value", raw.get("tick_value", 0))),
        "tick_size": float(raw.get("trade_tick_size", raw.get("tick_size", 0))),
        "contract_size": float(raw.get("trade_contract_size", raw.get("contract_size", 0))),
        "margin_initial": float(raw.get("margin_initial", 0)),
        "margin_maintenance": float(raw.get("margin_maintenance", 0)),
        "bid": normalize_price(raw.get("bid"), digits),
        "ask": normalize_price(raw.get("ask"), digits),
        "visible": bool(raw.get("visible", True)),
        "select": bool(raw.get("select", True)),
    }


def map_candle(rate, digits: int | None = None) -> dict:
    raw = _record_to_dict(rate)
    return {
        "time": _utc_iso(raw.get("time")),
        "open": normalize_price(raw.get("open"), digits),
        "high": normalize_price(raw.get("high"), digits),
        "low": normalize_price(raw.get("low"), digits),
        "close": normalize_price(raw.get("close"), digits),
        "tick_volume": int(raw.get("tick_volume", 0)),
    }


def map_position(position, digits: int | None = None) -> dict:
    raw = _record_to_dict(position)
    side = "buy" if raw.get("type") == 0 else "sell"
    return {
        "ticket": raw.get("ticket"),
        "symbol": raw.get("symbol"),
        "side": side,
        "volume": normalize_volume(raw.get("volume"), raw.get("volume_step")),
        "price_open": normalize_price(raw.get("price_open"), digits),
        "stop_loss": normalize_price(raw.get("sl"), digits),
        "take_profit": normalize_price(raw.get("tp"), digits),
        "profit": float(raw.get("profit", 0)),
        "time": _utc_iso(raw.get("time")),
        "raw": raw,
    }


def map_order(order, digits: int | None = None) -> dict:
    raw = _record_to_dict(order)
    return {
        "ticket": raw.get("ticket"),
        "position_id": raw.get("position_id"),
        "symbol": raw.get("symbol"),
        "type": raw.get("type"),
        "state": raw.get("state"),
        "volume_initial": float(raw.get("volume_initial", 0)),
        "volume_current": float(raw.get("volume_current", 0)),
        "price_open": normalize_price(raw.get("price_open"), digits),
        "stop_loss": normalize_price(raw.get("sl"), digits) or 0.0,
        "take_profit": normalize_price(raw.get("tp"), digits) or 0.0,
        "time_setup": _utc_iso(raw.get("time_setup")),
        "time_done": _utc_iso(raw.get("time_done")),
        "raw": raw,
    }


def map_deal(deal, digits: int | None = None) -> dict:
    raw = _record_to_dict(deal)
    return {
        "ticket": raw.get("ticket"),
        "order": raw.get("order"),
        "position_id": raw.get("position_id"),
        "symbol": raw.get("symbol"),
        "type": raw.get("type"),
        "entry": raw.get("entry"),
        "volume": float(raw.get("volume", 0)),
        "price": normalize_price(raw.get("price"), digits) or 0.0,
        "profit": float(raw.get("profit", 0)),
        "fee": float(raw.get("fee", 0)),
        "commission": float(raw.get("commission", 0)),
        "swap": float(raw.get("swap", 0)),
        "time": _utc_iso(raw.get("time")),
        "raw": raw,
    }


def map_order_result(result, position_ticket: int | None = None) -> dict:
    raw = _record_to_dict(result)
    return {
        "success": raw.get("retcode") in {10008, 10009, 10010},
        "mt5_order_ticket": raw.get("order"),
        "mt5_position_ticket": position_ticket,
        "retcode": raw.get("retcode"),
        "message": raw.get("comment") or "Request processed",
        "raw": raw,
    }



