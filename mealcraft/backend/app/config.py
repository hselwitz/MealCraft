from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    openrouter_api_key: str = ""
    openrouter_model: str = "anthropic/claude-sonnet-4"
    openrouter_image_model: str = "google/gemini-2.5-flash-image"
    art_dir: str = "./data/art"
    database_url: str = "sqlite+aiosqlite:///./data/mealcraft.db"
    calorie_target: int = 2500
    max_difficulty: str = "medium"
    log_level: str = "INFO"
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:3080,http://127.0.0.1:3080"
    )

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
