from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "postgresql+psycopg://querymind_reader:reader_password@localhost:5432/querymind_demo"
    admin_database_url: str = ""
    writer_database_url: str = ""
    ollama_host: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:7b"
    ollama_timeout_seconds: int = 180
    ollama_num_ctx: int = 8192
    query_timeout_seconds: int = 15
    max_rows: int = 1000
    app_db_path: str = "querymind_app.db"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    workspace_name: str = "MCA Mini Project"

    @property
    def app_db_file(self) -> Path:
        p = Path(self.app_db_path)
        return p if p.is_absolute() else BACKEND_DIR / p

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
