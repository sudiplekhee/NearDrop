import time
from collections import defaultdict

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.services.sessions import sessions


router = APIRouter(prefix="/api/sessions", tags=["sessions"])
_code_attempts: dict[str, list[float]] = defaultdict(list)


def _check_code_attempt_limit(client_ip: str) -> None:
    now = time.monotonic()
    attempts = [attempt for attempt in _code_attempts[client_ip] if now - attempt < 60]
    if len(attempts) >= 10:
        raise HTTPException(status_code=429, detail="Too many connection-code attempts")
    attempts.append(now)
    _code_attempts[client_ip] = attempts


class CreateSessionRequest(BaseModel):
    sender_name: str = Field(default="Sender", min_length=1, max_length=40)
    ttl_seconds: int = Field(default=600, ge=60, le=3600)


class JoinSessionRequest(BaseModel):
    pairing_token: str = Field(min_length=32, max_length=128)
    receiver_name: str = Field(default="Receiver", min_length=1, max_length=40)


class JoinByCodeRequest(BaseModel):
    connection_code: str = Field(min_length=8, max_length=8)
    receiver_name: str = Field(default="Receiver", min_length=1, max_length=40)


@router.post("")
async def create_session(payload: CreateSessionRequest):
    session = sessions.create(payload.sender_name, payload.ttl_seconds)
    stored = sessions.get(session["id"])
    if not stored:
        raise HTTPException(status_code=500, detail="Session creation failed")
    return {
        "session": session,
        "pairing_token": stored["pairing_token"],
    }


@router.get("/{session_id}")
async def get_session(session_id: str):
    session = sessions.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found or expired")
    return sessions.public(session)


@router.post("/{session_id}/join")
async def join_session(session_id: str, payload: JoinSessionRequest):
    session = sessions.join(session_id, payload.pairing_token, payload.receiver_name)
    if not session:
        raise HTTPException(status_code=403, detail="Invalid pairing token or session")
    stored = sessions.get(session_id)
    return {**session, "receiver_token": stored["receiver_token"]}


@router.post("/join-by-code")
async def join_by_code(payload: JoinByCodeRequest, request: Request):
    client_ip = request.client.host if request.client else "unknown"
    _check_code_attempt_limit(client_ip)
    session = sessions.join_by_code(payload.connection_code, payload.receiver_name)
    if not session:
        raise HTTPException(status_code=403, detail="Invalid, expired, or already-used connection code")
    stored = sessions.get(session["id"])
    return {**session, "receiver_token": stored["receiver_token"]}


@router.post("/{session_id}/approve")
async def approve_session(session_id: str):
    session = sessions.approve(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found or expired")
    return session


@router.post("/{session_id}/reject")
async def reject_session(session_id: str):
    session = sessions.reject(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found or expired")
    return session


@router.delete("/{session_id}")
async def delete_session(session_id: str):
    sessions.delete(session_id)
    return {"deleted": True}


@router.get("/{session_id}/qr")
async def session_qr(
    session_id: str,
    base_url: str = Query(..., max_length=500),
    receiver_path: str = Query(default="/receive", max_length=100),
):
    session = sessions.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found or expired")

    try:
        import qrcode
        from qrcode.image.svg import SvgImage

        qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M)
        if not receiver_path.startswith("/"):
            receiver_path = f"/{receiver_path}"
        qr.add_data(
            f"{base_url.rstrip('/')}{receiver_path}"
            f"?session={session_id}&token={session['pairing_token']}"
        )
        qr.make(fit=True)
        image = qr.make_image(image_factory=SvgImage)
    except (ImportError, Exception) as exc:
        raise HTTPException(status_code=503, detail=f"QR generation unavailable: {exc}") from exc

    import io

    output = io.BytesIO()
    image.save(output)
    return Response(content=output.getvalue(), media_type="image/svg+xml")
