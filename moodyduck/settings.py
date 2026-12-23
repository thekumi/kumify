# You shouldn't have to change anything in here, ever.
# Use settings.ini in the project's root directory instead.

# If you make any changes in here, you may have trouble updating your MoodyDuck installation.

import os
from pathlib import Path

from autosecretkey import AutoSecretKey
from django.contrib.messages import constants as _msg

# Root of the moodyduck package directory.
BASE_DIR = Path(__file__).resolve().parent
CONFIG_FILE = AutoSecretKey(os.environ.get("MOODYDUCK_SETTINGS", "settings.ini"))

SECRET_KEY = CONFIG_FILE.secret_key
DEBUG = CONFIG_FILE.config.getboolean("MOODYDUCK", "Debug", fallback=False)
REGISTRATION_OPEN = CONFIG_FILE.config.getboolean(
    "MOODYDUCK", "AllowRegistration", fallback=False
)
REGISTRATION_REQUIRE_APPROVAL = CONFIG_FILE.config.getboolean(
    "MOODYDUCK", "RequireRegistrationApproval", fallback=False
)
REGISTRATION_REQUIRE_REASON = CONFIG_FILE.config.getboolean(
    "MOODYDUCK", "RequireRegistrationReason", fallback=False
)

ALLOWED_HOSTS = [CONFIG_FILE.config.get("MOODYDUCK", "Host")]
CSRF_TRUSTED_ORIGINS = [f"https://{ALLOWED_HOSTS[0]}"]

TIME_ZONE = CONFIG_FILE.config.get("MOODYDUCK", "TimeZone", fallback="UTC")

# Application definition

try:
    ENABLED_MODULES  # noqa: B018  # TODO: Move this to settings.ini
except NameError:
    ENABLED_MODULES = [
        "cbt",
        "mood",
        "dreams",
        "health",
        "friends",
        "habits",
        "gpslog",
        "environment",
        "planner",
    ]

CORE_MODULES = [
    "common",
    "frontend",
    "keystore",
    "profiles",
    "notifications",
    "modules",
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "colorfield",
    "multiselectfield",
    "mozilla_django_oidc",
    "crispy_forms",
    "crispy_bootstrap5",
    "rest_framework",
    "rest_framework.authtoken",
    "moodyduck.api",
] + [f"moodyduck.{module}" for module in CORE_MODULES + ENABLED_MODULES]

from importlib.metadata import entry_points as _entry_points

INSTALLED_APPS += [
    ep.value.replace(":", ".") for ep in _entry_points(group="moodyduck.plugins")
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "moodyduck.common.middleware.ErrorLoggingMiddleware",
]

ROOT_URLCONF = "moodyduck.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "moodyduck.wsgi.application"


# Database
# https://docs.djangoproject.com/en/4.0/ref/settings/#databases

if "MySQL" in CONFIG_FILE.config:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.mysql",
            "NAME": CONFIG_FILE.config.get("MySQL", "Database"),
            "USER": CONFIG_FILE.config.get("MySQL", "Username"),
            "PASSWORD": CONFIG_FILE.config.get("MySQL", "Password"),
            "HOST": CONFIG_FILE.config.get("MySQL", "Host", fallback="localhost"),
            "PORT": CONFIG_FILE.config.getint("MySQL", "Port", fallback=3306),
            "OPTIONS": {
                "charset": "utf8mb4",
                "sql_mode": "traditional",
            },
        }
    }

else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": Path.cwd() / "db.sqlite3",
        }
    }


# Password validation
# https://docs.djangoproject.com/en/3.1/ref/settings/#auth-password-validators

AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
]

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher",
    "django.contrib.auth.hashers.BCryptSHA256PasswordHasher",
]

# Internationalization
# https://docs.djangoproject.com/en/3.1/topics/i18n/

LANGUAGE_CODE = "en-us"

USE_I18N = True

USE_L10N = True

USE_TZ = True

LOCALE_PATHS = [BASE_DIR / "locale"]

LANGUAGES = [
    ("en", "English"),
    ("de", "German"),
]

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/4.0/howto/static-files/

STATIC_URL = "/static/"

STATIC_ROOT = CONFIG_FILE.config.get("MOODYDUCK", "StaticRoot", fallback="static")

MEDIA_URL = "/"
MEDIA_ROOT = CONFIG_FILE.config.get(
    "MOODYDUCK", "MediaRoot", fallback=str(BASE_DIR.parent)
)
# Uploads are served by an authenticated view. With this on, the view only
# checks access and lets the proxy send the file via X-Accel-Redirect.
# Optional street map for GPS tracks. Without a tile server the SPA draws the
# route alone, so viewing a track sends no location data anywhere.
GPS_TILE_URL = CONFIG_FILE.config.get("GPS", "TileURL", fallback="")
GPS_TILE_ATTRIBUTION = CONFIG_FILE.config.get("GPS", "TileAttribution", fallback="")
GPS_TILE_MAX_ZOOM = CONFIG_FILE.config.getint("GPS", "TileMaxZoom", fallback=19)

MEDIA_ACCEL_REDIRECT = CONFIG_FILE.config.getboolean(
    "MOODYDUCK", "MediaAccelRedirect", fallback=False
)

_SPA_DIST = BASE_DIR / "spa"
STATICFILES_DIRS = [("spa", _SPA_DIST)] if _SPA_DIST.exists() else []

LOGIN_REDIRECT_URL = "/"
LOGOUT_REDIRECT_URL = "/"

if "S3" in CONFIG_FILE.config:
    DEFAULT_FILE_STORAGE = "storages.backends.s3boto3.S3Boto3Storage"
    STATICFILES_STORAGE = "storages.backends.s3boto3.S3StaticStorage"
    AWS_ACCESS_KEY_ID = CONFIG_FILE.config.get("S3", "AccessKey")
    AWS_SECRET_ACCESS_KEY = CONFIG_FILE.config.get("S3", "SecretKey")
    AWS_STORAGE_BUCKET_NAME = CONFIG_FILE.config.get("S3", "Bucket")
    AWS_S3_ENDPOINT_URL = CONFIG_FILE.config.get("S3", "Endpoint")


# OpenID Connect
# https://mozilla-django-oidc.readthedocs.io/

USE_OIDC = False

if "OIDC" in CONFIG_FILE.config:
    USE_OIDC = True

    OIDC_PROVIDER_NAME = CONFIG_FILE.config.get(
        "OIDC", "ProviderName", fallback="OpenID Connect"
    )

    AUTHENTICATION_BACKENDS.append("mozilla_django_oidc.auth.OIDCAuthenticationBackend")

    OIDC_RP_CLIENT_ID = CONFIG_FILE.config.get("OIDC", "ClientID")
    OIDC_RP_CLIENT_SECRET = CONFIG_FILE.config.get("OIDC", "ClientSecret")

    if opsk := CONFIG_FILE.config.get("OIDC", "OPSignKey", fallback=""):
        OIDC_RP_SIGN_ALGO = "RS256"
        OIDC_RP_IDP_SIGN_KEY = opsk
    elif jwks := CONFIG_FILE.config.get("OIDC", "JWKSEndpoint", fallback=""):
        OIDC_RP_SIGN_ALGO = "RS256"
        OIDC_OP_JWKS_ENDPOINT = jwks

    OIDC_OP_AUTHORIZATION_ENDPOINT = CONFIG_FILE.config.get(
        "OIDC", "AuthorizationEndpoint"
    )
    OIDC_OP_TOKEN_ENDPOINT = CONFIG_FILE.config.get("OIDC", "TokenEndpoint")
    OIDC_OP_USER_ENDPOINT = CONFIG_FILE.config.get("OIDC", "UserInfoEndpoint")

    OIDC_CREATE_USER = CONFIG_FILE.config.getboolean(
        "OIDC", "CreateUsers", fallback=False
    )

# Crispy Forms

CRISPY_TEMPLATE_PACK = "bootstrap5"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 50,
}

# Map Django message level tags to Bootstrap alert classes
MESSAGE_TAGS = {
    _msg.DEBUG: "secondary",
    _msg.INFO: "info",
    _msg.SUCCESS: "success",
    _msg.WARNING: "warning",
    _msg.ERROR: "danger",
}

# Celery

CELERY_BROKER_URL = CONFIG_FILE.config.get(
    "Redis", "URL", fallback="redis://localhost:6379/0"
)
CELERY_RESULT_BACKEND = CELERY_BROKER_URL
CELERY_TIMEZONE = TIME_ZONE

from celery.schedules import crontab

CELERY_BEAT_SCHEDULE = {
    "send-push-notifications": {
        "task": "moodyduck.notifications.tasks.send_scheduled_notifications",
        "schedule": crontab(minute="*/15"),
    },
    "send-year-review-reminders": {
        "task": "moodyduck.notifications.tasks.send_year_review_reminders",
        "schedule": crontab(hour="10", minute="0"),
    },
    "prune-deletion-log": {
        "task": "moodyduck.common.tasks.prune_deletion_log",
        "schedule": crontab(hour="3", minute="0"),
    },
    "prune-idempotency-keys": {
        "task": "moodyduck.common.tasks.prune_idempotency_keys",
        "schedule": crontab(hour="3", minute="15"),
    },
}

# Web Push (VAPID)

VAPID_PUBLIC_KEY = CONFIG_FILE.config.get("Push", "PublicKey", fallback="")
VAPID_PRIVATE_KEY = CONFIG_FILE.config.get("Push", "PrivateKey", fallback="")
VAPID_CLAIMS_SUB = CONFIG_FILE.config.get(
    "Push", "Subject", fallback="mailto:admin@example.com"
)
