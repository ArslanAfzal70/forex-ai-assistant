from fastapi import APIRouter, Depends

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.common import HealthResponse

router = APIRouter(prefix="/health", tags=["health"])


@router.get("", response_model=HealthResponse)
def health(client: MT5Client = Depends(get_mt5_client)) -> dict:
    return {
        "status": "ok",
        "mt5_initialized": client.is_initialized(),
    }
