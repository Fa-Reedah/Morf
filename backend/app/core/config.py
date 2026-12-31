from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', env_file_encoding='utf-8', extra='ignore')

    APP_NAME: str = 'Morf API'
    APP_ENV: str = 'development'  # set to 'production' on a real server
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

DEFAULT_JWT_SECRET = 'dev-only-secret-change-in-production'


def validate_production_settings(current: Settings = settings) -> None:
    """Refuse to start a production server with development secrets."""
    if current.APP_ENV.lower() != 'production':
        return
    problems = []
    if current.JWT_SECRET == DEFAULT_JWT_SECRET or len(current.JWT_SECRET) < 32:
        problems.append('JWT_SECRET must be a private random value of at least 32 characters')
    if not current.ENCRYPTION_KEY:
        problems.append('ENCRYPTION_KEY must be set (otherwise it is derived from JWT_SECRET, and changing JWT_SECRET would lock stored GitHub tokens)')
    if problems:
        raise RuntimeError('Unsafe production settings: ' + '; '.join(problems) + '.')
