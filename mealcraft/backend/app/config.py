from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    openrouter_api_key: str = ""
    openrouter_model: str = "anthropic/claude-sonnet-5.6"
    openrouter_image_model: str = "openai/gpt-image-2.5-sunburst"
    art_dir: str = "./data/art"
    database_url: str = "sqlite+aiosqlite:///./data/mealcraft.db"
    calorie_target: int = Field(default=2500, ge=800, le=6000)
    max_difficulty: Literal["easy", "medium", "hard"] = "medium"
    log_level: str = "INFO"
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:3080,http://127.0.0.1:3080"
    )

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("max_difficulty", mode="before")
    @classmethod
    def normalize_difficulty(cls, value):
        return value.strip().lower() if isinstance(value, str) else value

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
