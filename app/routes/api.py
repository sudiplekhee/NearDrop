from datetime import datetime, timezone
import base64
import hashlib
import hmac
import time

from fastapi import APIRouter
from fastapi import Response

from app.config import settings


router = APIRouter(prefix="/api", tags=["status"])


@router.get("/health")
async def health():
    return {
        "status": "ok",
        "service": settings.app_name,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/status")
async def status():
    return {
        "app": settings.app_name,
        "environment": settings.environment,
        "phase": 1,
    }


@router.get("/webrtc-config")
async def webrtc_config():
    ice_servers = [{"urls": [url.strip() for url in settings.stun_urls.split(",") if url.strip()]}]
    turn_urls = [url.strip() for url in settings.turn_urls.split(",") if url.strip()]

    if turn_urls and settings.turn_rest_secret:
        expires = int(time.time()) + 3600
        username = f"{expires}:{settings.turn_username_prefix}"
        credential = base64.b64encode(
            hmac.new(settings.turn_rest_secret.encode("utf-8"), username.encode("utf-8"), hashlib.sha1).digest()
        ).decode("ascii")
        ice_servers.append({
            "urls": turn_urls,
            "username": username,
            "credential": credential,
        })

    return {
        "iceServers": ice_servers,
        "turnConfigured": bool(turn_urls and settings.turn_rest_secret),
    }
