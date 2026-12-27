import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_BLEND = r"E:\01_游戏娱乐\Three\living-city\blender\living_city_assets.blend"
OUT_MODELS = r"E:\01_游戏娱乐\Three\living-city\public\models"
OUT_PREVIEW = r"E:\01_游戏娱乐\Three\living-city\blender\preview_sheet.png"

os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
os.makedirs(OUT_MODELS, exist_ok=True)


STREET_MODELS = {
    "house_detached", "house_townhouse", "house_luxury", "shop_cafe",
    "shop_convenience", "shop_restaurant", "shop_bookstore", "shop_supermarket",
}
BATCHED_MODELS = STREET_MODELS | {"work_office", "work_tech", "apartment_highrise", "civic_hospital"}


def clear_scene():
    if bpy.app.background:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
    else:
        scene = bpy.data.scenes.new("LivingCity_Assets")
        if bpy.context.window:
            bpy.context.window.scene = scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    return scene


def make_mat(name, rgba, roughness=0.72, metallic=0.0, emission=None, emission_strength=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission is not None and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def init_palette():
    return {
        # Plaster & Stone Facades (warm Mediterranean / European sunlit pastels)
        "ivory": make_mat("LC_Wall_Ivory", (0.90, 0.85, 0.75, 1.0), 0.78),
        "cream": make_mat("LC_Wall_Cream", (0.88, 0.78, 0.65, 1.0), 0.78),
        "apricot": make_mat("LC_Wall_Apricot", (0.88, 0.70, 0.56, 1.0), 0.76),
        "blush": make_mat("LC_Wall_Blush", (0.82, 0.63, 0.59, 1.0), 0.76),
        "sky_wall": make_mat("LC_Wall_Sky", (0.64, 0.74, 0.80, 1.0), 0.76),
        "sage_wall": make_mat("LC_Wall_Sage", (0.69, 0.76, 0.66, 1.0), 0.76),
        "modern_stone": make_mat("LC_Wall_ModernStone", (0.80, 0.83, 0.86, 1.0), 0.62),
        "brick": make_mat("LC_Wall_Brick", (0.67, 0.42, 0.31, 1.0), 0.82),
        "stone_base": make_mat("LC_Stone_Base", (0.66, 0.63, 0.57, 1.0), 0.86),
        "stone_light": make_mat("LC_Stone_Light", (0.82, 0.79, 0.72, 1.0), 0.82),
        "gravel": make_mat("LC_Gravel", (0.84, 0.76, 0.61, 1.0), 0.92),
        # Roofs
        "roof_terra": make_mat("LC_Roof_Terracotta", (0.72, 0.31, 0.20, 1.0), 0.68),
        "roof_ochre": make_mat("LC_Roof_Ochre", (0.78, 0.50, 0.24, 1.0), 0.68),
        "roof_slate": make_mat("LC_Roof_Slate", (0.28, 0.36, 0.46, 1.0), 0.60),
        "roof_verdigris": make_mat("LC_Roof_Verdigris", (0.30, 0.56, 0.50, 1.0), 0.50, 0.15),
        "roof_sage": make_mat("LC_Roof_Sage", (0.38, 0.52, 0.39, 1.0), 0.66),
        # Wood, Trim & Metals
        "wood": make_mat("LC_Wood_Walnut", (0.36, 0.24, 0.16, 1.0), 0.72),
        "wood_warm": make_mat("LC_Wood_Warm", (0.54, 0.36, 0.21, 1.0), 0.70),
        "trim": make_mat("LC_Trim_White", (0.94, 0.91, 0.86, 1.0), 0.62),
        "iron": make_mat("LC_Metal_Iron", (0.18, 0.21, 0.24, 1.0), 0.42, 0.75),
        "brass": make_mat("LC_Metal_Brass", (0.80, 0.63, 0.33, 1.0), 0.32, 0.85),
        # Glass & Awnings
        "glass": make_mat("LC_Glass_Window", (0.33, 0.51, 0.63, 1.0), 0.16, 0.10, (0.96, 0.86, 0.64, 1.0), 0.28),
        "glass_modern": make_mat("LC_Glass_Modern", (0.28, 0.49, 0.64, 1.0), 0.10, 0.25, (0.82, 0.92, 0.98, 1.0), 0.18),
        "awn_teal": make_mat("LC_Awning_Teal", (0.18, 0.48, 0.42, 1.0), 0.78),
        "awn_amber": make_mat("LC_Awning_Amber", (0.85, 0.56, 0.21, 1.0), 0.78),
        "awn_red": make_mat("LC_Awning_Coral", (0.76, 0.29, 0.26, 1.0), 0.78),
        "awn_cream": make_mat("LC_Awning_Cream", (0.95, 0.91, 0.83, 1.0), 0.78),
        # Nature & Water
        "grass": make_mat("LC_Grass_Lawn", (0.40, 0.60, 0.30, 1.0), 0.90),
        "grass_bright": make_mat("LC_Grass_Bright", (0.48, 0.66, 0.34, 1.0), 0.90),
        "leaf_olive": make_mat("LC_Leaf_Olive", (0.34, 0.55, 0.26, 1.0), 0.78),
        "leaf_sage": make_mat("LC_Leaf_Sage", (0.46, 0.64, 0.38, 1.0), 0.78),
        "leaf_gold": make_mat("LC_Leaf_Gold", (0.84, 0.60, 0.22, 1.0), 0.76),
        "leaf_blossom": make_mat("LC_Leaf_Blossom", (0.93, 0.71, 0.74, 1.0), 0.78),
        "trunk": make_mat("LC_Wood_Bark", (0.46, 0.36, 0.28, 1.0), 0.90),
        "water": make_mat("LC_Water_Pond", (0.24, 0.60, 0.72, 1.0), 0.08, 0.12),
        "flower_pink": make_mat("LC_Flower_Pink", (0.90, 0.49, 0.55, 1.0), 0.74),
        "flower_gold": make_mat("LC_Flower_Gold", (0.95, 0.76, 0.32, 1.0), 0.74),
        "flower_lav": make_mat("LC_Flower_Lav", (0.64, 0.53, 0.80, 1.0), 0.74),
    }


def make_collection(name, target_scene=None):
    sc = target_scene or bpy.context.scene
    col = bpy.data.collections.new(name)
    sc.collection.children.link(col)
    return col


def add_obj(mesh, name, col, mat=None, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, smooth=False):
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        # Narrow frames need just one chamfer at city scale.
        mod.segments = 1 if col.name in BATCHED_MODELS and bevel <= 0.03 else 2
        mod.limit_method = 'ANGLE'
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def box(name, col, size, loc, mat, bevel=0.05, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return add_obj(mesh, name, col, mat, loc, rot, bevel=bevel)


def cyl(name, col, r_bot, r_top, depth, loc, mat, segs=12, rot=(0, 0, 0), smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=depth)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return add_obj(mesh, name, col, mat, loc, rot, smooth=smooth)


def ico_blob(name, col, radius, scale_xyz, loc, mat, subdiv=2, seed=0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=radius)
    for v in bm.verts:
        # Subtle organic hand-sculpted wobble (never harsh spheres!)
        p = v.co
        w = 1.0 + 0.11 * math.sin(p.x * 3.1 + seed) * math.cos(p.y * 2.7 - seed * 0.5) + 0.08 * math.sin(p.z * 3.8 + seed)
        v.co = Vector((p.x * scale_xyz[0] * w, p.y * scale_xyz[1] * w, p.z * scale_xyz[2] * w))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return add_obj(mesh, name, col, mat, loc, smooth=True)


def tiled_slopes(col, loc, mat, span, run, rise, yaw=0):
    """Stagger half tiles on alternate courses. The solid gable backs the joints."""
    verts, faces = [], []
    rows = round(math.hypot(run, rise) / 0.42)
    count = round(span / 0.48)
    for side in (-1, 1):
        for row in range(rows):
            shift = (row % 2) * 0.5
            for i in range(count + row % 2):
                left = span * (max(0, i - shift) / count - 0.5) + 0.006
                right = span * (min(count, i + 1 - shift) / count - 0.5) - 0.006
                start = len(verts)
                # Raised lip and shallow crown catch light even at planning distance.
                for x, crown in ((left, 0), ((left + right) / 2, 0.036), (right, 0)):
                    y = run * (1 - row / rows)
                    z = rise * row / rows
                    verts.extend([(side * x, side * y, z - 0.02),
                                  (side * x, side * y, z + 0.065 + crown),
                                  (side * x, side * (y - run / rows), z + rise / rows + 0.008)])
                for k in (0, 1, 3, 4):
                    a = start + k
                    faces.append((a, a + 1, a + 4, a + 3))
                faces.extend([(start, start + 2, start + 1),
                              (start + 6, start + 7, start + 8)])
    mesh = bpy.data.meshes.new("tiles")
    mesh.from_pydata(verts, [], faces)
    add_obj(mesh, "tiles", col, mat, loc, rot=(0, 0, yaw))
    cyl("ridge", col, 0.115, 0.115, span + 0.08, (loc[0], loc[1], loc[2] + rise),
        mat, segs=8, rot=(0, math.pi / 2, yaw))


def gable_roof(name, col, width, depth, height, loc, mat, ridge_along_x=True, overhang=0.45):
    hw = width * 0.5 + (overhang if not ridge_along_x else overhang * 0.55)
    hd = depth * 0.5 + (overhang if ridge_along_x else overhang * 0.55)
    if col.name in STREET_MODELS:
        if ridge_along_x:
            tiled_slopes(col, loc, mat, 2 * hw, hd, height)
        else:
            tiled_slopes(col, loc, mat, 2 * hd, hw, height, math.pi / 2)
    bm = bmesh.new()
    if ridge_along_x:
        v = [
            bm.verts.new((-hw, -hd, 0)),
            bm.verts.new((hw, -hd, 0)),
            bm.verts.new((hw, hd, 0)),
            bm.verts.new((-hw, hd, 0)),
            bm.verts.new((-hw, 0, height)),
            bm.verts.new((hw, 0, height)),
        ]
        bm.faces.new((v[0], v[1], v[5], v[4]))
        bm.faces.new((v[2], v[3], v[4], v[5]))
        bm.faces.new((v[3], v[0], v[4]))
        bm.faces.new((v[1], v[2], v[5]))
        bm.faces.new((v[3], v[2], v[1], v[0]))
    else:
        v = [
            bm.verts.new((-hw, -hd, 0)),
            bm.verts.new((hw, -hd, 0)),
            bm.verts.new((hw, hd, 0)),
            bm.verts.new((-hw, hd, 0)),
            bm.verts.new((0, -hd, height)),
            bm.verts.new((0, hd, height)),
        ]
        bm.faces.new((v[3], v[0], v[4], v[5]))
        bm.faces.new((v[1], v[2], v[5], v[4]))
        bm.faces.new((v[0], v[1], v[4]))
        bm.faces.new((v[2], v[3], v[5]))
        bm.faces.new((v[3], v[2], v[1], v[0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return add_obj(mesh, name, col, mat, loc, bevel=0.06)


def hip_roof(name, col, width, depth, height, loc, mat, inset_ratio=0.35, overhang=0.42):
    hw = width * 0.5 + overhang
    hd = depth * 0.5 + overhang
    iw = max(0.2, hw * (1.0 - inset_ratio))
    id_ = max(0.2, hd * (1.0 - inset_ratio))
    if col.name in STREET_MODELS:
        # Folded metal seams follow the taper of all four mansard faces.
        for angle, half, depth_run in ((0, hw, hd), (math.pi / 2, hd, hw)):
            for sign in (-1, 1):
                for i in range(-5, 6):
                    foot = Vector((half * i / 5, sign * depth_run, 0))
                    delta = Vector((-foot.x * inset_ratio, -foot.y * inset_ratio, height))
                    turn = Matrix.Rotation(angle, 3, 'Z')
                    center = Vector(loc) + turn @ (foot + delta / 2)
                    cyl("seam", col, 0.05, 0.04, delta.length, center, mat, segs=6,
                        rot=(turn @ delta).to_track_quat('Z', 'Y').to_euler())
        box("roof_cap", col, (2 * iw + 0.18, 2 * id_ + 0.18, 0.14),
            (loc[0], loc[1], loc[2] + height), mat, bevel=0.025)
    bm = bmesh.new()
    b0 = bm.verts.new((-hw, -hd, 0))
    b1 = bm.verts.new((hw, -hd, 0))
    b2 = bm.verts.new((hw, hd, 0))
    b3 = bm.verts.new((-hw, hd, 0))
    t0 = bm.verts.new((-iw, -id_, height))
    t1 = bm.verts.new((iw, -id_, height))
    t2 = bm.verts.new((iw, id_, height))
    t3 = bm.verts.new((-iw, id_, height))
    bm.faces.new((b0, b1, t1, t0))
    bm.faces.new((b1, b2, t2, t1))
    bm.faces.new((b2, b3, t3, t2))
    bm.faces.new((b3, b0, t0, t3))
    bm.faces.new((t0, t1, t2, t3))
    bm.faces.new((b3, b2, b1, b0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return add_obj(mesh, name, col, mat, loc, bevel=0.05)


def add_window(col, P, loc, rot_z=0.0, w=0.95, h=1.18, shutters_mat=None, flower_box=False):
    # Frame
    c, s = math.cos(rot_z), math.sin(rot_z)
    def off(lx, ly, lz):
        return (loc[0] + lx * c - ly * s, loc[1] + lx * s + ly * c, loc[2] + lz)

    box(f"win_frame_{loc[0]:.1f}", col, (w + 0.14, 0.16, h + 0.16), off(0, 0, 0), P["trim"], bevel=0.02, rot=(0, 0, rot_z))
    box(f"win_pane_{loc[0]:.1f}", col, (w - 0.04, 0.08, h - 0.04), off(0, -0.05, 0), P["glass"], bevel=0.0, rot=(0, 0, rot_z))
    # Cross mullion
    box("win_mull_v", col, (0.06, 0.12, h), off(0, -0.06, 0), P["trim"], bevel=0.01, rot=(0, 0, rot_z))
    box("win_mull_h", col, (w, 0.12, 0.06), off(0, -0.06, 0.08), P["trim"], bevel=0.01, rot=(0, 0, rot_z))
    # Sill
    box("win_sill", col, (w + 0.28, 0.26, 0.11), off(0, -0.08, -h * 0.5 - 0.07), P["stone_light"], bevel=0.02, rot=(0, 0, rot_z))
    if shutters_mat:
        if col.name in STREET_MODELS:
            box("lintel", col, (w + 0.38, 0.30, 0.13), off(0, -0.065, h / 2 + 0.115),
                P["stone_light"], bevel=0.02, rot=(0, 0, rot_z))
        for side in (-1, 1):
            box("shutter", col, (0.28, 0.08, h), off(side * (w * 0.5 + 0.2), -0.06, 0), shutters_mat, bevel=0.02, rot=(0, 0, rot_z))
            if col.name not in STREET_MODELS:
                continue
            for j in range(-3, 4):
                box("louver", col, (0.225, 0.045, h / 10),
                    off(side * (w / 2 + 0.2), -0.115, j * h / 8), shutters_mat,
                    bevel=0, rot=(-0.46, 0, rot_z))
    if flower_box:
        box("fbox", col, (w + 0.16, 0.28, 0.20), off(0, -0.18, -h * 0.5 - 0.12), P["wood_warm"], bevel=0.02, rot=(0, 0, rot_z))
        for fx in (-0.28, 0.0, 0.28):
            ico_blob("flwr", col, 0.14, (1.1, 0.9, 0.8), off(fx, -0.20, -h * 0.5 + 0.04), P["flower_pink"] if fx != 0 else P["leaf_olive"], subdiv=1, seed=fx * 7)


def add_door(col, P, loc, rot_z=0.0, w=1.08, h=1.95, canopy_mat=None):
    c, s = math.cos(rot_z), math.sin(rot_z)
    def off(lx, ly, lz):
        return (loc[0] + lx * c - ly * s, loc[1] + lx * s + ly * c, loc[2] + lz)

    box("door_frame", col, (w + 0.24, 0.20, h + 0.14), off(0, 0, h * 0.5), P["trim"], bevel=0.03, rot=(0, 0, rot_z))
    box("door_panel", col, (w, 0.12, h), off(0, -0.05, h * 0.5), P["wood"], bevel=0.02, rot=(0, 0, rot_z))
    ico_blob("door_knob", col, 0.055, (1, 1, 1), off(w * 0.3, -0.14, h * 0.48), P["brass"], subdiv=1)
    box("door_step", col, (w + 0.65, 0.62, 0.22), off(0, -0.32, 0.11), P["stone_light"], bevel=0.03, rot=(0, 0, rot_z))
    if canopy_mat:
        box("door_canopy", col, (w + 0.72, 0.78, 0.12), off(0, -0.44, h + 0.24), canopy_mat, bevel=0.03, rot=(0.24, 0, rot_z))


def add_stylized_tree(col, P, loc, height=4.8, leaf_mat_key="leaf_olive", seed=0):
    tx, ty, tz = loc
    trunk_h = height * 0.48
    cyl("trunk", col, 0.22 * (height / 5.0), 0.12 * (height / 5.0), trunk_h, (tx, ty, tz + trunk_h * 0.5), P["trunk"], segs=8)
    mat = P[leaf_mat_key]
    mat2 = P["leaf_sage"] if leaf_mat_key == "leaf_olive" else mat
    r_base = height * 0.30
    offsets = [
        (0.0, 0.0, trunk_h + r_base * 0.85, 1.0, mat),
        (-r_base * 0.58, 0.18, trunk_h + r_base * 0.45, 0.74, mat2),
        (r_base * 0.56, -0.20, trunk_h + r_base * 0.52, 0.72, mat),
        (0.12, r_base * 0.55, trunk_h + r_base * 0.56, 0.68, mat2),
        (-0.18, -r_base * 0.50, trunk_h + r_base * 0.60, 0.66, mat),
    ]
    for i, (ox, oy, oz, sc, m) in enumerate(offsets):
        ico_blob(f"canopy_{i}", col, r_base * sc, (1.06, 1.02, 0.90), (tx + ox, ty + oy, tz + oz), m, subdiv=2, seed=seed + i * 1.9)


def shopfront(col, P, x, y, z, width, height, finish):
    for offset in (-0.5, 0, 0.5):
        box("jamb", col, (0.08, 0.12, height), (x + offset * width, y, z), finish, bevel=0.01)
    for offset in (-0.5, 0.24, 0.5):
        box("rail", col, (width + 0.1, 0.13, 0.08), (x, y, z + offset * height), finish, bevel=0.01)


def add_striped_awning(col, P, center, width, depth, mat_a, mat_b, rot_z=0.0, stripes=5):
    c, s = math.cos(rot_z), math.sin(rot_z)
    sw = width / stripes
    for i in range(stripes):
        lx = -width * 0.5 + (i + 0.5) * sw
        px = center[0] + lx * c
        py = center[1] + lx * s
        fabric = mat_a if i % 2 == 0 else mat_b
        box(f"awn_{i}", col, (sw, depth, 0.10), (px, py, center[2]), fabric, bevel=0.015, rot=(0.42, 0, rot_z))
        # A scalloped hem with a small fold at each stripe boundary.
        verts, faces = [], []
        for j in range(9):
            arc = math.sin(math.pi * j / 8)
            x = sw * (j / 8 - 0.5)
            y = -depth * math.cos(0.42) / 2
            z = -depth * math.sin(0.42) / 2
            verts.extend([(x, y, z + 0.025), (x, y - 0.045 * arc, z - 0.11 - 0.115 * arc)])
            k = 2 * j
            if j:
                faces.append((k - 2, k - 1, k + 1, k))
        mesh = bpy.data.meshes.new("hem")
        mesh.from_pydata(verts, [], faces)
        hem = add_obj(mesh, "hem", col, fabric, (px, py, center[2]), rot=(0, 0, rot_z))
        hem.modifiers.new("Canvas", "SOLIDIFY").thickness = 0.025


def add_lamp_post(col, P, loc, h=3.2):
    x, y, z = loc
    cyl("lamp_base", col, 0.16, 0.11, 0.5, (x, y, z + 0.25), P["iron"], segs=8)
    cyl("lamp_pole", col, 0.06, 0.05, h - 0.7, (x, y, z + 0.5 + (h - 0.7) * 0.5), P["iron"], segs=8)
    globe_mat = make_mat("LC_Lamp_Glow", (1.0, 0.93, 0.76, 1.0), 0.15, 0.0, (1.0, 0.88, 0.62, 1.0), 1.6)
    ico_blob("lamp_globe", col, 0.18, (1, 1, 1.15), (x, y, z + h - 0.1), globe_mat, subdiv=1)


def add_bench(col, P, loc, rot_z=0.0):
    c, s = math.cos(rot_z), math.sin(rot_z)
    def off(lx, ly, lz):
        return (loc[0] + lx * c - ly * s, loc[1] + lx * s + ly * c, loc[2] + lz)
    box("bench_seat", col, (1.55, 0.44, 0.08), off(0, 0, 0.44), P["wood_warm"], bevel=0.02, rot=(0, 0, rot_z))
    box("bench_back", col, (1.55, 0.08, 0.40), off(0, 0.20, 0.72), P["wood_warm"], bevel=0.02, rot=(-0.18, 0, rot_z))
    for lx in (-0.62, 0.62):
        box("bench_leg", col, (0.09, 0.42, 0.44), off(lx, 0, 0.22), P["iron"], bevel=0.01, rot=(0, 0, rot_z))


def dentil_course(col, P, x, y, z, width):
    box("fascia", col, (width, 0.16, 0.14), (x, y, z), P["trim"], bevel=0.015)
    count = round(width / 0.42)
    for i in range(count):
        px = x + width * ((i + 0.5) / count - 0.5)
        box("dentil", col, (0.14, 0.21, 0.15), (px, y, z - 0.14), P["stone_light"], bevel=0)


def build_house_detached(P):
    col = make_collection("house_detached")
    # Cozy lawn plot base
    box("yard", col, (7.4, 7.4, 0.16), (0, 0, 0.08), P["grass_bright"], bevel=0.06)
    box("path", col, (1.5, 2.3, 0.18), (0, -2.55, 0.09), P["gravel"], bevel=0.03)
    # Stone plinth & cream villa walls
    box("plinth", col, (4.8, 4.3, 0.42), (-0.3, 0.4, 0.35), P["stone_base"], bevel=0.05)
    box("walls", col, (4.55, 4.05, 3.25), (-0.3, 0.4, 2.15), P["cream"], bevel=0.07)
    # Cornice belt
    box("cornice", col, (4.82, 4.32, 0.18), (-0.3, 0.4, 3.75), P["trim"], bevel=0.03)
    dentil_course(col, P, -0.3, -1.71, 3.61, 4.72)
    # Terracotta gable roof + chimney + side dormer
    gable_roof("roof", col, 4.65, 4.15, 2.15, (-0.3, 0.4, 3.80), P["roof_terra"], ridge_along_x=True, overhang=0.48)
    box("chimney", col, (0.68, 0.68, 1.9), (1.15, 1.25, 5.15), P["brick"], bevel=0.04)
    box("chim_cap", col, (0.86, 0.86, 0.16), (1.15, 1.25, 6.12), P["stone_light"], bevel=0.03)
    # Dormer
    box("dormer_body", col, (1.35, 1.25, 1.15), (-0.35, -0.78, 4.55), P["ivory"], bevel=0.04)
    gable_roof("dormer_roof", col, 1.4, 1.4, 0.62, (-0.35, -0.78, 5.12), P["roof_terra"], ridge_along_x=False, overhang=0.22)
    add_window(col, P, (-0.35, -1.42, 4.52), 0.0, w=0.72, h=0.76)
    # Front porch, door & windows
    add_door(col, P, (-0.3, -1.65, 0.35), 0.0, canopy_mat=P["roof_verdigris"])
    add_window(col, P, (-1.65, -1.65, 2.25), 0.0, w=0.86, h=1.08, shutters_mat=P["roof_sage"], flower_box=True)
    add_window(col, P, (1.05, -1.65, 2.25), 0.0, w=0.86, h=1.08, shutters_mat=P["roof_sage"], flower_box=True)
    add_window(col, P, (1.98, 0.4, 2.3), math.pi * 0.5, w=0.88, h=1.05, shutters_mat=P["roof_sage"])
    add_window(col, P, (-2.58, 0.4, 2.3), -math.pi * 0.5, w=0.88, h=1.05, shutters_mat=P["roof_sage"])
    # Back window
    add_window(col, P, (-0.3, 2.45, 2.25), math.pi, w=1.05, h=1.08, shutters_mat=P["roof_sage"])
    # Garden tree & low hedges
    add_stylized_tree(col, P, (2.45, -1.25, 0.14), height=4.1, leaf_mat_key="leaf_olive", seed=1.2)
    for hy in (-2.9, -2.1):
        ico_blob("hedge", col, 0.42, (1.4, 1.0, 0.72), (-2.2, hy, 0.42), P["leaf_sage"], subdiv=1, seed=hy)
    return col


def build_house_townhouse(P):
    col = make_collection("house_townhouse")
    box("yard", col, (15.4, 7.4, 0.16), (0, 0, 0.08), P["stone_light"], bevel=0.05)
    # 3 charming staggered European rowhouses (apricot / blush / sky blue!)
    specs = [
        (-4.8, 4.75, 5.2, 6.2, "apricot", "roof_terra", "roof_sage"),
        (0.0, 4.95, 5.5, 7.2, "blush", "roof_slate", "awn_teal"),
        (4.8, 4.75, 5.2, 6.0, "sky_wall", "roof_ochre", "roof_terra"),
    ]
    for idx, (cx, w, d, h, wall_k, roof_k, shut_k) in enumerate(specs):
        box(f"pl_{idx}", col, (w + 0.12, d + 0.12, 0.44), (cx, 0.3, 0.38), P["stone_base"], bevel=0.04)
        box(f"w_{idx}", col, (w, d, h), (cx, 0.3, 0.56 + h * 0.5), P[wall_k], bevel=0.06)
        box(f"c_{idx}", col, (w + 0.25, d + 0.25, 0.20), (cx, 0.3, 0.56 + h), P["trim"], bevel=0.03)
        dentil_course(col, P, cx, 0.22 - d / 2, h + 0.4, w - 0.1)
        gable_roof(f"r_{idx}", col, w, d, 2.0 + (idx % 2) * 0.4, (cx, 0.3, 0.60 + h), P[roof_k], ridge_along_x=True, overhang=0.35)
        box(f"ch_{idx}", col, (0.58, 0.58, 1.8), (cx + 1.1, 1.2, h + 1.6), P["brick"], bevel=0.03)
        # Ground door + 2 floors of shuttered windows!
        add_door(col, P, (cx - 1.1, 0.3 - d * 0.5 - 0.02, 0.35), 0.0, w=0.95, h=1.82, canopy_mat=P[shut_k])
        add_window(col, P, (cx + 1.0, 0.3 - d * 0.5 - 0.02, 1.68), 0.0, w=0.90, h=1.08, shutters_mat=P[shut_k], flower_box=True)
        for fy in (3.65, 5.45):
            if fy < h - 0.15:
                for ox in (-1.2, 1.1):
                    add_window(col, P, (cx + ox, 0.3 - d * 0.5 - 0.02, fy), 0.0, w=0.86, h=1.05, shutters_mat=P[shut_k], flower_box=(fy < 4.0))
                    add_window(col, P, (cx + ox, 0.3 + d * 0.5 + 0.02, fy), math.pi, w=0.86, h=1.05)
        # Small Juliet balcony on center house
        if idx == 1:
            box("balc_slab", col, (2.4, 0.72, 0.14), (cx, 0.3 - d * 0.5 - 0.36, 3.05), P["stone_light"], bevel=0.02)
            front = 0.3 - d / 2 - 0.68
            for i in range(-6, 7):
                box("baluster", col, (0.045, 0.045, 0.65), (cx + i * 0.195, front, 3.44), P["iron"], bevel=0)
            for side in (-1, 1):
                box("return", col, (0.07, 0.69, 0.07), (cx + side * 1.17, front + 0.33, 3.78), P["iron"], bevel=0.01)
            box("handrail", col, (2.44, 0.09, 0.07), (cx, front, 3.78), P["iron"], bevel=0.01)
    # Street planters
    for px in (-6.8, -2.4, 2.4, 6.8):
        box("planter", col, (0.7, 0.7, 0.45), (px, -3.1, 0.38), P["stone_base"], bevel=0.03)
        ico_blob("pl_bush", col, 0.36, (1.1, 1.1, 0.9), (px, -3.1, 0.72), P["leaf_olive"], subdiv=1, seed=px)
    return col


def build_apartment_small(P):
    col = make_collection("apartment_small")
    box("plaza_base", col, (15.4, 15.4, 0.18), (0, 0, 0.09), P["stone_light"], bevel=0.06)
    # Courtyard garden edge
    box("lawn_l", col, (3.2, 6.0, 0.22), (-5.8, -3.8, 0.11), P["grass_bright"], bevel=0.04)
    box("lawn_r", col, (3.2, 6.0, 0.22), (5.8, -3.8, 0.11), P["grass_bright"], bevel=0.04)
    # Ground podium modern-classical stone base
    box("podium", col, (11.6, 9.6, 2.8), (0, 0.6, 1.56), P["stone_base"], bevel=0.09)
    box("podium_trim", col, (12.0, 10.0, 0.28), (0, 0.6, 2.98), P["trim"], bevel=0.04)
    # Main tower 4 floors
    box("body", col, (11.0, 8.8, 10.2), (0, 0.6, 8.15), P["modern_stone"], bevel=0.14)
    # Recessed terracotta penthouse volume + rooftop garden!
    box("roof_slab", col, (11.4, 9.2, 0.38), (0, 0.6, 13.38), P["trim"], bevel=0.05)
    box("penthouse", col, (6.8, 5.4, 2.6), (-1.2, 1.2, 14.85), P["ivory"], bevel=0.10)
    hip_roof("pent_roof", col, 7.0, 5.6, 1.55, (-1.2, 1.2, 16.15), P["roof_verdigris"], inset_ratio=0.32, overhang=0.38)
    # Rooftop garden trees & beds
    box("rg_bed", col, (3.2, 4.2, 0.35), (3.5, 0.6, 13.7), P["grass"], bevel=0.03)
    add_stylized_tree(col, P, (3.6, 0.8, 13.8), height=3.1, leaf_mat_key="leaf_olive", seed=3.1)
    add_stylized_tree(col, P, (3.2, -1.2, 13.8), height=2.5, leaf_mat_key="leaf_blossom", seed=5.5)
    # Lobby entrance
    add_door(col, P, (0, -4.22, 0.16), 0.0, w=2.2, h=2.3, canopy_mat=P["roof_verdigris"])
    # Repeating balconies & warm glass windows on front & back
    for floor_i, z in enumerate((4.6, 7.2, 9.8, 12.1)):
        for ox in (-3.6, 0.0, 3.6):
            add_window(col, P, (ox, -3.82, z), 0.0, w=1.65, h=1.45)
            add_window(col, P, (ox, 5.02, z), math.pi, w=1.65, h=1.45)
            if floor_i % 2 == 0 or ox != 0:
                box("balc", col, (2.35, 1.05, 0.16), (ox, -4.25, z - 0.82), P["stone_light"], bevel=0.03)
                box("balc_r", col, (2.35, 0.09, 0.72), (ox, -4.72, z - 0.38), P["iron"], bevel=0.01)
                if (floor_i + int(ox)) % 2 == 0:
                    ico_blob("bplant", col, 0.28, (1.0, 0.9, 0.85), (ox - 0.7, -4.45, z - 0.55), P["leaf_olive"], subdiv=1, seed=z + ox)
    # Side windows
    for z in (4.6, 7.2, 9.8, 12.1):
        for oy in (-1.6, 2.2):
            add_window(col, P, (5.52, oy, z), math.pi * 0.5, w=1.5, h=1.35)
            add_window(col, P, (-5.52, oy, z), -math.pi * 0.5, w=1.5, h=1.35)
    # Corner trees
    add_stylized_tree(col, P, (-5.9, -4.8, 0.2), height=4.4, leaf_mat_key="leaf_olive", seed=7.2)
    add_stylized_tree(col, P, (5.9, -4.8, 0.2), height=4.0, leaf_mat_key="leaf_blossom", seed=9.1)
    return col


def build_shop_convenience(P):
    col = make_collection("shop_convenience")
    box("lot", col, (7.4, 7.4, 0.16), (0, 0, 0.08), P["stone_light"], bevel=0.05)
    box("walls", col, (5.6, 4.9, 3.6), (0, 0.55, 1.95), P["sky_wall"], bevel=0.08)
    box("parapet", col, (5.95, 5.25, 0.45), (0, 0.55, 3.92), P["trim"], bevel=0.04)
    box("roof_top", col, (5.4, 4.7, 0.20), (0, 0.55, 3.78), P["roof_slate"], bevel=0.02)
    # Signboard band
    box("sign", col, (4.8, 0.28, 0.68), (0, -2.02, 3.25), P["awn_amber"], bevel=0.03)
    box("sign_trim", col, (4.3, 0.12, 0.34), (0, -2.14, 3.25), P["awn_cream"], bevel=0.02)
    # Striped awning overhanging front storefront
    add_striped_awning(col, P, (0, -2.35, 2.55), 5.3, 1.15, P["awn_red"], P["awn_cream"], stripes=7)
    # Large corner glass storefront windows + door
    box("store_win_l", col, (1.95, 0.14, 1.85), (-1.55, -1.92, 1.15), P["glass"], bevel=0.02)
    box("store_win_r", col, (1.35, 0.14, 1.85), (1.75, -1.92, 1.15), P["glass"], bevel=0.02)
    shopfront(col, P, -1.55, -2.0, 1.15, 1.95, 1.85, P["trim"])
    shopfront(col, P, 1.75, -2.0, 1.15, 1.35, 1.85, P["trim"])
    add_door(col, P, (0.28, -1.92, 0.15), 0.0, w=1.08, h=2.05)
    # Little side crates / goods rack
    box("crate_1", col, (0.95, 0.58, 0.58), (-2.1, -2.6, 0.44), P["wood_warm"], bevel=0.03)
    box("crate_2", col, (0.72, 0.52, 0.42), (-2.1, -2.6, 0.92), P["awn_amber"], bevel=0.02)
    # Small roof AC unit
    box("ac_unit", col, (1.15, 0.85, 0.65), (1.4, 1.2, 4.22), P["modern_stone"], bevel=0.03)
    # Planter
    box("pl_b", col, (0.7, 0.7, 0.44), (2.4, -2.6, 0.38), P["stone_base"], bevel=0.03)
    ico_blob("pl_t", col, 0.38, (1, 1, 1.05), (2.4, -2.6, 0.85), P["leaf_olive"], subdiv=1, seed=2.2)
    return col


def parasol(col, P, x, y, floor, color):
    cyl("mast", col, 0.035, 0.035, 2.05, (x, y, floor + 1.78), P["wood_warm"], segs=8)
    cyl("finial", col, 0.09, 0.04, 0.14, (x, y, floor + 2.82), P["brass"], segs=8)
    # A shallow bend in each panel and a scalloped hem, closed underneath.
    for i in range(10):
        a, b = i * math.tau / 10, (i + 1) * math.tau / 10
        def point(angle, r, z):
            return (r * math.cos(angle), r * math.sin(angle), z)
        verts = [(0, 0, 2.8), point(a, .72, 2.61), point(b, .72, 2.61),
                 point(a, 1.12, 2.35), point(b, 1.12, 2.35),
                 point(a, 1.12, 2.23), point(b, 1.12, 2.23),
                 point((a + b) / 2, 1.12 * math.cos(math.pi / 10), 2.16),
                 (0, 0, 2.71)]
        faces = [(0, 1, 2), (1, 3, 4, 2), (3, 5, 7, 6, 4), (8, 4, 3)]
        mesh = bpy.data.meshes.new("canvas")
        mesh.from_pydata(verts, [], faces)
        add_obj(mesh, "panel", col, P[color if i % 2 else "awn_cream"], (x, y, floor))


def bistro_set(col, P, x, y, floor, umbrella=None):
    cyl("foot", col, .29, .19, .06, (x, y, floor + .03), P["iron"])
    cyl("stem", col, .065, .05, .68, (x, y, floor + .38), P["iron"], segs=8)
    cyl("table", col, .55, .55, .08, (x, y, floor + .75), P["awn_cream"], segs=16)
    if umbrella:
        parasol(col, P, x, y, floor, umbrella)
    else:
        cyl("vase", col, .09, .05, .19, (x, y, floor + .885), P["awn_teal"])
        ico_blob("bouquet", col, .13, (1, 1, .9), (x, y, floor + 1.04), P["flower_pink"], subdiv=1)
    for side in (-1, 1):
        cx = x + side * .86
        box("seat", col, (.44, .45, .06), (cx, y, floor + .45), P["wood_warm"], bevel=.025)
        for dy in (-.18, .18):
            for dx, h in [(-.17, .43), (.17, .9)]:
                box("frame", col, (.04, .04, h), (cx + side * dx, y + dy, floor + h / 2),
                    P["iron"], bevel=0)
        for z in (.68, .83):
            box("slat", col, (.055, .47, .11), (cx + side * .19, y, floor + z),
                P["wood_warm"], bevel=.012)
        cyl("saucer", col, .12, .14, .02, (x + side * .33, y, floor + .8), P["wood"])
        cyl("cup", col, .065, .085, .12, (x + side * .33, y, floor + .87), P["trim"])
        cyl("coffee", col, .069, .069, .006, (x + side * .33, y, floor + .93), P["wood"])


def build_shop_cafe(P):
    col = make_collection("shop_cafe")
    box("lot", col, (15.4, 7.4, 0.16), (0, 0, 0.08), P["gravel"], bevel=0.05)
    # Warm stone terrace patio on east half
    box("terrace", col, (6.2, 5.8, 0.22), (4.0, -0.3, 0.15), P["stone_light"], bevel=0.04)
    # Corner bistro building (west half)
    box("walls", col, (8.0, 5.4, 5.6), (-3.1, 0.45, 2.95), P["ivory"], bevel=0.10)
    box("belt", col, (8.3, 5.7, 0.24), (-3.1, 0.45, 3.35), P["trim"], bevel=0.03)
    hip_roof("roof", col, 8.2, 5.6, 2.25, (-3.1, 0.45, 5.75), P["roof_verdigris"], inset_ratio=0.35, overhang=0.45)
    dentil_course(col, P, -3.1, -2.32, 5.65, 8.15)
    box("chimney", col, (0.65, 0.65, 2.4), (-5.8, 1.4, 7.65), P["brick"], bevel=0.03)
    box("cap", col, (0.81, 0.81, 0.15), (-5.8, 1.4, 8.9), P["stone_light"], bevel=0.02)
    # Café striped teal/cream awning + windows
    add_striped_awning(col, P, (-3.1, -2.72, 2.75), 7.6, 1.25, P["awn_teal"], P["awn_cream"], stripes=9)
    add_door(col, P, (-3.1, -2.26, 0.15), 0.0, w=1.25, h=2.12)
    for wx in (-5.5, -0.7):
        box("cafe_win", col, (1.85, 0.16, 1.72), (wx, -2.26, 1.45), P["glass"], bevel=0.02)
        shopfront(col, P, wx, -2.35, 1.45, 1.85, 1.72, P["awn_teal"])
    # Upper terrace windows with flower boxes
    for wx in (-5.4, -3.1, -0.8):
        add_window(col, P, (wx, -2.26, 4.55), 0.0, w=0.95, h=1.18, shutters_mat=P["awn_teal"], flower_box=True)
    for x, y, color in [(2.45, -1.15, "awn_teal"), (5.55, -1.15, "awn_amber"), (3.55, 1.20, "awn_teal")]:
        bistro_set(col, P, x, y, 0.26, color)
    for x in (2.35, 5.65):
        planter(col, P, x, -2.78, 0.26, 2.3, flowers=True)
    # Keep the terrace entrance clear between the planters.
    box("step", col, (1.35, 0.38, 0.06), (4, -3.39, 0.19), P["stone_light"], bevel=0.015)
    # Blossom tree accent
    add_stylized_tree(col, P, (6.15, 1.7, 0.15), height=4.0, leaf_mat_key="leaf_blossom", seed=4.2)
    return col


def build_work_workshop(P):
    col = make_collection("work_workshop")
    box("lot", col, (15.4, 7.4, 0.16), (0, 0, 0.08), P["stone_light"], bevel=0.05)
    # Warm artisan brick body
    box("main", col, (10.2, 5.2, 4.4), (-1.8, 0.4, 2.35), P["brick"], bevel=0.08)
    box("plinth", col, (10.5, 5.5, 0.55), (-1.8, 0.4, 0.42), P["stone_base"], bevel=0.04)
    # Sawtooth sunlit skylight roofs (iconic creative studio silhouette!)
    for i in range(3):
        rx = -5.1 + i * 3.3
        gable_roof(f"saw_{i}", col, 3.35, 5.4, 1.65, (rx, 0.4, 4.55), P["roof_slate"], ridge_along_x=False, overhang=0.18)
        box(f"sky_{i}", col, (0.14, 4.6, 1.1), (rx - 1.55, 0.4, 5.05), P["glass_modern"], bevel=0.01, rot=(0, -0.45, 0))
    # Tall chimney / vent
    cyl("stack", col, 0.38, 0.28, 3.6, (-6.2, 1.9, 6.2), P["iron"], segs=10)
    # Big arched/framed studio windows + workshop cargo door
    for wx in (-5.0, -2.5, 0.0):
        box("w_frame", col, (1.75, 0.18, 2.15), (wx, -2.22, 2.25), P["trim"], bevel=0.03)
        box("w_pane", col, (1.52, 0.10, 1.92), (wx, -2.28, 2.25), P["glass_modern"], bevel=0.0)
    box("big_door", col, (2.25, 0.20, 2.65), (2.2, -2.22, 1.48), P["wood_warm"], bevel=0.03)
    # Side yard with timber crates & loading table
    box("yard_pad", col, (3.6, 4.6, 0.20), (5.5, 0.4, 0.16), P["gravel"], bevel=0.03)
    box("crate_a", col, (1.2, 1.2, 1.0), (5.1, 0.2, 0.72), P["wood_warm"], bevel=0.03)
    box("crate_b", col, (1.0, 1.0, 0.85), (5.9, -0.6, 0.65), P["apricot"], bevel=0.03)
    box("crate_c", col, (0.9, 0.9, 0.78), (5.2, 0.2, 1.60), P["wood"], bevel=0.03)
    add_stylized_tree(col, P, (6.5, 2.1, 0.16), height=3.8, leaf_mat_key="leaf_gold", seed=8.8)
    return col


def planter(col, P, x, y, floor, width, flowers=False):
    box("planter", col, (width, 0.62, 0.45), (x, y, floor + 0.22), P["stone_base"], bevel=0.04)
    box("lip", col, (width + 0.08, 0.68, 0.09), (x, y, floor + 0.45), P["trim"], bevel=0.02)
    count = max(2, round(width / 0.55))
    for i in range(count):
        px = x + width * ((i + 0.5) / count - 0.5)
        z = floor + 0.59 + 0.07 * math.sin(i * 2 + x)
        ico_blob("hedge", col, 0.4, (1.18, 0.88, 0.85), (px, y, z),
                 P["leaf_sage" if i % 3 == 1 else "leaf_olive"], seed=i + x)
        if flowers:
            ico_blob("bloom", col, 0.14, (1.2, 1, 1), (px, y - 0.26, z + 0.2),
                     P["flower_pink" if i % 2 else "flower_gold"], subdiv=1)


def glazed_entry(col, P, y, floor, width, depth, finish):
    # y is the outside face of the lobby glazing.
    for x in (-1.04, 0, 1.04):
        box("door_stile", col, (0.09, 0.12, 2.55), (x, y, floor + 1.27), P["iron"], bevel=0.01)
    box("transom", col, (width, 0.12, 0.12), (0, y, floor + 2.52), P["iron"], bevel=0.01)
    for side in (-1, 1):
        box("pull", col, (0.05, 0.15, 0.65), (side * 0.16, y - 0.06, floor + 1.1), P["brass"], bevel=0.01)
        cyl("support", col, 0.10, 0.075, 2.9, (side * (width / 2 - 0.25), y - depth + 0.22, floor + 1.45), P["iron"])
    box("portico", col, (width, depth + 0.3, 0.2), (0, y - depth / 2 + 0.15, floor + 2.95), P[finish])
    box("fascia", col, (width - 0.1, 0.08, 0.06), (0, y - depth, floor + 2.92), P["brass"], bevel=0.01)


def build_work_office(P):
    col = make_collection("work_office")
    box("plaza", col, (15.4, 15.4, 0.18), (0, 0, 0.09), P["stone_light"], bevel=0.06)
    # Modern-classical stepped limestone & teal-glass office
    box("base_lobby", col, (12.0, 10.6, 3.6), (0, 0.4, 1.95), P["stone_base"], bevel=0.10)
    box("colonnade_glass", col, (10.6, 10.82, 2.8), (0, 0.4, 1.57), P["glass_modern"], bevel=0.02)
    # Corner stone pilasters giving classical poise!
    for sx in (-5.4, -2.7, 2.7, 5.4):
        box("pil", col, (0.68, 0.72, 3.45), (sx, -4.86, 1.85), P["ivory"], bevel=0.04)
    glazed_entry(col, P, -5.01, 0.18, 4.2, 1.65, "roof_slate")
    for side in (-1, 1):
        for x in (-4.9, -2.45, 0, 2.45, 4.9):
            box("fin", col, (0.19, 0.36, 10.1), (x, 0.4 + side * 4.93, 9.5), P["ivory"], bevel=0.02)
        for y in (-3.7, -1.65, 0.4, 2.45, 4.5):
            box("fin", col, (0.36, 0.19, 10.1), (side * 5.73, y, 9.5), P["ivory"], bevel=0.02)
        planter(col, P, side * 2.65, -4.09, 14.91, 5.15)
        for x in (-3.4, -1, 1.4):
            box("lantern", col, (0.14, 0.2, 2.8), (x, 0.9 + side * 3.22, 17.2), P["brass"], bevel=0.01)
    # Mid tower
    box("mid_body", col, (11.2, 9.6, 10.8), (0, 0.4, 9.1), P["modern_stone"], bevel=0.14)
    for z in (5.6, 8.2, 10.8, 13.4):
        box(f"band_{z}", col, (11.5, 9.9, 0.30), (0, 0.4, z - 1.1), P["trim"], bevel=0.03)
        box(f"glf_{z}", col, (9.8, 0.16, 1.55), (0, -4.42, z), P["glass_modern"], bevel=0.0)
        box(f"glb_{z}", col, (9.8, 0.16, 1.55), (0, 5.22, z), P["glass_modern"], bevel=0.0)
        box(f"gll_{z}", col, (0.16, 8.2, 1.55), (-5.62, 0.4, z), P["glass_modern"], bevel=0.0)
        box(f"glr_{z}", col, (0.16, 8.2, 1.55), (5.62, 0.4, z), P["glass_modern"], bevel=0.0)
    # Upper stepped crown + rooftop garden terrace
    box("crown_deck", col, (11.8, 10.2, 0.42), (0, 0.4, 14.7), P["trim"], bevel=0.05)
    box("top_core", col, (7.6, 6.2, 4.4), (-1.0, 0.9, 17.0), P["ivory"], bevel=0.12)
    box("top_gl", col, (6.4, 6.45, 2.6), (-1.0, 0.9, 17.2), P["glass_modern"], bevel=0.02)
    hip_roof("spire_cap", col, 7.8, 6.4, 2.1, (-1.0, 0.9, 19.2), P["roof_slate"], inset_ratio=0.45, overhang=0.35)
    # Terrace greenery
    add_stylized_tree(col, P, (3.8, -1.2, 14.9), height=2.9, leaf_mat_key="leaf_olive", seed=2.4)
    add_stylized_tree(col, P, (3.8, 1.8, 14.9), height=2.5, leaf_mat_key="leaf_gold", seed=4.9)
    # Front plaza trees
    add_stylized_tree(col, P, (-5.8, -6.0, 0.18), height=4.4, leaf_mat_key="leaf_olive", seed=1.1)
    add_stylized_tree(col, P, (5.8, -6.0, 0.18), height=4.4, leaf_mat_key="leaf_olive", seed=3.7)
    add_bench(col, P, (-2.6, -6.2, 0.18), 0.0)
    add_bench(col, P, (2.6, -6.2, 0.18), 0.0)
    return col


def build_park_small(P):
    col = make_collection("park_small")
    box("lawn", col, (15.4, 15.4, 0.20), (0, 0, 0.10), P["grass_bright"], bevel=0.12)
    # Cross gravel walkways meeting around a gentle pond!
    box("path_ns", col, (2.1, 15.0, 0.23), (0, 0, 0.115), P["gravel"], bevel=0.03)
    box("path_ew", col, (15.0, 2.1, 0.23), (0, 0, 0.115), P["gravel"], bevel=0.03)
    cyl("hub_pad", col, 3.8, 3.8, 0.24, (0, 0, 0.12), P["gravel"], segs=20)
    # Pond on NE quadrant
    cyl("pond_rim", col, 3.2, 3.2, 0.34, (3.4, 3.2, 0.17), P["stone_light"], segs=18)
    cyl("pond_water", col, 2.85, 2.85, 0.30, (3.4, 3.2, 0.20), P["water"], segs=18)
    # Lush varied trees framing the park!
    add_stylized_tree(col, P, (-4.4, 4.2, 0.18), height=6.4, leaf_mat_key="leaf_olive", seed=1.3)
    add_stylized_tree(col, P, (-5.2, -3.4, 0.18), height=5.1, leaf_mat_key="leaf_blossom", seed=2.9)
    add_stylized_tree(col, P, (4.8, -4.4, 0.18), height=5.8, leaf_mat_key="leaf_gold", seed=4.1)
    add_stylized_tree(col, P, (-2.6, 5.4, 0.18), height=4.4, leaf_mat_key="leaf_sage", seed=6.7)
    # Flower beds
    for fx, fy, mk in [(-3.0, -4.8, "flower_pink"), (3.2, -2.5, "flower_gold"), (-5.2, 1.8, "flower_lav")]:
        ico_blob("fbed", col, 0.85, (1.5, 0.9, 0.35), (fx, fy, 0.30), P[mk], subdiv=1, seed=fx)
    # Benches & lamp
    add_bench(col, P, (-1.8, -2.0, 0.22), 0.78)
    add_bench(col, P, (1.8, -2.0, 0.22), -0.78)
    add_lamp_post(col, P, (-2.3, 2.3, 0.22), h=3.4)
    add_lamp_post(col, P, (2.3, -2.3, 0.22), h=3.4)
    return col


def build_plaza_fountain(P):
    col = make_collection("plaza_fountain")
    box("base_stone", col, (15.4, 15.4, 0.22), (0, 0, 0.11), P["stone_light"], bevel=0.06)
    # Concentric decorative stone ring & lawn corners
    cyl("inner_ring", col, 5.2, 5.2, 0.26, (0, 0, 0.13), P["gravel"], segs=24)
    cyl("outer_ring", col, 3.3, 3.3, 0.30, (0, 0, 0.15), P["ivory"], segs=20)
    # Octagonal classic fountain centerpiece
    cyl("basin_wall", col, 2.65, 2.75, 0.78, (0, 0, 0.62), P["stone_light"], segs=12)
    cyl("basin_water", col, 2.35, 2.35, 0.68, (0, 0, 0.64), P["water"], segs=12)
    cyl("pedestal", col, 0.62, 0.40, 1.85, (0, 0, 1.55), P["ivory"], segs=12)
    cyl("bowl", col, 0.48, 1.15, 0.42, (0, 0, 2.35), P["ivory"], segs=12)
    cyl("bowl_water", col, 0.98, 0.98, 0.16, (0, 0, 2.52), P["water"], segs=12)
    cyl("finial", col, 0.28, 0.08, 0.95, (0, 0, 2.95), P["brass"], segs=10)
    # Four corner clipped garden beds + blossom/olive trees + classic lamps & benches!
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("bed", col, (3.2, 3.2, 0.36), (sx * 5.4, sy * 5.4, 0.28), P["stone_base"], bevel=0.04)
            box("bed_g", col, (2.7, 2.7, 0.38), (sx * 5.4, sy * 5.4, 0.30), P["grass_bright"], bevel=0.03)
            add_stylized_tree(col, P, (sx * 5.4, sy * 5.4, 0.36), height=4.5, leaf_mat_key="leaf_blossom" if sx * sy > 0 else "leaf_olive", seed=sx * 3 + sy)
            add_lamp_post(col, P, (sx * 3.4, sy * 3.4, 0.22), h=3.6)
    add_bench(col, P, (0, -4.4, 0.22), 0.0)
    add_bench(col, P, (0, 4.4, 0.22), math.pi)
    add_bench(col, P, (-4.4, 0, 0.22), -math.pi * 0.5)
    add_bench(col, P, (4.4, 0, 0.22), math.pi * 0.5)
    return col


def build_tree_asset(P, name, leaf_key, height=5.8, seed=1.0):
    col = make_collection(name)
    add_stylized_tree(col, P, (0, 0, 0), height=height, leaf_mat_key=leaf_key, seed=seed)
    return col


def build_decor_tree_cluster(P):
    col = make_collection("decor_tree")
    box("tuft", col, (6.2, 6.2, 0.08), (0, 0, 0.04), P["grass_bright"], bevel=0.04)
    add_stylized_tree(col, P, (-1.1, 0.7, 0.04), height=5.0, leaf_mat_key="leaf_olive", seed=2.0)
    add_stylized_tree(col, P, (1.4, -0.8, 0.04), height=4.1, leaf_mat_key="leaf_blossom", seed=5.0)
    ico_blob("bush", col, 0.65, (1.2, 1.0, 0.75), (-0.4, -1.6, 0.45), P["leaf_sage"], subdiv=1, seed=8.1)
    return col


def batch_static_meshes(objects):
    """Bake bevels and transforms by material for export only. Keep source parts editable."""
    groups = {}
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        assert obj.type == 'MESH' and len(obj.data.materials) == 1
        mat = obj.data.materials[0]
        if mat not in groups:
            groups[mat] = bmesh.new()
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        mesh.transform(evaluated.matrix_world)
        groups[mat].from_mesh(mesh)
        evaluated.to_mesh_clear()
    for mat, bm in groups.items():
        mesh = bpy.data.meshes.new(mat.name)
        bm.to_mesh(mesh)
        bm.free()
        yield add_obj(mesh, mat.name, bpy.context.scene.collection, mat)


def export_collection_glb(col, filename):
    objs = list(col.objects)
    if not objs:
        return os.path.join(OUT_MODELS, filename)
    out_path = os.path.join(OUT_MODELS, filename)
    bpy.ops.object.select_all(action='DESELECT')
    batches = []
    try:
        if col.name in BATCHED_MODELS:
            batches.extend(batch_static_meshes(objs))
        export_selected(batches or objs, out_path)
    finally:
        for obj in batches:
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.meshes.remove(mesh)
    return out_path


def export_selected(objs, out_path):
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        use_selection=True,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
    )


def render_contact_sheet(collections):
    # Temporarily lay out collections on a clean presentation stage to inspect all silhouettes!
    offsets = [
        (-28, 12, "house_detached"),
        (-13, 12, "house_townhouse"),
        (6, 12, "apartment_small"),
        (23, 12, "shop_convenience"),
        (-24, -4, "shop_cafe"),
        (-5, -4, "work_workshop"),
        (16, -4, "work_office"),
        (-18, -24, "park_small"),
        (2, -24, "plaza_fountain"),
        (19, -24, "decor_tree"),
    ]
    orig_locs = {}
    cmap = {c.name: c for c in collections}
    for ox, oy, cname in offsets:
        c = cmap.get(cname)
        if not c:
            continue
        for o in c.objects:
            orig_locs[o] = o.location.copy()
            o.location = (o.location.x + ox, o.location.y + oy, o.location.z)

    # Studio backdrop floor + warm sun key
    stage_col = make_collection("_stage")
    box("_floor", stage_col, (100, 80, 0.2), (0, -4, -0.1), make_mat("_StageGrass", (0.55, 0.72, 0.44, 1.0), 0.9), bevel=0.0)
    sun_data = bpy.data.lights.new("Sun", type='SUN')
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.94, 0.82)
    sun_obj = bpy.data.objects.new("Sun", sun_data)
    sun_obj.rotation_euler = (0.78, 0.25, 0.65)
    stage_col.objects.link(sun_obj)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 36
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    cam_obj.location = (0, -68, 42)
    direction = Vector((0, -4, 3)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    stage_col.objects.link(cam_obj)

    scene = bpy.context.scene
    scene.camera = cam_obj
    scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.62, 0.80, 0.94, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.filepath = OUT_PREVIEW
    win = bpy.context.window_manager.windows[0] if bpy.context.window_manager.windows else None
    if win:
        with bpy.context.temp_override(window=win, screen=win.screen, scene=scene):
            bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(write_still=True)

    # Restore exact origins and delete stage before saving .blend
    for o, loc in orig_locs.items():
        o.location = loc
    for o in list(stage_col.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(stage_col)


def run():
    clear_scene()
    P = init_palette()
    cols = [
        build_house_detached(P),
        build_house_townhouse(P),
        build_apartment_small(P),
        build_shop_convenience(P),
        build_shop_cafe(P),
        build_work_workshop(P),
        build_work_office(P),
        build_park_small(P),
        build_plaza_fountain(P),
        build_decor_tree_cluster(P),
        build_tree_asset(P, "tree_olive", "leaf_olive", height=5.8, seed=1.5),
        build_tree_asset(P, "tree_blossom", "leaf_blossom", height=5.2, seed=4.2),
        build_tree_asset(P, "tree_gold", "leaf_gold", height=5.4, seed=7.7),
    ]
    exported = []
    for c in cols:
        p = export_collection_glb(c, f"{c.name}.glb")
        exported.append((c.name, os.path.getsize(p)))

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, copy=True)
    render_contact_sheet(cols)
    return exported


if __name__ == "__main__":
    out = run()
    print("EXPORTED:", out)
