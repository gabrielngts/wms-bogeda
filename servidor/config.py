"""Ajustes do servidor. Tudo que é segredo vem do ambiente ou do arquivo .env."""
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from django.core.exceptions import ImproperlyConfigured

RAIZ = Path(__file__).resolve().parent.parent
WEB = RAIZ / "web"

_env = RAIZ / ".env"
if _env.exists():
    for _linha in _env.read_text(encoding="utf-8").splitlines():
        if "=" in _linha and not _linha.lstrip().startswith("#"):
            _chave, _valor = _linha.split("=", 1)
            os.environ.setdefault(_chave.strip(), _valor.strip())

DEBUG = os.environ.get("DESARROLLO") == "1"

SECRET_KEY = os.environ.get("CLAVE_SECRETA", "")
if not SECRET_KEY:
    raise ImproperlyConfigured("Falta CLAVE_SECRETA no arquivo .env (veja o README).")

_banco = urlparse(os.environ.get("DATABASE_URL", ""))
if _banco.scheme not in ("postgres", "postgresql"):
    raise ImproperlyConfigured("Falta DATABASE_URL no .env. O app usa somente PostgreSQL.")
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": _banco.path.lstrip("/"),
        "USER": unquote(_banco.username or ""),
        "PASSWORD": unquote(_banco.password or ""),
        "HOST": unquote(_banco.hostname or ""),
        "PORT": _banco.port or "",
        "CONN_MAX_AGE": 60,
        "CONN_HEALTH_CHECKS": True,
        # «hoy» no SQL é o dia de Santiago, não o de Londres.
        "TIME_ZONE": "America/Santiago",
    }
}

# Quem pode criar conta: «abierta» é qualquer um; vazio é ninguém; outro texto é o código de convite.
ALTA = os.environ.get("CODIGO_ALTA") or ("abierta" if DEBUG else "")

# Como falar com quem vende: um telefone, um correio ou um endereço. Aparece na porta e em Más.
SOPORTE = os.environ.get("SOPORTE", "").strip()

_dominio = os.environ.get("DOMINIO", "")
ALLOWED_HOSTS = ["*"] if DEBUG else [_dominio]
CSRF_TRUSTED_ORIGINS = [f"https://{_dominio}"] if _dominio else []

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.sessions",
    "servidor",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "django.middleware.http.ConditionalGetMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "servidor.rutas"
WSGI_APPLICATION = "servidor.wsgi.application"
APPEND_SLASH = False

AUTH_USER_MODEL = "servidor.Usuario"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]
CSRF_FAILURE_VIEW = "servidor.nucleo.http.sin_csrf"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
LANGUAGE_CODE = "es"
TIME_ZONE = "America/Santiago"
USE_TZ = True

SESSION_COOKIE_AGE = 60 * 60 * 24 * 60
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEBUG
SECURE_SSL_REDIRECT = not DEBUG
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_HSTS_SECONDS = 0 if DEBUG else 60 * 60 * 24 * 30
X_FRAME_OPTIONS = "DENY"

# Em produção o Django só manda os erros por e-mail, e aqui não há e-mail: sem isto eles somem.
# Só ERROR: um pedido recusado é normal e encheria o registro.
if not DEBUG:
    LOGGING = {
        "version": 1,
        "disable_existing_loggers": False,
        "formatters": {"falla": {"()": "servidor.nucleo.fallas.Formato", "format": "{asctime} {levelname} {message}", "style": "{"}},
        "handlers": {"salida": {"class": "logging.StreamHandler", "formatter": "falla"}},
        "loggers": {"django": {"handlers": ["salida"], "level": "ERROR", "propagate": False}},
        "root": {"handlers": ["salida"], "level": "WARNING"},
    }
