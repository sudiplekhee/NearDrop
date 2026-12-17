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
