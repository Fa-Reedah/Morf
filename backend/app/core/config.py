from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', env_file_encoding='utf-8', extra='ignore')

    APP_NAME: str = 'Morf API'
    DATABASE_URL: str = 'postgresql+psycopg://postgres:postgres@localhost:5432/morf'
    JWT_SECRET: str = 'dev-only-secret-change-in-production'
    JWT_ALGORITHM: str = 'HS256'
    JWT_EXPIRE_MINUTES: int = 1440
    ENCRYPTION_KEY: str = ''
    GEMINI_API_KEY: str = ''
    GEMINI_MODEL: str = 'gemini-3.5-flash-lite'
    GEMINI_FALLBACK_MODELS: str = ''
    WORKSPACES_DIR: str = './workspaces'
    CORS_ORIGINS: str = 'http://localhost:5173,http://127.0.0.1:5173'

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(',') if origin.strip()]


settings = Settings()
