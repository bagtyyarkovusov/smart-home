"""Build the project's original 90 × 32 × 22.7 cm split-system indoor unit."""

from math import copysign, cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector

OUTPUT = Path(__file__).resolve().parents[1] / "public/models/wall-ac.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness, metallic=0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = result.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return result


def part(name, center, dimensions, finish, radius):
    # Model coordinates are width, height and distance from the depth center.
    x, height, depth = center
    w, h, d = dimensions
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -depth, height))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = obj.modifiers.new("Molded edges", "BEVEL")
    bevel.width = radius
    bevel.segments = 4
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL").keep_sharp = True
    obj.data.materials.append(finish)
    return obj


def shell(name, stations, profile, finish):
    # A superellipse blends the horizontal fascia into the nose and underside.
    n = 64
    vertices = []
    for x, scale in stations:
        for i in range(n):
            theta = 2 * pi * i / n
            u = copysign(abs(cos(theta)) ** 0.60, cos(theta))
            v = copysign(abs(sin(theta)) ** 0.62, sin(theta))
            height, depth = profile(u * scale, v * scale)
            vertices.append((x, -depth, height))
    last = len(vertices) - n
    faces = [tuple(reversed(range(n)))]
    for start in range(0, last, n):
        for i in range(n):
            a, b = start + i, start + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    faces.append(tuple(range(last, last + n)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.select_set(False)
    for face in mesh.polygons[1:-1]:
        face.use_smooth = True
    mesh.materials.append(finish)


porcelain = material("Satin porcelain polymer", (0.86, 0.88, 0.85), 0.29)
panel = material("Pearl fascia", (0.94, 0.95, 0.92), 0.30)
liner = material("Graphite air channel", (0.032, 0.046, 0.053), 0.53)
fin = material("Charcoal guide fins", (0.11, 0.14, 0.15), 0.37)
metal = material("Brushed nickel trim", (0.45, 0.51, 0.51), 0.31, 0.65)
lens = material("Smoked indicator lens", (0.058, 0.10, 0.11), 0.19)

shell(
    "Curved chassis",
    [(-0.45, 0.66), (-0.447, 0.81), (-0.438, 0.93), (-0.415, 1),
     (0.415, 1), (0.438, 0.93), (0.447, 0.81), (0.45, 0.66)],
    lambda u, v: (0.173 + 0.147 * v, -0.013 + u * (0.097 + 0.015 * v)),
    porcelain,
)
shell(
    "Lift-off service fascia",
    [(-0.426, 0.51), (-0.419, 0.88), (-0.40, 1),
     (0.40, 1), (0.419, 0.88), (0.426, 0.51)],
    lambda u, v: (0.194 + 0.104 * v, 0.074 + 0.036 * u + 0.005 * v),
    panel,
)
part("Full-width outlet recess", (0, 0.058, 0.054), (0.82, 0.085, 0.102), liner, 0.017)
for index in range(23):
    x = (index - 11) * 0.034
    part("Directional vane", (x, 0.049, 0.090), (0.003, 0.052, 0.029), fin, 0.001)
part("Outlet lower lip", (0, 0.009, 0.045), (0.836, 0.018, 0.082), porcelain, 0.008)
part("Fascia trim", (0, 0.116, 0.104), (0.79, 0.004, 0.009), metal, 0.002)
part("Status lens", (0.321, 0.161, 0.109), (0.067, 0.017, 0.006), lens, 0.003)
part("Centered nameplate", (0, 0.205, 0.111), (0.041, 0.006, 0.003), metal, 0.001)
for index in range(17):
    x = (index - 8) * 0.043
    part("Top intake slot", (x, 0.319, -0.034), (0.031, 0.002, 0.022), fin, 0.001)

part("AC_Louver", (0, 0.055, 0.105), (0.791, 0.049, 0.008), panel, 0.004)
# Put the origin on the blade's top edge so glTF X rotation pivots the blade in place.
bpy.context.scene.cursor.location = (0, -0.105, 0.0795)
bpy.ops.object.origin_set(type="ORIGIN_CURSOR")

# Center the GLB in depth. The catalog offsets its rear face to the wall.
bpy.context.view_layer.update()
depths = [
    (obj.matrix_world @ Vector(corner)).y
    for obj in bpy.context.scene.objects
    for corner in obj.bound_box
]
center = (min(depths) + max(depths)) / 2
for obj in bpy.context.scene.objects:
    obj.location.y -= center

bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB", export_yup=True)
