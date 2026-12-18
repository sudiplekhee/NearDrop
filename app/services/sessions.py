import secrets
import threading
from datetime import datetime, timedelta, timezone
from typing import Optional


class SessionStore:
    def __init__(self) -> None:
        self._sessions: dict[str, dict] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _connection_code() -> str:
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        return "".join(secrets.choice(alphabet) for _ in range(8))

    @staticmethod
    def _now() -> datetime:
        return datetime.now(timezone.utc)

    def create(self, sender_name: str, ttl_seconds: int = 600) -> dict:
        session_id = secrets.token_urlsafe(18)
        pairing_token = secrets.token_urlsafe(32)
        with self._lock:
            self._purge_expired()
            connection_code = self._connection_code()
            while any(session["connection_code"] == connection_code for session in self._sessions.values()):
                connection_code = self._connection_code()
            session = {
                "id": session_id,
                "pairing_token": pairing_token,
                "sender_token": pairing_token,
                "receiver_token": None,
                "connection_code": connection_code,
                "sender_name": sender_name.strip()[:40] or "Sender",
                "receiver_name": None,
                "status": "waiting",
                "created_at": self._now(),
                "expires_at": self._now() + timedelta(seconds=ttl_seconds),
            }
            self._sessions[session_id] = session
            return self.public(session)

    def get(self, session_id: str) -> Optional[dict]:
        with self._lock:
            self._purge_expired()
            session = self._sessions.get(session_id)
            return dict(session) if session else None

    def join(self, session_id: str, pairing_token: str, receiver_name: str) -> Optional[dict]:
        with self._lock:
            self._purge_expired()
            session = self._sessions.get(session_id)
            if (
                not session
                or session["receiver_token"] is not None
                or not secrets.compare_digest(session["pairing_token"], pairing_token)
            ):
                return None
            session["receiver_token"] = secrets.token_urlsafe(32)
            session["receiver_name"] = receiver_name.strip()[:40] or "Receiver"
            session["status"] = "approval_required"
            return self.public(session)

    def find_by_code(self, connection_code: str) -> Optional[dict]:
        connection_code = connection_code.strip().upper()
        with self._lock:
            self._purge_expired()
            for session in self._sessions.values():
                if secrets.compare_digest(session["connection_code"], connection_code):
                    return dict(session)
            return None

    def join_by_code(self, connection_code: str, receiver_name: str) -> Optional[dict]:
        with self._lock:
            self._purge_expired()
            session = next(
                (
                    item
                    for item in self._sessions.values()
                    if secrets.compare_digest(item["connection_code"], connection_code.strip().upper())
                ),
                None,
            )
            if not session or session["receiver_token"] is not None:
                return None
            session["receiver_token"] = secrets.token_urlsafe(32)
            session["receiver_name"] = receiver_name.strip()[:40] or "Receiver"
            session["status"] = "approval_required"
            return self.public(session)

    def approve(self, session_id: str) -> Optional[dict]:
        with self._lock:
            session = self._sessions.get(session_id)
            if not session:
                return None
            session["status"] = "approved"
            return self.public(session)

    def reject(self, session_id: str) -> Optional[dict]:
        with self._lock:
            session = self._sessions.get(session_id)
            if not session:
                return None
            session["status"] = "rejected"
            return self.public(session)

    def delete(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)

    def public(self, session: dict) -> dict:
        return {
            "id": session["id"],
            "connection_code": session["connection_code"],
            "sender_name": session["sender_name"],
            "receiver_name": session["receiver_name"],
            "status": session["status"],
            "created_at": session["created_at"].isoformat(),
            "expires_at": session["expires_at"].isoformat(),
        }

    def _purge_expired(self) -> None:
        now = self._now()
        expired = [key for key, value in self._sessions.items() if value["expires_at"] <= now]
        for key in expired:
            del self._sessions[key]


sessions = SessionStore()
