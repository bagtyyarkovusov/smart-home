"""One local household, with expiring, revocable in-memory sessions."""

import os
import secrets
from collections import deque
from time import monotonic

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, SecretStr
from starlette.requests import HTTPConnection

ORIGIN = "http://127.0.0.1:3160"
LIFETIME = 8 * 3600


class Login(BaseModel):
    password: SecretStr = Field(max_length=256)


def install_sessions(app: FastAPI):
    password = os.getenv("SMART_HOME_PASSWORD")
    tokens: dict[str, float] = {}
    failures: deque[float] = deque()

    def valid(client: HTTPConnection):
        return (
            not password or tokens.get(client.cookies.get("haven", ""), 0) > monotonic()
        )

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/session")
    async def session(request: Request):
        return {"authenticated": valid(request), "required": bool(password)}

    @app.post("/api/session")
    async def login(body: Login, response: Response):
        now = monotonic()
        while failures and failures[0] < now - 60:
            failures.popleft()
        if len(failures) >= 10:
            raise HTTPException(429, "Try again in one minute.")
        if password and not secrets.compare_digest(
            body.password.get_secret_value().encode(), password.encode()
        ):
            failures.append(now)
            raise HTTPException(401, "Incorrect password.")
        for key, expiry in list(tokens.items()):
            if expiry <= now:
                del tokens[key]
        token = secrets.token_urlsafe(32)
        tokens[token] = now + LIFETIME
        response.set_cookie(
            "haven",
            token,
            max_age=LIFETIME,
            httponly=True,
            samesite="strict",
            path="/api",
        )
        return {"authenticated": True, "required": bool(password)}

    @app.delete("/api/session")
    async def logout(request: Request, response: Response):
        tokens.pop(request.cookies.get("haven", ""), None)
        response.delete_cookie("haven", path="/api")
        return {"authenticated": False}

    @app.middleware("http")
    async def guard(request: Request, call_next):
        if (
            request.method not in ("GET", "HEAD", "OPTIONS")
            and request.headers.get("origin", ORIGIN) != ORIGIN
        ):
            return JSONResponse({"detail": "Unknown origin"}, 403)
        if request.url.path not in ("/health", "/api/session") and not valid(request):
            return JSONResponse({"detail": "Sign in required"}, 401)
        return await call_next(request)

    return valid
