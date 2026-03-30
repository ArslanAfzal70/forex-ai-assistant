from app.mt5_client import MT5Client
from app.utils.mapper import map_deal, map_order


def get_order_history(client: MT5Client, date_from, date_to) -> list[dict]:
    digits_by_symbol: dict[str, int | None] = {}
    orders = []
    for order in client.get_history_orders(date_from, date_to):
        symbol = getattr(order, 'symbol', None)
        if symbol and symbol not in digits_by_symbol:
            digits_by_symbol[symbol] = client.get_symbol_info(symbol).digits
        orders.append(map_order(order, digits_by_symbol.get(symbol)))
    return orders


def get_deal_history(client: MT5Client, date_from, date_to) -> list[dict]:
    digits_by_symbol: dict[str, int | None] = {}
    deals = []
    for deal in client.get_history_deals(date_from, date_to):
        symbol = getattr(deal, 'symbol', None)
        if symbol and symbol not in digits_by_symbol:
            digits_by_symbol[symbol] = client.get_symbol_info(symbol).digits
        deals.append(map_deal(deal, digits_by_symbol.get(symbol)))
    return deals
