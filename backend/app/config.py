from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    app_name: str = "VaaniGuard Voice AI"
    groq_api_key: str = ""
    llm_model: str = "llama-3.3-70b-versatile"
    stt_model: str = "whisper-large-v3-turbo"
    tts_voice_en: str = "en-IN-NeerjaNeural"
    tts_voice_hi: str = "hi-IN-SwaraNeural"

    database_url: str = "sqlite+aiosqlite:///./vaani_calls.db"
    redis_url: str = ""
    session_ttl_seconds: int = 1800
    tts_cache_ttl_seconds: int = 300
    tts_cache_max_entries: int = 128

    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"

    cors_origins: str = "*"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
