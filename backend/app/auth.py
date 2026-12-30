"""Single-household sessions. Only the explicit demo profile has public logins."""

import hashlib
import os
import secrets
import sqlite3
from collections import deque
from contextlib import closing
from time import monotonic

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, SecretStr
from starlette.requests import HTTPConnection

from app.activity import actor
from app.guests import GUEST_PREFIX, GuestBook

ORIGIN = os.getenv("SMART_HOME_ORIGIN", "http://127.0.0.1:3160")
COOKIE = os.getenv("SMART_HOME_COOKIE", "haven")
LIFETIME = 8 * 3600
DEMO = {"admin": "HavenAdmin@26", "resident": "HavenHome@26"}


class Login(BaseModel):
    username: str = Field("admin", max_length=32)
    password: SecretStr = Field(max_length=256)


class NewResident(BaseModel):
    username: str = Field(pattern=r"^[a-z][a-z0-9_-]{2,31}$")
    password: SecretStr = Field(min_length=10, max_length=256)


class EditResident(BaseModel):
    enabled: bool | None = Field(None, strict=True)
    password: SecretStr | None = Field(None, min_length=10, max_length=256)


def account(request: Request):
    return request.state.account


def digest(password, salt):
    return hashlib.scrypt(
        password.encode(), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024**2
    )


def membership_revision(store, username):
    demo = os.getenv("SMART_HOME_DEMO") == "1"
    if username == "admin" or (demo and username in DEMO):
        return "built-in"
    with closing(sqlite3.connect(store.database_path)) as db:
        row = db.execute(
            """SELECT coalesce(resident_memberships.revision, 'initial')
               FROM residents LEFT JOIN resident_memberships USING (demo, username)
               WHERE residents.demo=? AND residents.username=?
                 AND residents.enabled=1""",
            (demo, username),
        ).fetchone()
    return row[0] if row else None


def account_enabled(store, username):
    return membership_revision(store, username) is not None


def install_sessions(app: FastAPI, store, *, fixture=False):
    demo = os.getenv("SMART_HOME_DEMO") == "1"
    password = os.getenv("SMART_HOME_PASSWORD")
    if password and demo:
        raise ValueError("Choose household or demo mode.")
    anonymous = fixture and not (password or demo)
    defaults = DEMO if demo else {"admin": password} if password else {}
    seeds = {}
    for name, value in defaults.items():
        salt = secrets.token_bytes(16)
        seeds[name] = (salt, digest(value, salt))
    tokens = {}
    failures = deque()
    guests = GuestBook(app, store, demo=demo, enabled=bool(seeds))

    def connect():
        return sqlite3.connect(store.database_path)

    with closing(connect()) as db:
        db.executescript("""
           CREATE TABLE IF NOT EXISTS residents(
               demo INTEGER, username TEXT, salt BLOB, verifier BLOB, enabled INTEGER,
               PRIMARY KEY(demo, username));
           CREATE TABLE IF NOT EXISTS resident_memberships(
               demo INTEGER NOT NULL, username TEXT NOT NULL, revision TEXT NOT NULL,
               PRIMARY KEY(demo, username));
        """)

    def principal(client: HTTPConnection):
        if anonymous:
            return {"username": "admin", "role": "admin"}
        token = client.cookies.get(COOKIE)
        entry = tokens.get(token)
        if entry and entry[1] > monotonic():
            grant = entry[0].get("grant")
            if grant is None or grant.valid:
                return entry[0]
        tokens.pop(token, None)
        return None

    def session_info(user):
        return {
            "authenticated": bool(user),
            "required": not anonymous,
            "demo": demo,
            **{key: value for key, value in (user or {}).items() if key != "grant"},
            **({"guest": user["grant"].view()} if user and "grant" in user else {}),
        }

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/session")
    async def session(request: Request):
        return session_info(principal(request))

    @app.post("/api/session")
    async def login(body: Login, request: Request, response: Response):
        now = monotonic()
        while failures and failures[0] < now - 60:
            failures.popleft()
        if len(failures) >= 10:
            raise HTTPException(429, "Try again in one minute.")
        name = body.username.strip().lower()
        secret = body.password.get_secret_value()
        grant = (
            guests.authenticate(name, secret) if name.startswith(GUEST_PREFIX) else None
        )
        record = seeds.get(name)
        if not record and seeds and not name.startswith(GUEST_PREFIX):
            with closing(connect()) as db:
                record = db.execute(
                    "SELECT salt, verifier FROM residents "
                    "WHERE demo=? AND username=? AND enabled=1",
                    (demo, name),
                ).fetchone()
        salt, expected = record or (bytes(16), bytes(64))
        valid = secrets.compare_digest(digest(secret, salt), expected)
        if not grant and (not record or not valid):
            failures.append(now)
            raise HTTPException(401, "Incorrect credentials.")
        for key, (_, expiry) in list(tokens.items()):
            if expiry <= now:
                del tokens[key]
        user = {"username": name, "role": "admin" if name == "admin" else "resident"}
        if grant:
            user = {"username": name, "role": "guest", "grant": grant}
        tokens.pop(request.cookies.get(COOKIE), None)
        token = secrets.token_urlsafe(32)
        tokens[token] = user, now + LIFETIME
        response.set_cookie(
            COOKIE,
            token,
            max_age=LIFETIME,
            httponly=True,
            samesite="strict",
            path="/api",
        )
        return session_info(user)

    @app.delete("/api/session")
    async def logout(request: Request, response: Response):
        tokens.pop(request.cookies.get(COOKIE), None)
        response.delete_cookie(COOKIE, path="/api")
        return session_info(None)

    @app.get("/api/users")
    async def users():
        result = [
            {
                "username": name,
                "role": "admin" if name == "admin" else "resident",
                "enabled": True,
                "builtIn": True,
            }
            for name in seeds
        ]
        with closing(connect()) as db:
            for name, enabled in db.execute(
                "SELECT username, enabled FROM residents "
                "WHERE demo=? ORDER BY username",
                (demo,),
            ):
                result.append(
                    {"username": name, "role": "resident", "enabled": bool(enabled)}
                )
        return result

    @app.post("/api/users", status_code=201)
    async def create_member(body: NewResident):
        if body.username in seeds or body.username == "admin":
            raise HTTPException(409, "Reserved account")
        salt = secrets.token_bytes(16)
        verifier = digest(body.password.get_secret_value(), salt)
        try:
            with closing(connect()) as db, db:
                db.execute(
                    "INSERT INTO residents VALUES (?,?,?,?,1)",
                    (demo, body.username, salt, verifier),
                )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Username in use") from None
        return {"username": body.username}

    @app.put("/api/users/{name}")
    async def edit_member(name: str, body: EditResident):
        if name in seeds or name == "admin":
            raise HTTPException(403, "Built-in account")
        salt = verifier = None
        if body.password:
            salt = secrets.token_bytes(16)
            verifier = digest(body.password.get_secret_value(), salt)
        elif body.enabled is None:
            raise HTTPException(422, "No changes")
        with closing(connect()) as db, db:
            if body.enabled is not None:
                db.execute(
                    """INSERT INTO resident_memberships
                       SELECT demo, username, ? FROM residents
                       WHERE demo=? AND username=? AND enabled IS NOT ?
                       ON CONFLICT(demo, username) DO UPDATE
                       SET revision=excluded.revision""",
                    (secrets.token_hex(16), demo, name, body.enabled),
                )
            changed = db.execute(
                """UPDATE residents SET enabled=COALESCE(?,enabled),
                salt=COALESCE(?,salt), verifier=COALESCE(?,verifier)
                WHERE demo=? AND username=?""",
                (body.enabled, salt, verifier, demo, name),
            )
            if not changed.rowcount:
                raise HTTPException(404, "Unknown resident")
        for key, (user, _) in list(tokens.items()):
            if user["username"] == name:
                del tokens[key]
        return {"username": name}

    @app.middleware("http")
    async def guard(request: Request, call_next):
        write = request.method not in ("GET", "HEAD", "OPTIONS")
        path = request.url.path
        if write and request.headers.get("origin", ORIGIN) != ORIGIN:
            return JSONResponse({"detail": "Unknown origin"}, 403)
        user = principal(request)
        if path not in ("/health", "/api/session"):
            if not user:
                return JSONResponse({"detail": "Sign in required"}, 401)
            restricted = (
                path.startswith(("/api/users", "/api/ai/", "/api/guests"))
                or (user["role"] != "guest" and path.rstrip("/").endswith("/history"))
                or (write and path.startswith("/api/layouts/"))
            )
            if user["role"] != "admin" and restricted:
                return JSONResponse({"detail": "Administrator required"}, 403)
        grant = user.get("grant") if user else None
        if grant and path != "/api/session" and not grant.allows(request.method, path):
            return JSONResponse({"detail": "Guest action outside granted access"}, 403)
        request.state.account = user
        # Asynchronous operations revalidate just before admitting device actions.
        request.state.session_active = lambda: principal(request) is not None
        actor_token = actor.set(user["username"]) if user else None
        try:
            response = await call_next(request)
        finally:
            if actor_token is not None:
                actor.reset(actor_token)
        if grant and path != "/api/session" and not principal(request):
            return JSONResponse({"detail": "Sign in required"}, 401)
        response.headers["Cache-Control"] = "no-store"
        return response

    return principal
