# NearDrop

NearDrop is a browser-based peer-to-peer file-sharing application under
development. Phase 1 provides the FastAPI foundation and responsive homepage.

## Windows 11 setup

1. Install Python 3.12, VS Code, and the Microsoft Python extension.
2. Open this project folder in VS Code.
3. Create a virtual environment:

   ```powershell
   py -3.12 -m venv .venv
   ```

4. Allow PowerShell scripts for this terminal, if required:

   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   ```

5. Activate it:

   ```powershell
   .\.venv\Scripts\Activate.ps1
   ```

6. Install dependencies:

   ```powershell
   python -m pip install --upgrade pip
   python -m pip install -r requirements.txt
   ```

7. Copy the environment example:

   ```powershell
   Copy-Item .env.example .env
   ```

8. Start the server:

   ```powershell
   python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

Open `http://127.0.0.1:8000/`.

## Tests

```powershell
python -m pytest -v
```

API endpoints:

- `GET /api/health`
- `GET /api/status`

## QR scanner testing

The Receive page includes an `html5-qrcode` camera scanner and a manual
pairing-link/session-ID fallback. Production and phone camera access require
HTTPS. Local desktop testing can use `localhost` or `127.0.0.1`.

Start the FastAPI backend and static frontend in separate terminals:

```powershell
Set-Location "C:\Users\SUDIP\OneDrive\Desktop\NearDrop"
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

```powershell
Set-Location "C:\Users\SUDIP\OneDrive\Desktop\NearDrop"
py -3.12 -m http.server 8080 --directory public
```

Two-device test:

1. Open the sender page on Windows and create a session.
2. Confirm the sender QR contains `session` and `token` parameters.
3. Open the Cloudflare/Pages receive URL or local receive page on the phone.
4. Click **Scan QR Code**, allow camera permission, choose a camera if needed,
   and start scanning.
5. Point the phone camera at the Windows QR. The camera should stop after one
   successful decode and the receiver should join the existing session.
6. Confirm sender/device information appears, then accept or reject.
7. If camera permission or hardware is unavailable, paste the full pairing
   link or enter `session-id token` (or `session-id|token`) manually.

The scanner is not a substitute for end-to-end verification. Real iPhone,
Android, webcam, network/TURN and WebRTC file-transfer tests are still required.

## Cloudflare Pages deployment

The FastAPI application remains under `app/` and must be hosted separately on
a WebSocket-capable Python host. Cloudflare Pages only hosts the static frontend
under `public/`; Pages does not run FastAPI or Python WebSockets.

### 1. Configure the backend

Add the Cloudflare Pages frontend origin to `CORS_ORIGINS`, for example:

```dotenv
CORS_ORIGINS=https://neardrop.pages.dev
```

Restart the FastAPI deployment after changing CORS settings. The backend must
be available over HTTPS and its WebSocket endpoint must be available over
WSS. Configure `TURN_URLS` and `TURN_REST_SECRET` only on the backend; never
put `TURN_REST_SECRET` in `public/` or in any frontend JavaScript.

### 2. Configure the Pages project

In Cloudflare Dashboard:

1. Open **Workers & Pages**, then create/select a Pages project.
2. Connect `sudiplekhee/NearDrop`.
3. Set the build command to empty/no build command.
4. Set the build output directory to `public`.
5. Deploy.

Pages does not require a Node.js build step for this static directory.

### 3. Configure the deployed frontend

Open the deployed site's `/settings.html`, enter the public HTTPS FastAPI
origin (for example `https://api.example.com`) and save it. The setting is
stored in browser local storage.

For a fixed deployment instead of local storage configuration, edit
`public/js/config.js` and set a deployment-specific `window.NEARDROP_API_BASE_URL`
before the configuration script executes, or change the deployed setting.
When both are present, browser local storage takes precedence.

The frontend converts the HTTP(S) backend base URL to WS(S) for signaling:

- `https://api.example.com` -> `wss://api.example.com`
- `http://localhost:8001` -> `ws://localhost:8001`

### 4. Test locally

Keep FastAPI running on port 8001:

```powershell
Set-Location "C:\Users\SUDIP\OneDrive\Desktop\NearDrop"
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Serve only the static Pages directory from another terminal:

```powershell
Set-Location "C:\Users\SUDIP\OneDrive\Desktop\NearDrop"
py -3.12 -m http.server 8080 --directory public
```

Open:

- `http://127.0.0.1:8080/`
- `http://127.0.0.1:8080/send.html`
- `http://127.0.0.1:8080/receive.html`
- `http://127.0.0.1:8080/settings.html`

The default static configuration in `public/js/config.js` uses
`http://127.0.0.1:8001` only for localhost Pages preview. Confirm
`CORS_ORIGINS=http://127.0.0.1:8080,http://localhost:8080` on the local backend
and test `GET /api/status`. HTTPS is required for production WebRTC and many
browser media/security APIs.

### Deployment boundary and limitations

The FastAPI host coordinates sessions/signaling and must not receive file
contents in direct-transfer mode. Cloudflare Pages is CDN/static hosting and
cannot replace the Python signaling/WebSocket backend. TURN fallback,
cross-device/5 GB behavior, iOS Safari background handling and downloads must
be tested with real browsers and devices; static preparation is not evidence
of an end-to-end transfer.
