from app.mt5_client import MT5Client



def place_market_order(client: MT5Client, payload: dict) -> dict:
    return client.place_market_order(payload)



def close_position(client: MT5Client, payload: dict) -> dict:
    return client.close_position(payload["position_ticket"], payload["deviation_points"])
