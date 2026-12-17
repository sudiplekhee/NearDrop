from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routes import api
from app.routes import sessions
from app.websocket.signaling import router as signaling_router


BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(
    title=settings.app_name,
    description="NearDrop browser-to-browser file sharing",
    version="0.1.0",
)

cors_origins = [
    origin.strip().rstrip("/")
    for origin in settings.cors_origins.split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")
templates = Jinja2Templates(directory=BASE_DIR / "templates")

app.include_router(api.router)
app.include_router(sessions.router)
app.include_router(signaling_router)


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
async def home(request: Request):
    return templates.TemplateResponse(
        request,
        "index.html",
        {
            "app_name": settings.app_name,
            "environment": settings.environment,
        },
    )


@app.get("/send", response_class=HTMLResponse, include_in_schema=False)
async def send_page(request: Request):
    return templates.TemplateResponse(
        request,
        "send.html",
        {"app_name": settings.app_name, "environment": settings.environment},
    )


@app.get("/receive", response_class=HTMLResponse, include_in_schema=False)
async def receive_page(request: Request):
    return templates.TemplateResponse(
        request,
        "receive.html",
        {"app_name": settings.app_name, "environment": settings.environment},
    )


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response
