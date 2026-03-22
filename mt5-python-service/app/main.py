from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.mt5_client import MT5Client
from app.routes import account, health, history, market, orders, positions, symbols
from app.utils.errors import MT5ServiceError, build_error_payload
from app.utils.logger import setup_logging

settings = get_settings()
logger = setup_logging(settings.python_log_level)


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = MT5Client(settings)
    app.state.mt5_client = client
    try:
        client.initialize()
        logger.info("MT5 client initialized on startup")
    except MT5ServiceError as exc:
        logger.warning("MT5 initialization deferred: %s", exc.message)
    try:
        yield
    finally:
        if settings.mt5_shutdown_on_exit:
            client.shutdown()
            logger.info("MT5 client shutdown complete")


app = FastAPI(title="MT5 Python Service", version="1.0.0", lifespan=lifespan)

app.include_router(health.router)
app.include_router(account.router)
app.include_router(market.router)
app.include_router(positions.router)
app.include_router(history.router)
app.include_router(orders.router)
app.include_router(symbols.router)


@app.exception_handler(MT5ServiceError)
async def mt5_error_handler(_: Request, exc: MT5ServiceError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content=build_error_payload(exc.error_code, exc.message),
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(
        status_code=500,
        content=build_error_payload("INTERNAL_SERVER_ERROR", "Unexpected internal error"),
    )
