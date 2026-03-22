from fastapi import Request

from app.config import Settings, get_settings
from app.mt5_client import MT5Client



def get_mt5_client(request: Request) -> MT5Client:
    return request.app.state.mt5_client



def get_app_settings() -> Settings:
    return get_settings()
