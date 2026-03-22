from app.mt5_client import MT5Client
from app.utils.mapper import map_deal, map_order



def get_order_history(client: MT5Client, date_from, date_to) -> list[dict]:
    return [map_order(order) for order in client.get_history_orders(date_from, date_to)]



def get_deal_history(client: MT5Client, date_from, date_to) -> list[dict]:
    return [map_deal(deal) for deal in client.get_history_deals(date_from, date_to)]
