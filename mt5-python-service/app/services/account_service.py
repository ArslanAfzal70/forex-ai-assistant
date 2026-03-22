from app.mt5_client import MT5Client
from app.utils.mapper import map_account



def get_account(client: MT5Client) -> dict:
    return map_account(client.get_account_info())
