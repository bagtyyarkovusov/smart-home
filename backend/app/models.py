from math import dist, pi, remainder, tau
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    StrictBool,
    StrictInt,
    StrictStr,
    TypeAdapter,
    field_validator,
    model_validator,
)

from app.device_config import BOUND_TEMPLATES

GeometryNumber = Annotated[float, Field(strict=True, allow_inf_nan=False)]
pascal_point = TypeAdapter(tuple[GeometryNumber, GeometryNumber])
pascal_transform = TypeAdapter(tuple[GeometryNumber, GeometryNumber, GeometryNumber])
pascal_number = TypeAdapter(GeometryNumber)


def check_wall_fit(
    item: dict[str, JsonValue], wall: dict[str, JsonValue], length: float
) -> None:
    # Wall assets and Pascal geometry are expressed in metres.
    asset = item["asset"]
    width, height = (1.6, 1.8) if asset["id"] == "wall-curtain" else (0.9, 0.32)
    scale = pascal_transform.validate_python(item.get("scale", [1, 1, 1]))
    wall_height = pascal_number.validate_python(wall.get("height", 2.5))
    curve = pascal_number.validate_python(wall.get("curveOffset", 0))
    x, y, z = pascal_transform.validate_python(item.get("position"))
    rotation_x, rotation_y, rotation_z = pascal_transform.validate_python(
        item.get("rotation")
    )
    thickness = pascal_number.validate_python(wall.get("thickness", 0.1))
    front = item.get("side") == "front"
    justification = wall.get("justification")
    # These are Pascal's wall-local face offsets, before building or wall yaw.
    if justification == "a":
        face_offset = thickness if front else 0
    elif justification == "b":
        face_offset = 0 if front else -thickness
    else:
        face_offset = thickness / 2 if front else -thickness / 2
    expected_yaw = 0 if front else pi
    margin = width * scale[0] / 2
    epsilon = 1e-6
    if (
        abs(curve) > epsilon
        or min(scale) <= 0
        or not margin - epsilon <= x <= length - margin + epsilon
        or not -epsilon <= y <= wall_height - height * scale[1] + epsilon
    ):
        raise ValueError("The mounted device must fit within its straight host wall.")
    if (
        abs(z - face_offset) > epsilon
        or abs(remainder(rotation_x, tau)) > epsilon
        or abs(remainder(rotation_y - expected_yaw, tau)) > epsilon
        or abs(remainder(rotation_z, tau)) > epsilon
    ):
        raise ValueError(
            "The mounted device must sit flush and face outward from its wall."
        )


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Wall(StrictModel):
    id: str = Field(min_length=1)
    start: tuple[GeometryNumber, GeometryNumber]
    end: tuple[GeometryNumber, GeometryNumber]

    @model_validator(mode="after")
    def endpoints_must_differ(self) -> Self:
        if self.start == self.end:
            raise ValueError("Wall endpoints must differ.")
        return self


class PlacedItem(StrictModel):
    id: str = Field(min_length=1)
    templateId: Literal["floor-lamp"]
    deviceId: Literal["lamp-7"]
    position: tuple[GeometryNumber, GeometryNumber]
    rotationDeg: GeometryNumber


class Room(StrictModel):
    id: str = Field(min_length=1)
    walls: list[Wall] = Field(min_length=1, max_length=1)
    items: list[PlacedItem] = Field(min_length=1, max_length=1)


class LayoutDocument(StrictModel):
    version: Literal[1]
    id: Literal["week-13"]
    rooms: list[Room] = Field(min_length=1, max_length=1)

    @field_validator("version", mode="before")
    @classmethod
    def version_must_be_integer(cls, value: object) -> int:
        if type(value) is not int:
            raise ValueError("Layout version must be an integer.")
        return value

    @model_validator(mode="after")
    def object_ids_must_differ(self) -> Self:
        room = self.rooms[0]
        if room.walls[0].id == room.items[0].id:
            raise ValueError(
                "Wall and placed item IDs must be unique within the layout."
            )

        return self


class PascalScene(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    nodes: dict[str, dict[str, JsonValue]]
    rootNodeIds: list[str]
    collections: dict[str, JsonValue] | None = None
    materials: dict[str, JsonValue] | None = None
    installedPlugins: list[str] | None = None
    hasExplicitPluginInstallState: bool | None = None


class PascalLayoutDocument(StrictModel):
    version: Literal[1]
    id: Literal["week-13"]
    scene: PascalScene
    bindings: dict[str, Literal["lamp-7", "ac-1", "shade-living"]]

    @model_validator(mode="after")
    def check_scene(self) -> Self:
        nodes = self.scene.nodes
        if any(not key or key != node.get("id") for key, node in nodes.items()):
            raise ValueError("Each node key must match its ID.")
        roots = self.scene.rootNodeIds
        if (
            not roots
            or len(roots) != len(set(roots))
            or any(
                nodes.get(key, {}).get("type") != "site"
                or nodes[key].get("parentId") is not None
                for key in roots
            )
        ):
            raise ValueError("Each root must refer to an unparented site.")
        parents = set(roots)
        for parent_type, child_type in (("site", "building"), ("building", "level")):
            expected_children = {
                key for key, node in nodes.items() if node.get("type") == child_type
            }
            attached_children = set()
            for key in parents:
                children = nodes[key].get("children")
                if not isinstance(children, list) or not children:
                    raise ValueError(f"Each {parent_type} must contain a {child_type}.")
                for child in children:
                    if (
                        not isinstance(child, str)
                        or child not in nodes
                        or nodes[child].get("parentId") != key
                        or child in attached_children
                    ):
                        raise ValueError("Invalid scene hierarchy.")
                    if nodes[child].get("type") == child_type:
                        attached_children.add(child)
            if attached_children != expected_children or not expected_children:
                raise ValueError(f"Each {child_type} must belong to a {parent_type}.")
            parents = attached_children

        wall_ids = {key for key, node in nodes.items() if node.get("type") == "wall"}
        if len(self.bindings) != len(set(self.bindings.values())):
            raise ValueError("Each device can bind to only one placed item.")
        floor_nodes = wall_ids.copy()
        mounted_nodes: dict[str, str] = {}
        for key, device_id in self.bindings.items():
            node = nodes.get(key, {})
            asset = node.get("asset")
            if (
                node.get("type") != "item"
                or not isinstance(asset, dict)
                or asset.get("id") != BOUND_TEMPLATES[device_id]
            ):
                raise ValueError("The placed item must match its device template.")
            pascal_transform.validate_python(node.get("position"))
            pascal_transform.validate_python(node.get("rotation"))
            if device_id == "lamp-7":
                floor_nodes.add(key)
                continue
            wall_id = node.get("parentId")
            if (
                not isinstance(wall_id, str)
                or wall_id not in wall_ids
                or asset.get("attachTo") != "wall-side"
                or node.get("side") not in ("front", "back")
            ):
                raise ValueError("The mounted device must mount on a wall face.")
            mounted_nodes[key] = wall_id

        attached_mounted_nodes = set()
        for key in wall_ids:
            wall = nodes[key]
            start = pascal_point.validate_python(wall.get("start"))
            end = pascal_point.validate_python(wall.get("end"))
            if start == end:
                raise ValueError("Wall endpoints must differ.")

            children = wall.get("children")
            if isinstance(children, list):
                for child in children:
                    if not isinstance(child, str) or child not in mounted_nodes:
                        continue
                    if mounted_nodes[child] != key or child in attached_mounted_nodes:
                        raise ValueError("Invalid wall attachment.")
                    check_wall_fit(nodes[child], wall, dist(start, end))
                    attached_mounted_nodes.add(child)
        if attached_mounted_nodes != mounted_nodes.keys():
            raise ValueError("The mounted device must belong to its saved wall.")
        attached_floor_nodes = set()
        for level in parents:
            children = nodes[level].get("children")
            if not isinstance(children, list):
                continue
            for key in children:
                if not isinstance(key, str):
                    continue
                if key in mounted_nodes:
                    raise ValueError("A wall-mounted device cannot be a level child.")
                if key not in floor_nodes:
                    continue
                if nodes[key].get("parentId") != level or key in attached_floor_nodes:
                    raise ValueError("Invalid wall or bound lamp attachment.")
                attached_floor_nodes.add(key)
        if attached_floor_nodes != floor_nodes:
            raise ValueError("Walls and bound lamps must belong to a saved level.")
        return self


class ManualCommandRequest(StrictModel):
    requestId: str = Field(min_length=1)
    capability: str = Field(min_length=1)
    value: StrictBool | StrictInt | StrictStr
