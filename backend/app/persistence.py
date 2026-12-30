import hashlib
import json
import sqlite3
import threading
from pathlib import Path
from typing import Any

from app.activity import actor, command_event
from app.device_config import DEVICES
from app.domain import (
    CapabilityValue,
    CommandAcceptance,
    CommandOutcome,
    CommandRecord,
    CommandStatus,
    DeviceState,
)
from app.guests import GUEST_PREFIX


class LayoutConflict(Exception):
    """The save was based on a different document."""


def layout_tag(document):
    data = json.dumps(document, sort_keys=True, separators=(",", ":")).encode()
    return '"' + hashlib.sha256(data).hexdigest() + '"'


class SqliteStore:
    def __init__(self, database_path: Path) -> None:
        self.database_path = database_path
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self._write_lock = threading.RLock()

    def initialize(self) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS layouts (
                    layout_id TEXT PRIMARY KEY,
                    document TEXT NOT NULL
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS commands (
                    request_id TEXT PRIMARY KEY,
                    device_id TEXT NOT NULL,
                    capability TEXT NOT NULL,
                    value_json TEXT NOT NULL,
                    status TEXT NOT NULL,
                    deadline_epoch REAL NOT NULL
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS device_states (
                    device_id TEXT NOT NULL,
                    capability TEXT NOT NULL,
                    value_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    revision INTEGER NOT NULL,
                    PRIMARY KEY (device_id, capability)
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS device_state_history (
                    revision INTEGER PRIMARY KEY,
                    device_id TEXT NOT NULL,
                    capability TEXT NOT NULL,
                    value_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS device_capabilities (
                    device_id TEXT NOT NULL,
                    capability TEXT NOT NULL,
                    value_type TEXT NOT NULL,
                    writable INTEGER NOT NULL,
                    PRIMARY KEY (device_id, capability)
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS streams (
                    stream_id TEXT PRIMARY KEY,
                    revision INTEGER NOT NULL
                )
                """
            )
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS command_actors (
                    request_id TEXT PRIMARY KEY, username TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS activity (
                    seq INTEGER PRIMARY KEY, device_id TEXT NOT NULL,
                    entry TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS by_device ON activity (device_id, seq);
                CREATE TABLE IF NOT EXISTS policies (
                    name TEXT PRIMARY KEY, document TEXT NOT NULL
                );
            """)
            for device_id, capabilities in DEVICES.items():
                for key, capability in capabilities.items():
                    connection.execute(
                        """
                        INSERT OR IGNORE INTO device_states
                            (device_id, capability, value_json, updated_at, revision)
                        VALUES (?, ?, ?, '2026-11-24T08:00:00.000Z', 0)
                        """,
                        (device_id, key, json.dumps(capability.initial)),
                    )
                    connection.execute(
                        """
                        INSERT OR IGNORE INTO device_capabilities
                            (device_id, capability, value_type, writable)
                        VALUES (?, ?, ?, 1)
                        """,
                        (device_id, key, capability.value_type),
                    )
            connection.execute(
                """
                INSERT OR IGNORE INTO streams (stream_id, revision)
                VALUES ('week-13', 0)
                """
            )

    def get(self, layout_id: str) -> dict[str, Any] | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT document FROM layouts WHERE layout_id = ?",
                (layout_id,),
            ).fetchone()
        return None if row is None else json.loads(row["document"])

    def save(
        self,
        layout_id: str,
        document: dict[str, Any],
        *,
        expected: str | None = None,
        create: bool = False,
    ) -> None:
        serialized = json.dumps(document, ensure_ascii=False, separators=(",", ":"))
        with self._connect() as connection:
            if create or expected is not None:
                connection.execute("BEGIN IMMEDIATE")
                row = connection.execute(
                    "SELECT document FROM layouts WHERE layout_id = ?", (layout_id,)
                ).fetchone()
                tag = layout_tag(json.loads(row["document"])) if row else None
                if (create and row) or (expected is not None and expected != tag):
                    raise LayoutConflict
            connection.execute(
                """
                INSERT INTO layouts (layout_id, document)
                VALUES (?, ?)
                ON CONFLICT(layout_id) DO UPDATE SET document = excluded.document
                """,
                (layout_id, serialized),
            )

    def get_device_state(self, device_id: str) -> DeviceState | None:
        return next(
            (
                state
                for state in self.get_device_states(device_id)
                if state.capability == "power"
            ),
            None,
        )

    def get_device_states(self, device_id: str) -> list[DeviceState]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT device_id, capability, value_json, updated_at, revision
                FROM device_states
                WHERE device_id = ?
                ORDER BY capability
                """,
                (device_id,),
            ).fetchall()
        return [
            DeviceState(
                device_id=row["device_id"],
                capability=row["capability"],
                value=json.loads(row["value_json"]),
                updated_at=row["updated_at"],
                revision=row["revision"],
            )
            for row in rows
        ]

    def has_writable_capability(
        self, device_id: str, capability: str, value_type: str
    ) -> bool:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT writable
                FROM device_capabilities
                WHERE device_id = ? AND capability = ? AND value_type = ?
                """,
                (device_id, capability, value_type),
            ).fetchone()
        return row is not None and bool(row["writable"])

    def get_stream_revision(self) -> int:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT revision FROM streams WHERE stream_id = ?",
                ("week-13",),
            ).fetchone()
        if row is None:
            raise RuntimeError("Week 13 stream was not initialized.")
        return int(row["revision"])

    def accept_command(
        self,
        device_id: str,
        request_id: str,
        capability: str,
        value: CapabilityValue,
        deadline_epoch: float,
    ) -> CommandAcceptance:
        with self._write_lock, self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                """
                    SELECT commands.*, command_actors.username
                    FROM commands LEFT JOIN command_actors USING (request_id)
                    WHERE request_id = ?
                    """,
                (request_id,),
            ).fetchone()
            if row is not None:
                existing = self._command_from_row(row)
                if (
                    (
                        actor.get().startswith(GUEST_PREFIX)
                        and row["username"] != actor.get()
                    )
                    or existing.device_id != device_id
                    or existing.capability != capability
                    or type(existing.value) is not type(value)
                    or existing.value != value
                ):
                    raise ValueError("request_id_conflict")
                return CommandAcceptance(existing, created=False)

            connection.execute(
                """
                    INSERT INTO commands
                        (
                            request_id, device_id, capability,
                            value_json, status, deadline_epoch
                        )
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                (
                    request_id,
                    device_id,
                    capability,
                    json.dumps(value),
                    CommandStatus.PENDING.value,
                    deadline_epoch,
                ),
            )
            connection.execute(
                "INSERT INTO command_actors VALUES (?,?)", (request_id, actor.get())
            )
            command = CommandRecord(
                request_id=request_id,
                device_id=device_id,
                capability=capability,
                value=value,
                status=CommandStatus.PENDING,
            )
            return CommandAcceptance(
                command,
                created=True,
                deadline_epoch=deadline_epoch,
            )

    def command_actor(self, request_id: str) -> str | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT username FROM command_actors WHERE request_id=?", (request_id,)
            ).fetchone()
            return row[0] if row else None

    def get_command(self, request_id: str) -> CommandRecord | None:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT request_id, device_id, capability, value_json, status
                FROM commands
                WHERE request_id = ?
                """,
                (request_id,),
            ).fetchone()
        return None if row is None else self._command_from_row(row)

    def commit_success(
        self,
        request_id: str,
        updated_at: str,
    ) -> CommandOutcome | None:
        with self._write_lock, self._connect(timeout=0) as connection:
            connection.execute("BEGIN IMMEDIATE")
            pending = self._get_pending_command(connection, request_id)
            if pending is None:
                return None
            command, _ = pending

            revision = self._next_revision(connection)
            serialized_value = json.dumps(command.value)
            connection.execute(
                """
                    UPDATE commands
                    SET status = ?
                    WHERE request_id = ? AND status = ?
                    """,
                (
                    CommandStatus.SUCCEEDED.value,
                    request_id,
                    CommandStatus.PENDING.value,
                ),
            )
            self._record_command(
                connection, command, CommandStatus.SUCCEEDED, updated_at
            )
            updated = connection.execute(
                """
                    UPDATE device_states
                    SET value_json = ?, updated_at = ?, revision = ?
                    WHERE device_id = ? AND capability = ?
                    """,
                (
                    serialized_value,
                    updated_at,
                    revision,
                    command.device_id,
                    command.capability,
                ),
            )
            if updated.rowcount != 1:
                raise sqlite3.IntegrityError("Confirmed state row is missing.")
            connection.execute(
                """
                INSERT INTO device_state_history
                    (device_id, capability, value_json, updated_at, revision)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    command.device_id,
                    command.capability,
                    serialized_value,
                    updated_at,
                    revision,
                ),
            )
            succeeded = CommandRecord(
                request_id=command.request_id,
                device_id=command.device_id,
                capability=command.capability,
                value=command.value,
                status=CommandStatus.SUCCEEDED,
            )
            state = DeviceState(
                device_id=command.device_id,
                capability=command.capability,
                value=command.value,
                updated_at=updated_at,
                revision=revision,
            )
            return CommandOutcome(
                {
                    "type": "command.succeeded",
                    "revision": revision,
                    "command": succeeded.as_dict(),
                    "state": state.as_dict(),
                }
            )

    def commit_timed_out(self, request_id: str) -> CommandOutcome | None:
        return self._commit_failure(request_id, CommandStatus.TIMED_OUT)

    def commit_rejected(self, request_id: str) -> CommandOutcome | None:
        return self._commit_failure(request_id, CommandStatus.REJECTED)

    def _commit_failure(
        self, request_id: str, status: CommandStatus
    ) -> CommandOutcome | None:
        with self._write_lock, self._connect(timeout=0) as connection:
            connection.execute("BEGIN IMMEDIATE")
            pending = self._get_pending_command(connection, request_id)
            if pending is None:
                return None
            command, _ = pending

            revision = self._next_revision(connection)
            connection.execute(
                """
                    UPDATE commands
                    SET status = ?
                    WHERE request_id = ? AND status = ?
                    """,
                (
                    status.value,
                    request_id,
                    CommandStatus.PENDING.value,
                ),
            )
            self._record_command(connection, command, status)
            failed = CommandRecord(
                request_id=command.request_id,
                device_id=command.device_id,
                capability=command.capability,
                value=command.value,
                status=status,
            )
            return CommandOutcome(
                {
                    "type": f"command.{status.value}",
                    "revision": revision,
                    "command": failed.as_dict(),
                }
            )

    @staticmethod
    def _record_command(connection, command, status, confirmed_at=None):
        row = connection.execute(
            "SELECT value_json FROM device_states WHERE device_id=? AND capability=?",
            (command.device_id, command.capability),
        ).fetchone()
        previous = json.loads(row[0]) if row else None
        terminal = CommandRecord(
            command.request_id,
            command.device_id,
            command.capability,
            command.value,
            status,
        )
        entry = command_event(terminal, previous, confirmed_at)
        owner = connection.execute(
            "SELECT username FROM command_actors WHERE request_id=?",
            (command.request_id,),
        ).fetchone()
        entry["actor"] = owner[0] if owner else "system"
        SqliteStore._insert_event(connection, entry)

    @staticmethod
    def _insert_event(connection, entry: dict) -> None:
        connection.execute(
            "INSERT INTO activity(device_id, entry) VALUES (?,?)",
            (entry["deviceId"], json.dumps(entry, ensure_ascii=False)),
        )

    def record(self, entry: dict) -> None:
        with self._write_lock, self._connect() as connection:
            self._insert_event(connection, entry)

    def activity(self, device_id: str | None = None) -> list[dict]:
        where = "WHERE device_id=?" if device_id else ""
        with self._connect() as connection:
            rows = connection.execute(
                f"SELECT entry FROM activity {where} ORDER BY seq DESC LIMIT 250",
                (device_id,) if device_id else (),
            ).fetchall()
        return [json.loads(row[0]) for row in rows]

    def policy(self, name: str, default):
        with self._connect() as connection:
            row = connection.execute(
                "SELECT document FROM policies WHERE name=?", (name,)
            ).fetchone()
        return json.loads(row[0]) if row else default

    def persist(self, name: str, document, entry: dict | None = None) -> None:
        with self._write_lock, self._connect() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO policies VALUES (?,?)",
                (name, json.dumps(document, ensure_ascii=False, allow_nan=False)),
            )
            if entry is not None:
                self._insert_event(connection, entry)

    def pending_commands(self) -> list[tuple[CommandRecord, float]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT
                    request_id, device_id, capability,
                    value_json, status, deadline_epoch
                FROM commands
                WHERE status = ?
                ORDER BY request_id
                """,
                (CommandStatus.PENDING.value,),
            ).fetchall()
        return [
            (self._command_from_row(row), float(row["deadline_epoch"])) for row in rows
        ]

    def _get_pending_command(
        self,
        connection: sqlite3.Connection,
        request_id: str,
    ) -> tuple[CommandRecord, float] | None:
        row = connection.execute(
            """
            SELECT request_id, device_id, capability, value_json, status, deadline_epoch
            FROM commands
            WHERE request_id = ? AND status = ?
            """,
            (request_id, CommandStatus.PENDING.value),
        ).fetchone()
        if row is None:
            return None
        return self._command_from_row(row), float(row["deadline_epoch"])

    def _next_revision(self, connection: sqlite3.Connection) -> int:
        row = connection.execute(
            "SELECT revision FROM streams WHERE stream_id = ?",
            ("week-13",),
        ).fetchone()
        if row is None:
            raise RuntimeError("Week 13 stream was not initialized.")
        revision = int(row["revision"]) + 1
        connection.execute(
            "UPDATE streams SET revision = ? WHERE stream_id = ?",
            (revision, "week-13"),
        )
        return revision

    @staticmethod
    def _command_from_row(row: sqlite3.Row) -> CommandRecord:
        return CommandRecord(
            request_id=row["request_id"],
            device_id=row["device_id"],
            capability=row["capability"],
            value=json.loads(row["value_json"]),
            status=CommandStatus(row["status"]),
        )

    def _connect(self, timeout: float = 5.0) -> sqlite3.Connection:
        connection = sqlite3.connect(self.database_path, timeout=timeout)
        connection.row_factory = sqlite3.Row
        return connection
