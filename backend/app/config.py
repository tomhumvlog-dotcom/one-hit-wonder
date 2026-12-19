from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "KMA Threads"
    api_prefix: str = "/api/v1"
    database_url: str = "postgresql+psycopg://threads:threads@localhost:5432/threads"
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    frontend_url: str = "http://localhost:5173"
    debug: bool = False
    upload_dir: str = "uploads"
    media_base_url: str = "http://localhost:8000/uploads"
    max_upload_mb: int = 25
    image_authenticity_model: str = "bendavidsteel/openfake-swinv2-base"
    image_authenticity_lora: str | None = "bendavidsteel/openfake-swinv2-base-textgraphics-lora"
    image_authenticity_temperature: float = Field(default=2.0, gt=0)
    ai_generated_threshold: float = Field(default=0.85, ge=0, le=1)
    image_model_device: str = "cpu"
    image_model_quantize: bool = True
    image_model_preload: bool = True
    image_authenticity_max_side: int = Field(default=512, ge=224, le=2048)
    image_ocr_max_side: int = Field(default=1024, ge=256, le=4096)
    image_inference_cache_size: int = Field(default=256, ge=0, le=2048)
    image_safety_model: str = "OwenElliott/image-safety-classifier-xs"
    image_safety_onnx_filename: str = "onnx/image-safety-classifier-xs.onnx"
    nsfw_threshold: float = Field(default=0.5, ge=0, le=1)
    nsfl_threshold: float = Field(default=0.5, ge=0, le=1)
    moderation_enabled: bool = True
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:3b"
    ollama_timeout_seconds: float = Field(default=30.0, gt=0)
    ollama_keep_alive: str = "30m"
    ollama_num_ctx: int = Field(default=2048, ge=512, le=32768)
    moderation_block_threshold: float = Field(default=0.85, ge=0, le=1)
    moderation_review_threshold: float = Field(default=0.45, ge=0, le=1)
    api_key_encryption_secret: SecretStr | None = None
    gemini_model: str = "gemini-2.5-flash"
    florence_model: str = "florence-community/Florence-2-large"
    ai_max_context_replies: int = Field(default=100, ge=1, le=500)
    ai_max_context_chars: int = Field(default=30000, ge=1000, le=100000)

    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"), env_prefix="THREADS_", extra="ignore"
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
