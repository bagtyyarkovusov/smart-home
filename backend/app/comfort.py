"""Resident preferences and consent for shared indoor climate targets."""

import hashlib
import os
from copy import deepcopy
from statistics import median
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from pydantic import Field

from app.activity import event
from app.auth import account, account_enabled
from app.scenes import Policy


class Preference(Policy):
    temperature: int = Field(ge=18, le=28)
    humidity: int = Field(ge=40, le=65)


class Consent(Policy):
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    accept: bool


def values(preference):
    return {key: preference[key] for key in ("temperature", "humidity")}


class ComfortBook:
    def __init__(self, store, rooms):
        self.store = store
        self.rooms = rooms
        demo = os.getenv("SMART_HOME_DEMO") == "1"
        self.key = "comfort:demo" if demo else "comfort:household"
        self.data = store.policy(self.key, {})

    def _room(self, room):
        if room not in self.rooms:
            raise HTTPException(404, "Unknown comfort room")
        return self.data.get(room, {"preferences": {}, "consent": {}, "applied": None})

    def _proposal(self, state):
        eligible = {
            name: preference
            for name, preference in state["preferences"].items()
            if account_enabled(self.store, name)
        }
        if len(eligible) < 2:
            return None
        # A preference version changes on every meaningful edit. Filtering for
        # eligible voters also changes the revision as membership changes.
        revision = hashlib.sha256(
            ",".join(sorted(pref["version"] for pref in eligible.values())).encode()
        ).hexdigest()
        target = {
            key: int(median(pref[key] for pref in eligible.values()) + 0.5)
            for key in ("temperature", "humidity")
        }
        voters = set(state["consent"].get(revision, [])) & eligible.keys()
        return revision, target, eligible.keys(), voters

    def applied(self, room):
        agreement = self._room(room)["applied"]
        return agreement["target"] if agreement else None

    def view(self, room, owner):
        state = self._room(room)
        own = state["preferences"].get(owner)
        proposal = self._proposal(state)
        public = None
        if proposal:
            revision, target, eligible, voters = proposal
            public = {
                "revision": revision,
                "target": target,
                "participants": len(eligible),
                "accepted": len(voters),
                "mayConsent": owner in eligible,
                "acceptedByYou": owner in voters,
            }
        return {
            "preference": values(own) if own else None,
            "proposal": public,
            "applied": self.applied(room),
        }

    def _save(self, room, state, entry=None):
        updated = self.data | {room: state}
        self.store.persist(self.key, updated, entry)
        self.data = updated

    def prefer(self, room, owner, preference):
        state = deepcopy(self._room(room))
        old = state["preferences"].get(owner)
        if (old and values(old)) == preference:
            return self.view(room, owner)
        if preference:
            state["preferences"][owner] = preference | {"version": uuid4().hex}
        else:
            state["preferences"].pop(owner, None)
        state["consent"] = {}
        if state["applied"] and owner in state["applied"]["voters"]:
            state["applied"] = None
        self._save(room, state)
        return self.view(room, owner)

    def consent(self, room, owner, vote):
        state = deepcopy(self._room(room))
        proposal = self._proposal(state)
        if not proposal or proposal[0] != vote.revision:
            raise HTTPException(409, "Comfort proposal has changed")
        revision, target, eligible, voters = proposal
        if owner not in eligible:
            raise HTTPException(403, "Submit a preference before voting")
        if vote.accept:
            voters.add(owner)
        else:
            voters.discard(owner)
        state["consent"] = {revision: sorted(voters)}
        entry = None
        if voters == eligible:
            applied = {"revision": revision, "target": target, "voters": sorted(voters)}
            if state["applied"] != applied:
                entry = event(
                    "climate",
                    "updated",
                    room,
                    "已应用住户共同确认的舒适目标",
                    "Consenting residents agreed on shared comfort targets",
                )
            state["applied"] = applied
        elif state["applied"] and state["applied"]["revision"] == revision:
            state["applied"] = None
        self._save(room, state, entry)
        return self.view(room, owner)


def add_comfort_routes(app: FastAPI, book: ComfortBook):
    @app.get("/api/comfort")
    async def comfort(request: Request):
        owner = account(request)["username"]
        return {room: book.view(room, owner) for room in book.rooms}

    @app.put("/api/comfort/{room}")
    async def prefer(room: str, settings: Preference, request: Request):
        return book.prefer(room, account(request)["username"], settings.model_dump())

    @app.delete("/api/comfort/{room}")
    async def withdraw(room: str, request: Request):
        return book.prefer(room, account(request)["username"], None)

    @app.post("/api/comfort/{room}/consent")
    async def consent(room: str, vote: Consent, request: Request):
        return book.consent(room, account(request)["username"], vote)
