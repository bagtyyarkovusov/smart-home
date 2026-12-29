"""One local household, with expiring, revocable in-memory sessions."""

import hashlib
import os
import secrets
import sqlite3
from collections import deque
from contextlib import closing
from pathlib import Path
from time import monotonic

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, SecretStr
from starlette.requests import HTTPConnection

from app.activity import actor

ORIGIN = "http://127.0.0.1:3160"
LIFETIME = 8 * 3600


class Login(BaseModel):
    username: str = Field(default="admin", max_length=31)
    password: SecretStr = Field(max_length=256)


class Resident(BaseModel):
    username: str = Field(pattern=r"^[a-z][a-z0-9_-]{1,30}$")
    password: SecretStr = Field(min_length=8, max_length=128)


class Update(BaseModel):
    password: SecretStr | None = Field(default=None, min_length=8, max_length=128)
    enabled: bool | None = None


def digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1)


def install_sessions(app: FastAPI, path: Path):
    password = os.getenv("SMART_HOME_PASSWORD")
    tokens: dict[str, tuple[str, float]] = {}
    failures: deque[float] = deque()
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS residents(
            name TEXT PRIMARY KEY, salt BLOB, verifier BLOB,
            enabled INTEGER DEFAULT 1)""")

    def residents():
        with closing(sqlite3.connect(path)) as db:
            rows = db.execute("SELECT name, enabled FROM residents ORDER BY name")
            return [{"name": name, "enabled": bool(enabled)} for name, enabled in rows]

    @app.get("/api/residents")
    def list_residents():
        return residents()

    @app.post("/api/residents")
    def add(data: Resident):
        if data.username == "admin":
            raise HTTPException(409, "Account exists")
        salt = secrets.token_bytes(16)
        verifier = digest(data.password.get_secret_value(), salt)
        with closing(sqlite3.connect(path)) as db, db:
            result = db.execute(
                "INSERT OR IGNORE INTO residents(name,salt,verifier) VALUES(?,?,?)",
                (data.username, salt, verifier),
            )
            if not result.rowcount:
                raise HTTPException(409, "Account exists")
        return residents()

    @app.post("/api/residents/{name}")
    async def update(name: str, data: Update):
        if name == "admin" or (data.enabled is None and data.password is None):
            raise HTTPException(422, "Invalid update")
        salt = secrets.token_bytes(16)
        verifier = (
            digest(data.password.get_secret_value(), salt) if data.password else None
        )
        with closing(sqlite3.connect(path)) as db, db:
            result = db.execute(
                """UPDATE residents SET enabled=coalesce(?,enabled),
                salt=coalesce(?,salt), verifier=coalesce(?,verifier) WHERE name=?""",
                (data.enabled, salt if verifier else None, verifier, name),
            )
            if not result.rowcount:
                raise HTTPException(404, "Unknown account")
        for token, (owner, _) in list(tokens.items()):
            if owner == name:
                tokens.pop(token, None)
        return residents()

    def valid(client: HTTPConnection):
        if not password:
            return "admin"
        name, expiry = tokens.get(client.cookies.get("haven", ""), ("", 0))
        return name if expiry > monotonic() else None

    def profile(name):
        return {
            "authenticated": bool(name),
            "required": bool(password),
            "username": name,
            "role": "admin" if name == "admin" else "user",
        }

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/session")
    async def session(request: Request):
        return profile(valid(request))

    @app.post("/api/session")
    async def login(body: Login, response: Response):
        now = monotonic()
        while failures and failures[0] < now - 60:
            failures.popleft()
        if len(failures) >= 10:
            raise HTTPException(429, "Try again in one minute.")
        name = body.username
        value = body.password.get_secret_value()
        if name == "admin":
            accepted = not password or secrets.compare_digest(
                value.encode(), password.encode()
            )
        else:
            with closing(sqlite3.connect(path)) as db:
                row = db.execute(
                    "SELECT salt, verifier FROM residents WHERE name=? AND enabled=1",
                    (name,),
                ).fetchone()
            accepted = (
                password
                and row
                and secrets.compare_digest(digest(value, row[0]), row[1])
            )
        if not accepted:
            failures.append(now)
            raise HTTPException(401, "Incorrect password.")
        for key, (_, expiry) in list(tokens.items()):
            if expiry <= now:
                del tokens[key]
        token = secrets.token_urlsafe(32)
        tokens[token] = (name, now + LIFETIME)
        response.set_cookie(
            "haven",
            token,
            max_age=LIFETIME,
            httponly=True,
            samesite="strict",
            path="/api",
        )
        return profile(name)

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
        if request.method == "OPTIONS" or request.url.path in (
            "/health",
            "/api/session",
        ):
            return await call_next(request)
        name = valid(request)
        if not name:
            return JSONResponse({"detail": "Sign in required"}, 401)
        if request.url.path.startswith("/api/residents") and not password:
            return JSONResponse({"detail": "Set SMART_HOME_PASSWORD first"}, 403)
        if name != "admin" and (
            request.url.path.startswith(("/api/residents", "/api/ai/"))
            or (
                request.method == "PUT" and request.url.path.startswith("/api/layouts/")
            )
        ):
            return JSONResponse({"detail": "Administrator required"}, 403)
        request.state.username = name
        token = actor.set(name)
        try:
            return await call_next(request)
        finally:
            actor.reset(token)

    return valid
