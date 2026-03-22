from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    python_service_host: str = Field(default="127.0.0.1", alias="PYTHON_SERVICE_HOST")
    python_service_port: int = Field(default=8001, alias="PYTHON_SERVICE_PORT")
    python_log_level: str = Field(default="info", alias="PYTHON_LOG_LEVEL")

    mt5_login: int | None = Field(default=None, alias="MT5_LOGIN")
    mt5_password: str | None = Field(default=None, alias="MT5_PASSWORD")
    mt5_server: str | None = Field(default=None, alias="MT5_SERVER")
    mt5_path: str = Field(
        default=r"C:\Program Files\MetaTrader 5\terminal64.exe",
        alias="MT5_PATH",
    )
    mt5_timeout_ms: int = Field(default=60000, alias="MT5_TIMEOUT_MS")
    mt5_enable_auto_reconnect: bool = Field(default=True, alias="MT5_ENABLE_AUTO_RECONNECT")
    mt5_shutdown_on_exit: bool = Field(default=True, alias="MT5_SHUTDOWN_ON_EXIT")

    mt5_allowed_symbols: str = Field(
        default="EURUSD,GBPUSD,USDJPY,XAUUSD",
        alias="MT5_ALLOWED_SYMBOLS",
    )
    mt5_allowed_timeframes: str = Field(default="M5,M15,H1", alias="MT5_ALLOWED_TIMEFRAMES")

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    @property
    def allowed_symbols(self) -> set[str]:
        return {item.strip().upper() for item in self.mt5_allowed_symbols.split(",") if item.strip()}

    @property
    def allowed_timeframes(self) -> set[str]:
        return {
            item.strip().upper() for item in self.mt5_allowed_timeframes.split(",") if item.strip()
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
