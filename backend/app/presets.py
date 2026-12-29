"""Per-account scene settings for the single-process home controller."""

from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Schedule(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    time: str = Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    zone: str = Field(max_length=64)
    deviceIds: list[str] = Field(min_length=1, max_length=128)

    @field_validator("zone")
    @classmethod
    def check_zone(cls, zone):
        try:
            ZoneInfo(zone)
        except ZoneInfoNotFoundError as exc:
            raise ValueError("Unknown time zone") from exc
        return zone


class Favorite(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    favorite: bool


class PresetBook:
    def __init__(self, store):
        self.store = store
        self.waiting = {}
        self.accounts = store.policy("personal-presets", {})

    def _save(self, owner, **changes):
        updated = {
            **self.accounts,
            owner: {**self.accounts.get(owner, {}), **changes},
        }
        self.store.persist("personal-presets", updated)
        self.accounts = updated

    def personal(self, owner):
        return self.accounts.get(owner, {}).get("personal", {})

    def save(self, owner, scene):
        self._save(
            owner, personal={**self.personal(owner), scene.id: scene.model_dump()}
        )

    def favorites(self, owner):
        return self.accounts.get(owner, {}).get("favorites", [])

    def favorite(self, owner, scene_id, selected):
        ids = [key for key in self.favorites(owner) if key != scene_id]
        self._save(owner, favorites=[scene_id, *ids] if selected else ids)

    def schedules(self, owner):
        return self.accounts.get(owner, {}).get("schedules", {})

    def schedule(self, owner, scene_id, settings: Schedule | None):
        entries = self.schedules(owner).copy()
        old = entries.pop(scene_id, {})
        if settings:
            data = settings.model_dump()
            if old.get("time") == settings.time and old.get("zone") == settings.zone:
                data["last"] = old.get("last")
            entries[scene_id] = data
        self._save(owner, schedules=entries)
        self.waiting.pop((owner, scene_id), None)

    def claim_due(self, now, *, ready):
        """Claim one matching wall-clock minute once, even on restart or DST rewind."""
        for owner in self.accounts:
            for key, settings in self.schedules(owner).items():
                local = now.astimezone(ZoneInfo(settings["zone"]))
                today = local.date().isoformat()
                if (
                    local.strftime("%H:%M") != settings["time"]
                    or settings.get("last") == today
                ):
                    continue
                self.waiting[(owner, key)] = today
        if ready and self.waiting:
            owner, key = next(iter(self.waiting))
            settings = self.schedules(owner)[key]
            claimed = {**settings, "last": self.waiting[(owner, key)]}
            self._save(owner, schedules={**self.schedules(owner), key: claimed})
            del self.waiting[(owner, key)]
            return owner, key, settings["deviceIds"]
        return None
