from __future__ import annotations

from datetime import datetime
from threading import RLock

from app.config import Settings
from app.utils.errors import MT5ServiceError
from app.utils.numbers import normalize_price
from app.utils.timeframe import timeframe_to_mt5

try:
    import MetaTrader5 as mt5
except ImportError:  # pragma: no cover
    mt5 = None


class MT5Client:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._initialized = False
        self._lock = RLock()

    def initialize(self) -> bool:
        if mt5 is None:
            raise MT5ServiceError("MT5_IMPORT_ERROR", "MetaTrader5 package is not available in this environment", 503)
        with self._lock:
            if self._initialized:
                return True
            kwargs = {"path": self.settings.mt5_path, "timeout": self.settings.mt5_timeout_ms}
            if self.settings.mt5_login is not None:
                kwargs["login"] = self.settings.mt5_login
            if self.settings.mt5_password:
                kwargs["password"] = self.settings.mt5_password
            if self.settings.mt5_server:
                kwargs["server"] = self.settings.mt5_server
            success = mt5.initialize(**kwargs)
            if not success:
                raise MT5ServiceError("MT5_INIT_FAILED", f"Unable to initialize MT5 terminal: {mt5.last_error()}", 503)
            self._initialized = True
            return True

    def shutdown(self) -> None:
        if mt5 is None:
            return
        with self._lock:
            if self._initialized:
                mt5.shutdown()
            self._initialized = False

    def is_initialized(self) -> bool:
        if mt5 is None or not self._initialized:
            return False
        return mt5.terminal_info() is not None

    def ensure_initialized(self) -> None:
        if self.is_initialized():
            return
        if not self.settings.mt5_enable_auto_reconnect and self._initialized:
            raise MT5ServiceError("MT5_NOT_INITIALIZED", "MT5 terminal not initialized", 503)
        self.initialize()

    def _ensure_allowed_symbol(self, symbol: str) -> str:
        normalized = symbol.upper()
        if normalized not in self.settings.allowed_symbols:
            raise MT5ServiceError("SYMBOL_NOT_ALLOWED", f"Symbol not allowed: {normalized}", 422)
        return normalized

    def _select_symbol(self, symbol: str) -> None:
        normalized = self._ensure_allowed_symbol(symbol)
        if not mt5.symbol_select(normalized, True):
            raise MT5ServiceError("SYMBOL_SELECT_FAILED", f"Unable to select symbol: {normalized}", 503)

    def get_account_info(self):
        self.ensure_initialized()
        account = mt5.account_info()
        if account is None:
            raise MT5ServiceError("ACCOUNT_INFO_UNAVAILABLE", "Account info unavailable", 503)
        return account

    def get_symbol_info(self, symbol: str):
        self.ensure_initialized()
        self._select_symbol(symbol)
        info = mt5.symbol_info(symbol.upper())
        if info is None:
            raise MT5ServiceError("SYMBOL_INFO_UNAVAILABLE", f"Symbol info unavailable: {symbol}", 404)
        return info

    def get_tick(self, symbol: str):
        self.ensure_initialized()
        self._select_symbol(symbol)
        tick = mt5.symbol_info_tick(symbol.upper())
        if tick is None:
            raise MT5ServiceError("TICK_UNAVAILABLE", f"Tick data unavailable: {symbol}", 503)
        return tick

    def get_candles(self, symbol: str, timeframe: str, count: int) -> list[dict]:
        self.ensure_initialized()
        normalized_symbol = self._ensure_allowed_symbol(symbol)
        normalized_timeframe = timeframe.upper()
        if normalized_timeframe not in self.settings.allowed_timeframes:
            raise MT5ServiceError("TIMEFRAME_NOT_ALLOWED", f"Timeframe not allowed: {normalized_timeframe}", 422)
        self._select_symbol(normalized_symbol)
        rates = mt5.copy_rates_from_pos(normalized_symbol, timeframe_to_mt5(normalized_timeframe), 0, count)
        if rates is None:
            raise MT5ServiceError("CANDLES_FETCH_FAILED", f"Unable to fetch candles: {mt5.last_error()}", 503)
        return [dict(item) for item in rates]

    def get_candles_range(self, symbol: str, timeframe: str, date_from: datetime, date_to: datetime) -> list[dict]:
        self.ensure_initialized()
        normalized_symbol = self._ensure_allowed_symbol(symbol)
        normalized_timeframe = timeframe.upper()
        if normalized_timeframe not in self.settings.allowed_timeframes:
            raise MT5ServiceError("TIMEFRAME_NOT_ALLOWED", f"Timeframe not allowed: {normalized_timeframe}", 422)
        self._select_symbol(normalized_symbol)
        rates = mt5.copy_rates_range(normalized_symbol, timeframe_to_mt5(normalized_timeframe), date_from, date_to)
        if rates is None:
            raise MT5ServiceError("CANDLES_RANGE_FETCH_FAILED", f"Unable to fetch candle range: {mt5.last_error()}", 503)
        return [dict(item) for item in rates]

    def get_positions(self, symbol: str | None = None) -> list:
        self.ensure_initialized()
        positions = mt5.positions_get(symbol=symbol.upper()) if symbol else mt5.positions_get()
        if positions is None:
            raise MT5ServiceError("POSITIONS_FETCH_FAILED", f"Unable to fetch positions: {mt5.last_error()}", 503)
        return list(positions)

    def get_history_orders(self, date_from, date_to) -> list:
        self.ensure_initialized()
        orders = mt5.history_orders_get(date_from, date_to)
        if orders is None:
            raise MT5ServiceError("ORDER_HISTORY_FETCH_FAILED", f"Unable to fetch orders: {mt5.last_error()}", 503)
        return list(orders)

    def get_history_deals(self, date_from, date_to) -> list:
        self.ensure_initialized()
        deals = mt5.history_deals_get(date_from, date_to)
        if deals is None:
            raise MT5ServiceError("DEAL_HISTORY_FETCH_FAILED", f"Unable to fetch deals: {mt5.last_error()}", 503)
        return list(deals)

    def _filling_mode(self, symbol_info) -> int:
        if hasattr(symbol_info, "filling_mode") and symbol_info.filling_mode is not None:
            return symbol_info.filling_mode
        return getattr(mt5, "ORDER_FILLING_RETURN", 2)

    def _find_position_ticket_after_order(self, symbol: str, side: str, volume: float) -> int | None:
        positions = self.get_positions(symbol)
        expected_type = 0 if side == "buy" else 1
        latest_match = None
        for position in positions:
            if position.type != expected_type:
                continue
            if abs(float(position.volume) - float(volume)) > 1e-9:
                continue
            if latest_match is None or position.time > latest_match.time:
                latest_match = position
        return latest_match.ticket if latest_match else None

    def place_market_order(self, payload: dict) -> dict:
        self.ensure_initialized()
        symbol = payload["symbol"].upper()
        side = payload["side"].lower()
        if side not in {"buy", "sell"}:
            raise MT5ServiceError("INVALID_ORDER_SIDE", f"Unsupported order side: {side}", 422)

        symbol_info = self.get_symbol_info(symbol)
        tick = self.get_tick(symbol)
        digits = symbol_info.digits
        order_type = mt5.ORDER_TYPE_BUY if side == "buy" else mt5.ORDER_TYPE_SELL
        price = tick.ask if side == "buy" else tick.bid
        request = {
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": symbol,
            "volume": payload["volume"],
            "type": order_type,
            "price": normalize_price(price, digits),
            "sl": normalize_price(payload.get("stop_loss"), digits),
            "tp": normalize_price(payload.get("take_profit"), digits),
            "deviation": int(payload.get("deviation_points", 20)),
            "magic": payload.get("magic_number") or 0,
            "comment": payload.get("comment") or "",
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": self._filling_mode(symbol_info),
        }
        result = mt5.order_send(request)
        if result is None:
            raise MT5ServiceError("ORDER_SEND_FAILED", f"MT5 order_send failed: {mt5.last_error()}", 503)

        position_ticket = None
        if getattr(result, "retcode", None) in {10008, 10009, 10010}:
            position_ticket = self._find_position_ticket_after_order(symbol, side, payload["volume"])

        from app.utils.mapper import map_order_result
        return map_order_result(result, position_ticket=position_ticket)

    def close_position(self, position_ticket: int, deviation_points: int) -> dict:
        self.ensure_initialized()
        positions = mt5.positions_get(ticket=position_ticket)
        if not positions:
            raise MT5ServiceError("POSITION_NOT_FOUND", f"Unable to locate open position ticket {position_ticket}", 404)

        position = positions[0]
        symbol_info = self.get_symbol_info(position.symbol)
        tick = self.get_tick(position.symbol)
        close_side = mt5.ORDER_TYPE_SELL if position.type == mt5.ORDER_TYPE_BUY else mt5.ORDER_TYPE_BUY
        close_price = tick.bid if close_side == mt5.ORDER_TYPE_SELL else tick.ask
        request = {
            "action": mt5.TRADE_ACTION_DEAL,
            "position": position_ticket,
            "symbol": position.symbol,
            "volume": position.volume,
            "type": close_side,
            "price": normalize_price(close_price, symbol_info.digits),
            "deviation": int(deviation_points),
            "magic": getattr(position, "magic", 0),
            "comment": f"close {position_ticket}",
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": self._filling_mode(symbol_info),
        }
        result = mt5.order_send(request)
        if result is None:
            raise MT5ServiceError("ORDER_CLOSE_FAILED", f"MT5 close failed: {mt5.last_error()}", 503)

        from app.utils.mapper import map_order_result
        return map_order_result(result, position_ticket=position_ticket)
