import json
from collections import defaultdict

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.sessions import sessions


router = APIRouter()
connections: dict[str, dict[str, WebSocket]] = defaultdict(dict)


@router.websocket("/ws/signaling/{session_id}")
async def signaling(websocket: WebSocket, session_id: str, role: str, token: str):
    await websocket.accept()

    session = sessions.get(session_id)
    if not session:
        await websocket.close(code=4404, reason="Session not found")
        return
    if role not in {"sender", "receiver"}:
        await websocket.close(code=4403, reason="Invalid role")
        return

    expected = session["sender_token"] if role == "sender" else session["receiver_token"]
    if not expected or token != expected:
        await websocket.close(code=4403, reason="Unauthorized")
        return

    if role in connections[session_id]:
        await websocket.close(code=4409, reason="Role already connected")
        return

    connections[session_id][role] = websocket
    await websocket.send_json({"type": "peer-status", "role": role, "connected": True})

    peer_role = "receiver" if role == "sender" else "sender"
    peer = connections[session_id].get(peer_role)
    if peer:
        await peer.send_json({"type": "peer-status", "role": role, "connected": True})
        await websocket.send_json({"type": "peer-status", "role": peer_role, "connected": True})

    try:
        while True:
            message = await websocket.receive_text()
            try:
                payload = json.loads(message)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "message": "Invalid JSON"})
                continue

            if not isinstance(payload, dict) or not isinstance(payload.get("type"), str):
                await websocket.send_json({"type": "error", "message": "Invalid signaling message"})
                continue

            if payload["type"] not in {
                "offer",
                "answer",
                "ice-candidate",
                "transfer-request",
                "transfer-approved",
                "transfer-rejected",
                "file-manifest",
            }:
                await websocket.send_json({"type": "error", "message": "Unsupported signaling message"})
                continue

            peer = connections[session_id].get(peer_role)
            if peer:
                await peer.send_json({"type": payload["type"], "from": role, "payload": payload.get("payload")})
            else:
                await websocket.send_json({"type": "peer-status", "role": peer_role, "connected": False})
    except WebSocketDisconnect:
        pass
    finally:
        if connections[session_id].get(role) is websocket:
            del connections[session_id][role]
        peer = connections[session_id].get(peer_role)
        if peer:
            await peer.send_json({"type": "peer-status", "role": role, "connected": False})
        if not connections[session_id]:
            connections.pop(session_id, None)
