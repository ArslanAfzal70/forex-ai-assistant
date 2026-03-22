from fastapi import APIRouter, Depends

from app.dependencies import get_mt5_client
from app.mt5_client import MT5Client
from app.schemas.account import AccountResponse
from app.services.account_service import get_account

router = APIRouter(prefix="/account", tags=["account"])


@router.get("", response_model=AccountResponse)
def account(client: MT5Client = Depends(get_mt5_client)) -> dict:
    return get_account(client)
