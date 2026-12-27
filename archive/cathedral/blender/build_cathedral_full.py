"""
Ember City Phase 2 — Full Monumental Cathedral of Sacred Light Generator (Blender 5.3.1).
Exports:
  1. blender/ember_city_cathedral_v2.blend
  2. public/models/cathedral_full.glb  (Interior + Exterior + Forecourt Plaza!)
  3. public/models/cathedral_meta.json (SSOT coordinates for pews, candles, NPCs, physics!)
  4. Also updates public/models/gothic_cathedral.glb (Phase 1 distant apartment window landmark!)
     using a lightweight exterior-only silhouette matching the exact same twin-tower design!

Coordinate Convention:
  Blender X = Three.js X
  Blender Z = Three.js Y (up)
  Blender Y = -Three.js Z (West Facade at Y=-24 -> Three.js Z=+24; Apse at Y=+58 -> Three.js Z=-58)
"""
import importlib
import json
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = r"E:\01_游戏娱乐\Three\ember-city\blender\scripts"
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import cathedral_lib as cl
importlib.reload(cl)

OUT_BLEND = r"E:\01_游戏娱乐\Three\ember-city\blender\ember_city_cathedral_v2.blend"
OUT_GLB = r"E:\01_游戏娱乐\Three\ember-city\public\models\cathedral_full.glb"
OUT_META = r"E:\01_游戏娱乐\Three\ember-city\public\models\cathedral_meta.json"
OUT_DISTANT_GLB = r"E:\01_游戏娱乐\Three\ember-city\public\models\gothic_cathedral.glb"
SCREEN_DIR = r"E:\01_游戏娱乐\Three\ember-city\tests\screenshots"
os.makedirs(SCREEN_DIR, exist_ok=True)


def b2t(bx, by, bz):
    """Convert Blender (X, Y, Z-up) -> Three.js (X, Y-up, Z)."""
    return [round(float(bx), 3), round(float(bz), 3), round(float(-by), 3)]


def add_sculpted_statue_figure(b, cx, cy, z_floor, scale, rot_z, m_stone, m_ivory, m_gold):
    """Stylized robed cathedral saint/watcher statue on carved octagonal pedestal (Gallery of Kings / Nave)."""
    s = scale
    # Pedestal
    b.add_cylinder((cx, cy, z_floor), (cx, cy, z_floor + 0.35 * s), 0.56 * s, 0.50 * s, 8, m_stone, smooth=False)
    b.add_cylinder((cx, cy, z_floor + 0.35 * s), (cx, cy, z_floor + 1.05 * s), 0.42 * s, 0.38 * s, 8, m_ivory, smooth=False)
    b.add_cylinder((cx, cy, z_floor + 1.05 * s), (cx, cy, z_floor + 1.15 * s), 0.48 * s, 0.46 * s, 8, m_gold, smooth=False)
    zb = z_floor + 1.15 * s
    # Draped pleated robe loft
    rings = []
    for rz, rx, ry in [(0.0, 0.34, 0.28), (0.6, 0.29, 0.24), (1.25, 0.23, 0.19), (1.75, 0.30, 0.21), (2.02, 0.14, 0.14)]:
        ring = []
        for i in range(10):
            a = (i / 10.0) * math.tau + rot_z
            f = 1.0 + 0.08 * math.cos((a - rot_z) * 5)
            ring.append(Vector((cx + math.cos(a) * rx * f * s, cy + math.sin(a) * ry * f * s, zb + rz * s)))
        rings.append(ring)
    b.add_loft(rings, m_ivory, smooth=False)
    # Head + hood halo
    b.add_sphere((cx, cy, zb + 2.26 * s), 0.18 * s, m_ivory, sx=0.92, sy=0.95, sz=1.1, segs=10, rings=8, smooth=True)
    hc = Vector((cx, cy, zb + 2.28 * s))
    n = Vector((math.cos(rot_z + math.pi * 0.5), math.sin(rot_z + math.pi * 0.5), 0))
    b.add_disc(hc - n * (0.14 * s), n, 0.30 * s, 0.03 * s, 12, m_gold, smooth=False)


def add_twin_west_tower(b, side, y_front, z_base, m_ext, m_ivory, m_gold, m_roof, m_glow, m_glass_rose):
    """
    Notre-Dame de Paris inspired soaring twin bell tower (68m tall above plaza!):
    - Solid stepped corner buttresses rising full height with Gothic pinnacles
    - Twin ultra-tall recessed pointed belfry louver lancets
    - Openwork crown balustrade + subtle warm architectural uplight accents
    """
    tx = side * 12.6
    ty = y_front + 5.2
    tw = 10.2
    td = 10.4
    # Lower tower mass (rising behind West portal bays to z = 24m)
    b.add_box((tx, ty, z_base + 12.0), (tw, td, 24.0), m_ext)
    # Mid tower tier (flanking West Rose Window, z = 24..41m)
    b.add_box((tx, ty, z_base + 32.5), (tw * 0.96, td * 0.96, 17.0), m_ext)
    # Tall belfry tier (z = 41..61m)
    b.add_box((tx, ty, z_base + 51.0), (tw * 0.92, td * 0.92, 20.0), m_ext)

    # Stepped classical cornices dividing the golden-ratio facade bands!
    for cz, pad in [(15.2, 0.55), (24.0, 0.62), (31.5, 0.45), (41.0, 0.68), (58.8, 0.58), (61.2, 0.78)]:
        b.add_box((tx, ty, z_base + cz), (tw + pad * 2, td + pad * 2, 1.05), m_ivory)
        b.add_box((tx, ty, z_base + cz - 0.55), (tw + pad * 1.4, td + pad * 1.4, 0.22), m_gold)

    # 4 Deeply Modeled Corner Buttress Piers & Crown Turret Pinnacles
    for cx_o in (-tw * 0.48, tw * 0.48):
        for cy_o in (-td * 0.48, td * 0.48):
            bx, by = tx + cx_o, ty + cy_o
            b.add_box((bx, by, z_base + 12.0), (2.35, 2.35, 24.0), m_ivory)
            b.add_box((bx, by, z_base + 32.5), (2.05, 2.05, 17.0), m_ivory)
            b.add_box((bx, by, z_base + 51.0), (1.78, 1.78, 20.0), m_ivory)
            # Crown gothic pinnacle turret reaching z=68.5m!
            b.add_cylinder((bx, by, z_base + 61.2), (bx, by, z_base + 63.6), 1.05, 0.85, 8, m_ivory, smooth=False)
            b.add_cylinder((bx, by, z_base + 63.6), (bx, by, z_base + 68.8), 0.88, 0.08, 8, m_gold, smooth=False)

    # Soaring Paired Pointed Belfry Louver Lancets on ALL 4 faces (for 360-degree silhouette!)
    for f_axis in [(0, -1), (0, 1), (-1, 0), (1, 0)]:
        fn = Vector((f_axis[0], f_axis[1], 0))
        fu = Vector((-f_axis[1], f_axis[0], 0))
        face_dist = (td * 0.46) if abs(f_axis[1]) > 0 else (tw * 0.46)
        fc = Vector((tx, ty, z_base + 49.5)) + fn * (face_dist + 0.08)
        for ox in (-1.95, 1.95):
            wc = fc + fu * ox
            # Dark recessed louver backing + warm inner bell lantern gleam
            b.add_box(wc - fn * 0.14, (abs(fu.x)*2.45 + abs(fn.x)*0.3, abs(fu.y)*2.45 + abs(fn.y)*0.3, 12.2), m_roof)
            b.add_box(wc - fn * 0.06 - Vector((0, 0, 1.2)),
                      (abs(fu.x)*1.3 + abs(fn.x)*0.15, abs(fu.y)*1.3 + abs(fn.y)*0.15, 7.2), m_glow)
            # Louver slats
            for lz in range(9):
                sp = wc + Vector((0, 0, -4.6 + lz * 1.15))
                b.add_box(sp + fn * 0.04, (abs(fu.x)*2.2 + abs(fn.x)*0.22, abs(fu.y)*2.2 + abs(fn.y)*0.22, 0.24), m_ext)
            # Pointed hood molding
            pts = cl.gothic_arch_curve(wc - fu * 1.28 + fn * 0.22, wc + fu * 1.28 + fn * 0.22,
                                       z_base + 54.0, z_base + 57.6, steps=8)
            b.add_swept_tube(pts, 0.26, 6, m_ivory, smooth=False)
            for s in (-1, 1):
                jp = wc + fu * (s * 1.28) + fn * 0.22
                b.add_cylinder((jp.x, jp.y, z_base + 43.0), (jp.x, jp.y, z_base + 54.0), 0.26, 0.24, 6, m_ivory)

    # Mid-tier twin narrow arched lancet windows facing plaza (matching Notre-Dame Ref 2!)
    for ox in (-1.75, 1.75):
        wc = Vector((tx + ox, y_front - 0.15, z_base + 27.6))
        cl.add_pointed_lancet_window(b, wc, (0, -1, 0), 2.35, 6.2, m_ivory, m_gold, m_glass_rose, mullions=1, with_rosette=False, depth=0.4)
        # Small upper trefoil blind oculus
        b.add_disc((tx + ox, y_front - 0.18, z_base + 36.2), (0, -1, 0), 1.15, 0.35, 12, m_ivory)
        b.add_disc((tx + ox, y_front - 0.32, z_base + 36.2), (0, -1, 0), 0.80, 0.12, 12, m_glow)

    # Tower crown flat stone roof + delicate corner gilded ridge finials
    b.add_box((tx, ty, z_base + 61.8), (tw * 0.82, td * 0.82, 1.4), m_roof)
    # Subtle slender bronze roof spire crowning each bell tower modestly (total ~71m)
    b.add_cylinder((tx, ty, z_base + 62.5), (tx, ty, z_base + 64.5), 1.2, 0.9, 8, m_roof, smooth=False)
    b.add_cylinder((tx, ty, z_base + 64.5), (tx, ty, z_base + 70.5), 0.85, 0.08, 8, m_gold, smooth=False)


def build_full_cathedral():
    cl.clear_scene_keep_addon()
    col_int = cl.ensure_collection("Cathedral_Interior")
    col_ext = cl.ensure_collection("Cathedral_Exterior")
    col_plaza = cl.ensure_collection("Cathedral_Plaza")
    col_props = cl.ensure_collection("Cathedral_Props")

    # ---- Unified Material Palette (upgraded to Poly Haven PBR maps inside Three.js WebGPU!) ----
    m_stone_ext = cl.make_mat("CathMat_StoneExt", (0.76, 0.71, 0.63), roughness=0.78)
    m_stone_int = cl.make_mat("CathMat_StoneInt", (0.64, 0.60, 0.54), roughness=0.76)
    m_ivory = cl.make_mat("CathMat_Ivory", (0.86, 0.81, 0.73), roughness=0.68)
    m_slate = cl.make_mat("CathMat_SlateFloor", (0.20, 0.24, 0.31), roughness=0.34)
    m_plaza = cl.make_mat("CathMat_PlazaGranite", (0.34, 0.36, 0.42), roughness=0.44)
    m_roof = cl.make_mat("CathMat_RoofSlate", (0.14, 0.17, 0.24), roughness=0.64)
    m_gold = cl.make_mat("CathMat_Gold", (0.82, 0.64, 0.34), roughness=0.30, metallic=0.86)
    m_tin = cl.make_mat("CathMat_OrganMetal", (0.74, 0.76, 0.80), roughness=0.28, metallic=0.90)
    m_iron = cl.make_mat("CathMat_Iron", (0.14, 0.15, 0.18), roughness=0.48, metallic=0.76)
    m_wood = cl.make_mat("CathMat_Walnut", (0.28, 0.17, 0.10), roughness=0.56)
    m_cushion = cl.make_mat("CathMat_Cushion", (0.22, 0.29, 0.42), roughness=0.92)
    m_banner_blue = cl.make_mat("CathMat_BannerIndigo", (0.16, 0.24, 0.42), roughness=0.88)
    m_banner_crimson = cl.make_mat("CathMat_BannerCrimson", (0.48, 0.16, 0.22), roughness=0.88)
    m_wax = cl.make_mat("CathMat_Wax", (0.94, 0.88, 0.76), roughness=0.62)
    m_water = cl.make_mat("CathMat_WaterMirror", (0.08, 0.14, 0.26), roughness=0.04, metallic=0.1)
    m_glow = cl.make_mat("CathMat_GlowWarm", (1.0, 0.88, 0.64), emission=(1.0, 0.82, 0.48), emission_strength=4.5)
    m_glass_warm = cl.make_mat("CathMat_GlassWarm", (1.0, 0.70, 0.32), emission=(1.0, 0.60, 0.24), emission_strength=3.8)
    m_glass_cool = cl.make_mat("CathMat_GlassCool", (0.36, 0.74, 0.98), emission=(0.30, 0.68, 0.98), emission_strength=3.8)
    m_glass_rose = cl.make_mat("CathMat_GlassRose", (0.92, 0.56, 0.78), emission=(0.88, 0.48, 0.76), emission_strength=3.6)
    m_glass_apse = cl.make_mat("CathMat_GlassApse", (0.98, 0.92, 0.74), emission=(1.0, 0.90, 0.68), emission_strength=4.6)

    b_int = cl.MeshBatcher(col_int, prefix="Int", uv_scale=0.22)
    b_ext = cl.MeshBatcher(col_ext, prefix="Ext", uv_scale=0.18)
    b_plz = cl.MeshBatcher(col_plaza, prefix="Plz", uv_scale=0.18)
    b_prp = cl.MeshBatcher(col_props, prefix="Prp", uv_scale=0.32)

    z_nave = 1.40       # Interior nave elevated 1.4m above plaza
    z_sanc = 2.80       # Raised apse sanctuary +1.4m above nave
    x_half = 8.0        # Nave clear width = 16m
    aisle_x = 15.2      # Outer side aisle wall X
    y_facade = -24.0    # West facade plane (Three.js Z = +24.0!)
    y_nave_start = -16.0
    n_bays = 6          # 6 bays * 8m = 48m nave length (Y: -16 -> +32)
    bay_len = 8.0
    y_nave_end = y_nave_start + n_bays * bay_len  # +32.0
    y_trans_end = y_nave_end + 16.0               # +48.0

    # ============================================================
    # 1. FORECOURT PLAZA, GRAND STEPS & MIRROR REFLECTING POOLS
    # ============================================================
    # Huge granite plaza slab (X: -48..+48, Y: -86..+80)
    b_plz.add_box((0.0, -3.0, -0.35), (104.0, 168.0, 0.70), m_plaza)
    # Cathedral raised stone podium plinth strictly underneath building footprint (front edge flush at Y=-24.0 / Three Z=+24.0!)
    b_plz.add_box((0.0, 20.5, 0.68), (48.0, 89.0, 1.36), m_stone_ext)
    # Subtle ceremonial center walkway inlay framing grand entry axis
    b_plz.add_box((0.0, -54.0, 0.012), (9.6, 52.0, 0.024), m_ivory)
    for sx in (-4.85, 4.85):
        b_plz.add_box((sx, -54.0, 0.02), (0.28, 52.0, 0.04), m_gold)
    # Shallow dark rain-mirror reflecting basins flanking the forecourt axis!
    for sx in (-13.5, 13.5):
        b_plz.add_box((sx, -50.0, 0.16), (10.2, 22.0, 0.32), m_ivory)
        b_plz.add_box((sx, -50.0, 0.33), (9.4, 21.2, 0.04), m_water)
    # 7 Wide Grand Entrance Steps rising evenly from Y=-30.16 (Z=0.0) to Y=-24.0 (Z=1.40m), flush at back!
    for st in range(7):
        sz = (st + 1) * 0.20
        step_len = 6.16 - st * 0.88
        sy_front = -30.16 + st * 0.88
        b_plz.add_box((0.0, sy_front + step_len * 0.5, sz * 0.5), (34.0 - st * 0.2, step_len, sz), m_ivory)
    # Plaza low perimeter retaining balustrades
    for sx in (-34.0, 34.0):
        b_plz.add_box((sx, -52.0, 0.45), (0.65, 58.0, 0.90), m_stone_ext)
    # Abstract Monumental Obelisk / Sundial Plinth in far forecourt flank
    for sx in (-25.0, 25.0):
        b_plz.add_cylinder((sx, -42.0, 0.0), (sx, -42.0, 1.0), 2.1, 1.75, 8, m_ivory, smooth=False)
        b_plz.add_cylinder((sx, -42.0, 1.0), (sx, -42.0, 2.2), 1.4, 1.15, 8, m_stone_ext, smooth=False)

    # ============================================================
    # 2. INTERIOR CHECKERED FLOOR, RUNNER & SIDE AISLES
    # ============================================================
    # Base floor deck spanning narthex + nave + transept
    for ix in range(-8, 8):
        for iy in range(-12, 24):
            x0, y0 = ix * 2.0, iy * 2.0
            mat_f = m_ivory if (ix + iy) % 2 == 0 else m_slate
            b_int.add_box((x0 + 1.0, y0 + 1.0, z_nave - 0.06), (1.98, 1.98, 0.12), mat_f)
    # Extra floor slabs inside Transept wings (-24..+24, Y: +32..+48)
    for ix in range(-12, -8):
        for iy in range(16, 24):
            mat_f = m_ivory if (ix + iy) % 2 == 0 else m_slate
            b_int.add_box((ix * 2.0 + 1.0, iy * 2.0 + 1.0, z_nave - 0.06), (1.98, 1.98, 0.12), mat_f)
            b_int.add_box((-ix * 2.0 - 1.0, iy * 2.0 + 1.0, z_nave - 0.06), (1.98, 1.98, 0.12), mat_f)
    # Inlaid brass processional compass lines along central axis
    for sx in (-2.25, 2.25):
        b_int.add_box((sx, 14.0, z_nave + 0.008), (0.14, 72.0, 0.016), m_gold)
    # Ornate bronze compass rose medallion in the Crossing center (Y = +40)
    b_int.add_disc((0.0, 40.0, z_nave + 0.012), (0, 0, 1), 4.6, 0.02, 24, m_ivory)
    b_int.add_disc((0.0, 40.0, z_nave + 0.016), (0, 0, 1), 4.2, 0.02, 24, m_gold)
    b_int.add_disc((0.0, 40.0, z_nave + 0.020), (0, 0, 1), 3.6, 0.02, 24, m_slate)
    for k in range(8):
        a = (k / 8.0) * math.tau
        b_int.add_cylinder((0, 40.0, z_nave + 0.026), (math.cos(a) * 3.8, 40.0 + math.sin(a) * 3.8, z_nave + 0.026), 0.10, 0.04, 4, m_gold)

    # ============================================================
    # 3. WEST NARTHEX VESTIBULE + GRAND PIPE ORGAN LOFT
    # ============================================================
    # Low vaulted ceiling under the Organ Loft creates the hushed Death Stranding entrance transition!
    b_int.add_box((0.0, -20.0, z_nave + 8.6), (16.4, 8.2, 0.8), m_stone_int)
    # Solid vestibule framing arch opening cleanly into the 32m nave!
    for sx in (-7.8, 7.8):
        b_int.add_box((sx, -16.0, z_nave + 4.3), (2.2, 1.4, 8.6), m_ivory)
    # Grand Pipe Organ perched atop the Narthex loft (Z = z_nave + 9.0 = 10.4m!)
    cl.add_pipe_organ(b_prp, 0.0, -20.5, z_nave + 9.0, m_wood, m_gold, m_tin, m_glow)
    # West Narthex vault ceiling above rose window closing the nave cleanly
    b_int.add_box((0.0, -20.0, z_nave + 31.8), (17.2, 8.8, 1.0), m_stone_int)
    for s in (-1, 1):
        b_int.add_box((s * 8.2, -20.0, z_nave + 20.5), (0.8, 8.4, 23.0), m_stone_int)

    # ============================================================
    # 4. GRAND NAVE (6 BAYS x 8m = 48m, 32m clear height!)
    # ============================================================
    pew_seats = []
    candle_spots = []
    for i in range(n_bays + 1):
        by = y_nave_start + i * bay_len
        for sx in (-x_half, x_half):
            cl.add_sagrada_tree_column(b_int, sx, by, z_nave, z_nave + 14.6, 0.88, 0.66,
                                       m_stone_int, m_ivory, m_gold, m_glow)
            # Side aisle outer wall pilaster
            os_x = -aisle_x if sx < 0 else aisle_x
            b_int.add_box((os_x, by, z_nave + 6.9), (1.3, 1.3, 13.8), m_stone_int)
            b_int.add_box((os_x * 0.96, by, z_nave + 13.6), (1.5, 1.5, 0.6), m_ivory)

    for i in range(n_bays):
        by = y_nave_start + i * bay_len
        ym = by + bay_len * 0.5
        cl.add_star_vault_bay(b_int, x_half, by, by + bay_len, z_nave + 14.6, z_nave + 11.8,
                              z_nave + 31.6, z_nave + 27.8, m_stone_int, m_ivory, m_gold, m_glow)
        for s in (-1, 1):
            # Side aisle flat stone vault ceiling & solid lower outer walls
            b_int.add_box((s * 11.6, ym, z_nave + 13.9), (7.8, bay_len + 0.4, 0.7), m_stone_int)
            b_int.add_box((s * 15.2, ym, z_nave + 1.9), (0.95, bay_len + 0.4, 3.8), m_stone_int)
            b_int.add_box((s * 15.2, ym, z_nave + 12.6), (0.95, bay_len + 0.4, 2.6), m_stone_int)
            # Pointed Gothic arcade arch separating Nave <-> Side Aisle
            arch = cl.gothic_arch_curve((s * x_half, by + 0.5), (s * x_half, by + bay_len - 0.5),
                                        z_nave + 7.8, z_nave + 13.0, steps=10)
            b_int.add_swept_tube(arch, 0.42, 6, m_ivory, smooth=False)
            b_int.add_swept_tube([Vector((p.x, p.y, p.z - 0.34)) for p in arch], 0.14, 5, m_gold, smooth=False)
            # Triforium gallery floor ledge + slender colonnette balustrade
            b_int.add_box((s * x_half, ym, z_nave + 14.0), (0.72, bay_len - 1.2, 0.48), m_ivory)
            for k in range(7):
                b_int.add_cylinder((s * x_half, by + 1.15 + k * 0.95, z_nave + 14.24),
                                   (s * x_half, by + 1.15 + k * 0.95, z_nave + 15.65),
                                   0.09, 0.08, 6, m_stone_int)
            b_int.add_box((s * x_half, ym, z_nave + 15.72), (0.60, bay_len - 1.0, 0.24), m_gold)
            # Wrought-iron low railing framing arcade bays (except bay 0 & bay 5 left open for smooth walk-through!)
            if i not in (0, 5):
                b_int.add_box((s * 8.12, ym, z_nave + 0.98), (0.08, 5.2, 0.06), m_iron)
                for k in range(9):
                    b_int.add_cylinder((s * 8.12, by + 1.4 + k * 0.65, z_nave),
                                       (s * 8.12, by + 1.4 + k * 0.65, z_nave + 0.98), 0.025, 0.025, 5, m_iron)
            # Side aisle outer solid stone masonry backing behind lancets -> ZERO sky leaks!
            b_int.add_box((s * 15.65, ym, z_nave + 7.4), (0.55, bay_len + 0.8, 15.0), m_stone_int)
            # Clerestory solid stone backing wall framing upper lancets cleanly -> ZERO city leaks!
            b_int.add_box((s * (x_half + 0.65), ym, z_nave + 21.4), (0.55, bay_len + 0.6, 13.0), m_stone_int)
            # Stained-glass lancet windows (Left/West side: warm amber & rose! Right/East side: cool aqua & sapphire!)
            gm_aisle = m_glass_warm if s < 0 else m_glass_cool
            gm_clere = m_glass_rose if s < 0 else m_glass_cool
            cl.add_pointed_lancet_window(b_int, (s * 14.8, ym, z_nave + 7.6), (-s, 0, 0),
                                         4.9, 8.8, m_ivory, m_gold, gm_aisle, mullions=2)
            # Clerestory massive upper masonry piers framing tall clerestory lancets
            b_int.add_box((s * x_half, ym, z_nave + 27.6), (0.85, bay_len, 1.4), m_stone_int)
            cl.add_pointed_lancet_window(b_int, (s * (x_half - 0.1), ym, z_nave + 21.4), (-s, 0, 0),
                                         5.6, 10.6, m_ivory, m_gold, gm_clere, mullions=3)
            # Liturgical hanging banners from alternating piers (Ref 6!)
            if i in (1, 3, 5):
                b_mat = m_banner_crimson if s < 0 else m_banner_blue
                cl.add_banner(b_prp, s * 6.55, by, z_nave + 13.4, 1.45, 5.8, b_mat, m_gold, rot_z=0.0)
            # Hanging gilded brass sanctuary braziers cleanly anchored to side aisle ceiling!
            if i in (0, 2, 4):
                cl.add_hanging_brazier(b_prp, s * 11.4, ym, z_nave + 13.6, z_nave + 6.4, m_iron, m_gold, m_glow, radius=0.62)
            # Also suspend graceful nave processional chandeliers anchored cleanly into star-rib crown!
            if i in (1, 3, 5):
                cl.add_hanging_brazier(b_prp, s * 5.3, ym, z_nave + 23.0, z_nave + 7.6, m_iron, m_gold, m_glow, radius=0.72)
            # Stone plinth pedestals for Poly Haven sculpted gothic_statue (placed in Three.js!)
            if i in (1, 3, 4):
                b_prp.add_cylinder((s * 13.6, ym, z_nave), (s * 13.6, ym, z_nave + 0.95), 0.62, 0.54, 8, m_ivory, smooth=False)
                b_prp.add_cylinder((s * 13.6, ym, z_nave + 0.95), (s * 13.6, ym, z_nave + 1.08), 0.66, 0.62, 8, m_gold, smooth=False)
            # Gothic wooden pews (bays 1, 2, 3, 4 -> 8 graceful rows each side = 16 pews!)
            if 1 <= i <= 4:
                for sub_y in (by + 2.0, by + 5.8):
                    cl.add_gothic_pew(b_prp, s * 4.55, sub_y, z_nave, width=4.3,
                                      m_wood=m_wood, m_gold=m_gold, m_cushion=m_cushion)
                    # Record valid seat positions (3 per pew) for player & NPCs!
                    for seat_off in (-1.2, 0.0, 1.2):
                        pew_seats.append({
                            "pos": b2t(s * 4.55 + seat_off, sub_y + 0.08, z_nave + 0.52),
                            "eyePos": b2t(s * 4.55 + seat_off, sub_y + 0.14, z_nave + 1.26),
                            "lookTarget": b2t(0.0, 56.0, z_sanc + 5.2),
                            "side": "left" if s < 0 else "right",
                        })

    # Votive Prayer Candle Stands inside Narthex-facing side bays (Ref 4 emotional clusters!)
    candle_configs = [
        (-11.4, -8.5, 0.0),
        (11.4, -8.5, 0.0),
        (-11.4, 24.5, 0.0),
        (11.4, 24.5, 0.0),
    ]
    for ci, (cx, cy, rot) in enumerate(candle_configs):
        flags = [((k + ci) % 3 != 0) for k in range(14)]
        spots = cl.add_votive_candle_stand(b_prp, cx, cy, z_nave, m_iron, m_gold, m_wax, None, flags, rot)
        for sp in spots:
            bx, by, bz = sp["blender_pos"]
            candle_spots.append({
                "pos": b2t(bx, by, bz),
                "lit": sp["lit"],
                "stand": ci,
            })

    # ============================================================
    # 5. TRANSEPT CROSSING (38m HIGH LANTERN!) & TWIN ROSE WINDOWS
    # ============================================================
    # 4 monumental compound crossing piers
    for sx in (-x_half, x_half):
        for sy in (y_nave_end, y_trans_end):
            cl.add_sagrada_tree_column(b_int, sx, sy, z_nave, z_nave + 16.5, 1.08, 0.80,
                                       m_stone_int, m_ivory, m_gold, m_glow)
    # Crossing lantern drum & radiant octagonal star cupola (Y = 32..48, peak Z = 39.4m!)
    y_cross = (y_nave_end + y_trans_end) * 0.5  # 40.0
    z_drum_bot = z_nave + 28.0
    z_cupola_top = z_nave + 38.0
    # 4 massive crossing pendentive ribs converging cleanly into octagonal lantern collar ring!
    for sx in (-x_half, x_half):
        for sy in (y_nave_end, y_trans_end):
            pts = [
                Vector((sx, sy, z_nave + 16.5)),
                Vector((sx * 0.62, y_cross + (sy - y_cross) * 0.62, z_drum_bot - 0.2)),
                Vector((sx * 0.44, y_cross + (sy - y_cross) * 0.44, z_cupola_top - 1.5)),
            ]
            b_int.add_swept_tube(pts, 0.58, 8, m_ivory, smooth=True, taper_end=0.36)
    # Continuous octagonal cornice collar ring at z_drum_bot so ribs seat seamlessly!
    drum_ring = [Vector((math.cos(k / 16 * math.tau) * 10.6, y_cross + math.sin(k / 16 * math.tau) * 10.6, z_drum_bot)) for k in range(17)]
    b_int.add_swept_tube(drum_ring, 0.65, 6, m_ivory, smooth=False, cap=False)
    b_int.add_swept_tube([Vector((p.x, p.y, p.z - 0.48)) for p in drum_ring], 0.22, 6, m_gold, smooth=True, cap=False)
    # Octagonal lantern ceiling & glowing stained oculus ring
    b_int.add_cylinder((0, y_cross, z_drum_bot), (0, y_cross, z_cupola_top - 1.2), 11.4, 9.8, 8, m_stone_int, smooth=False)
    b_int.add_disc((0, y_cross, z_cupola_top - 1.4), (0, 0, -1), 7.6, 0.25, 16, m_glow, smooth=True)
    # 8 small skylight clerestory lanterns ringing the drum
    for k in range(8):
        a = (k / 8.0) * math.tau
        wx = math.cos(a) * 9.8
        wy = y_cross + math.sin(a) * 9.8
        b_int.add_box((wx, wy, z_drum_bot + 3.8), (1.8, 1.8, 4.6), m_glass_apse, rot_euler=(0, 0, a))
    # Transept Side Arms (X: -24..+24)
    for s in (-1, 1):
        b_int.add_box((s * 16.0, y_cross, z_nave + 28.0), (16.6, 16.6, 0.9), m_stone_int)
        b_int.add_box((s * 16.0, y_nave_end, z_nave + 14.0), (16.4, 0.9, 28.4), m_stone_int)
        b_int.add_box((s * 16.0, y_trans_end, z_nave + 14.0), (16.4, 0.9, 28.4), m_stone_int)
        # End gable wall closing transept arm with MONUMENTAL 9.6m Rose Window!
        b_int.add_box((s * 24.0, y_cross, z_nave + 14.5), (1.2, 16.8, 29.4), m_stone_int)
        gm_t = m_glass_warm if s < 0 else m_glass_cool
        cl.add_rose_window(b_int, (s * 23.3, y_cross, z_nave + 16.5), (-s, 0, 0), 4.9,
                           m_ivory, m_gold, gm_t, m_glow, spokes=12)

    # ============================================================
    # 6. RAISED SANCTUARY, TWIN STAIRS, RADIANT APSE & ANGEL ALTAR!
    # ============================================================
    # Raised Sanctuary Deck (Y: 46..65, Z = 2.80m!)
    b_int.add_box((0.0, 55.5, z_sanc * 0.5), (26.0, 19.0, z_sanc), m_ivory)
    # Grand Sweeping Twin Processional Stairs flanking central carved altar frontispiece (flush at back Y=46.84!)
    for s in (-1, 1):
        for st in range(7):
            sz = z_nave + (st + 1) * 0.20
            step_len = 5.04 - st * 0.72
            sy = 41.8 + st * 0.72
            b_int.add_box((s * 4.6, sy + step_len * 0.5, sz * 0.5), (4.2, step_len, sz), m_ivory)
        # Gilded stair balustrade edge
        b_int.add_swept_tube([(s * 6.65, 41.8, z_nave + 0.9), (s * 6.65, 46.8, z_sanc + 0.9)], 0.14, 6, m_gold)
        b_int.add_box((s * 2.55, 44.3, z_nave + 1.0), (0.36, 5.2, 1.3), m_ivory)
    # Center gilded Gothic balustrade replacing dark solid block between twin stairs!
    b_int.add_box((0.0, 44.2, z_sanc - 0.65), (4.8, 4.6, 1.5), m_ivory)
    b_int.add_box((0.0, 41.95, z_nave + 0.92), (5.0, 0.28, 0.16), m_gold)
    b_int.add_box((0.0, 41.95, z_nave + 0.12), (5.0, 0.34, 0.24), m_ivory)
    for bx_k in range(-7, 8):
        b_int.add_cylinder((bx_k * 0.31, 41.95, z_nave + 0.24), (bx_k * 0.31, 41.95, z_nave + 0.85), 0.055, 0.048, 6, m_gold)

    # 7-Sided Radiating Gothic Polygonal Apse wrapping Y=48..65 (wide center bay frames Rose cleanly!)
    apse_c = Vector((0.0, 50.0, 0.0))
    apse_r = 13.8
    apse_angles = [0.0, 0.39, 0.79, 1.17, math.pi - 1.17, math.pi - 0.79, math.pi - 0.39, math.pi]
    n_apse = len(apse_angles) - 1
    apse_boss = Vector((0.0, apse_c.y + 3.6, z_sanc + 26.8))
    b_int.add_cylinder((apse_boss.x, apse_boss.y, apse_boss.z - 0.4), (apse_boss.x, apse_boss.y, apse_boss.z + 0.5), 1.1, 0.9, 12, m_gold)
    b_int.add_disc((apse_boss.x, apse_boss.y, apse_boss.z - 0.42), (0, 0, -1), 0.78, 0.08, 12, m_glow)
    for k in range(n_apse):
        a0 = apse_angles[k]
        a1 = apse_angles[k + 1]
        p0 = Vector((math.cos(a0) * apse_r, apse_c.y + math.sin(a0) * apse_r, z_sanc))
        p1 = Vector((math.cos(a1) * apse_r, apse_c.y + math.sin(a1) * apse_r, z_sanc))
        pm = (p0 + p1) * 0.5
        seg_dir = (p1 - p0).normalized()
        seg_n = Vector((-seg_dir.y, seg_dir.x, 0.0))
        if seg_n.dot(apse_c - Vector((pm.x, pm.y, 0))) < 0:
            seg_n = -seg_n
        seg_len = (p1 - p0).length
        rot_z = math.atan2(seg_dir.y, seg_dir.x)
        # SOLID continuous outer stone shell behind every apse bay so ZERO sky leaks around lancets!
        b_int.add_box((pm.x - seg_n.x * 0.75, pm.y - seg_n.y * 0.75, z_sanc + 14.0), (seg_len + 1.2, 0.85, 29.0), m_stone_int, rot_euler=(0, 0, rot_z))
        # Lower solid sanctuary dado wall + upper clerestory frieze
        b_int.add_box((pm.x, pm.y, z_sanc + 2.8), (seg_len + 0.6, 1.15, 5.6), m_stone_int, rot_euler=(0, 0, rot_z))
        b_int.add_box((pm.x, pm.y, z_sanc + 24.5), (seg_len + 0.8, 1.15, 5.5), m_stone_int, rot_euler=(0, 0, rot_z))
        # Tall slender Gothic apse corner shaft climbing seamlessly into gilded fan vault boss!
        b_int.add_cylinder((p0.x, p0.y, z_sanc), (p0.x, p0.y, z_sanc + 22.8), 0.48, 0.38, 10, m_ivory, smooth=False)
        b_int.add_swept_tube([
            (p0.x, p0.y, z_sanc + 22.6),
            (p0.x * 0.55, apse_boss.y + (p0.y - apse_boss.y) * 0.55, z_sanc + 25.8),
            apse_boss,
        ], 0.32, 6, m_gold, smooth=True, taper_end=0.22)
        # Radiating Apse Vault Ceiling Wedge closing seamlessly into apse_boss
        b_int.add_tri((p0.x, p0.y, z_sanc + 26.8), (p1.x, p1.y, z_sanc + 26.8), apse_boss, m_ivory)
        # Center wide bay houses colossal 8.8m APSE ROSE WINDOW cleanly clear of flanking shafts!
        if k == 3:
            b_int.add_box((pm.x, pm.y, z_sanc + 13.8), (seg_len + 0.8, 1.25, 16.4), m_stone_int, rot_euler=(0, 0, rot_z))
            cl.add_rose_window(b_int, (pm.x + seg_n.x * 0.68, pm.y + seg_n.y * 0.68, z_sanc + 14.5),
                               seg_n, 4.35, m_ivory, m_gold, m_glass_warm, m_glass_apse, spokes=12)
        else:
            gm = m_glass_warm if k < 3 else m_glass_cool
            cl.add_pointed_lancet_window(b_int, (pm.x + seg_n.x * 0.35, pm.y + seg_n.y * 0.35, z_sanc + 13.6),
                                         seg_n, seg_len * 0.72, 15.2, m_ivory, m_gold, gm, mullions=2)
    # Close last right-side shaft seamlessly into apse_boss
    p_last = Vector((-apse_r, apse_c.y, z_sanc))
    b_int.add_cylinder((p_last.x, p_last.y, z_sanc), (p_last.x, p_last.y, z_sanc + 22.8), 0.48, 0.38, 10, m_ivory, smooth=False)
    b_int.add_swept_tube([(p_last.x, p_last.y, z_sanc + 22.6), (p_last.x * 0.55, apse_boss.y + (p_last.y - apse_boss.y) * 0.55, z_sanc + 25.8), apse_boss], 0.32, 6, m_gold, smooth=True, taper_end=0.22)
    # Back sanctuary ceiling bridge closing Crossing <-> Apse gap seamlessly
    b_int.add_box((0.0, 49.5, z_sanc + 27.6), (27.8, 8.6, 1.4), m_stone_int)

    # High Altar Table + Gilded Sanctuary Cross/Chalice + Flanking Angelic Watchers (Ref 5!)
    b_prp.add_box((0.0, 50.8, z_sanc + 0.58), (3.8, 1.45, 1.16), m_ivory, bevel=0.03)
    b_prp.add_box((0.0, 50.8, z_sanc + 1.18), (4.1, 1.62, 0.14), m_gold, bevel=0.02)
    b_prp.add_cylinder((0.0, 50.8, z_sanc + 1.25), (0.0, 50.8, z_sanc + 1.68), 0.18, 0.28, 12, m_gold)
    # Monumental Winged Angel Sculpture centered directly in front of the glowing Apse Rose Window!
    cl.add_sculpted_angel_altar(b_prp, 0.0, 55.2, z_sanc, m_stone_int, m_ivory, m_gold, m_glow)
    # Twin marble pedestals flanking the Sanctuary stairs (Poly Haven gothic_statue mounted in Three.js!)
    for sx_p in (-6.8, 6.8):
        b_prp.add_cylinder((sx_p, 40.5, z_nave), (sx_p, 40.5, z_nave + 0.92), 0.68, 0.58, 8, m_ivory, smooth=False)
        b_prp.add_cylinder((sx_p, 40.5, z_nave + 0.92), (sx_p, 40.5, z_nave + 1.08), 0.72, 0.66, 8, m_gold, smooth=False)

    # ============================================================
    # 7. EXTERIOR: NOTRE-DAME WEST FACADE, TWIN TOWERS, BUTTRESSES, ROOFS & FLECHE
    # ============================================================
    # Facade Central Wall (with clean Gothic pointed-arch cutout — ZERO gap above portal!)
    for sx in (-6.1, 6.1):
        b_ext.add_box((sx, y_facade + 0.9, z_nave + 12.0), (5.8, 2.2, 24.0), m_stone_ext)
    # Clean solid lintel/spandrel right above portal apex!
    b_ext.add_box((0.0, y_facade + 0.9, z_nave + 10.6), (6.8, 2.2, 3.6), m_stone_ext)
    # Massive facade wall above central portal (housing the giant West Rose Window!)
    b_ext.add_box((0.0, y_facade + 0.9, z_nave + 20.6), (17.8, 2.2, 16.4), m_stone_ext)
    # Sculpted stone buttress ribs framing west central bay & rose window
    for sx in (-8.3, 8.3):
        b_ext.add_box((sx, y_facade - 0.3, z_nave + 15.8), (1.35, 1.5, 31.6), m_ivory)
    # Exterior Apse Conical Roof cap matches widened radius 14.8m!
    # Facade Gallery of Kings sculptural frieze band (Z = 14.5..18.5m!)
    b_ext.add_box((0.0, y_facade - 0.55, z_nave + 12.8), (35.8, 1.4, 1.1), m_ivory)
    b_ext.add_box((0.0, y_facade - 0.55, z_nave + 17.6), (35.8, 1.4, 1.0), m_ivory)
    for k in range(-9, 10):
        kx = k * 1.65
        if abs(kx) < 16.0:
            b_ext.add_cylinder((kx, y_facade - 0.65, z_nave + 13.4), (kx, y_facade - 0.65, z_nave + 16.6),
                               0.38, 0.30, 6, m_ivory, smooth=False)
            b_ext.add_sphere((kx, y_facade - 0.65, z_nave + 16.85), 0.24, m_ivory, segs=8, rings=6)

    # Grand West Rose Window (10.5m diameter, dual-sided glowing through to the organ loft!)
    cl.add_rose_window(b_ext, (0.0, y_facade - 0.2, z_nave + 23.6), (0, -1, 0), 5.25,
                       m_ivory, m_gold, m_glass_warm, m_glass_apse, spokes=12, is_dual_sided=True)
    # Openwork upper West Gallery Arcade bridging the twin bell towers (Ref 2!)
    b_ext.add_box((0.0, y_facade + 0.9, z_nave + 31.8), (18.4, 2.2, 2.2), m_ivory)
    for k in range(-5, 6):
        b_ext.add_cylinder((k * 1.38, y_facade + 0.1, z_nave + 32.9), (k * 1.38, y_facade + 0.1, z_nave + 38.6),
                           0.24, 0.20, 6, m_ivory)
    b_ext.add_box((0.0, y_facade + 0.5, z_nave + 39.2), (18.0, 2.0, 1.2), m_ivory)
    # Central pointed facade gable rising between the twin towers
    b_ext.add_cylinder((0.0, y_facade + 2.8, z_nave + 39.2), (0.0, y_facade + 2.8, z_nave + 48.0), 6.2, 0.18, 4, m_roof, smooth=False, rot_z=0.785 if False else 0.0) if False else None
    b_ext.add_box((0.0, y_facade + 2.8, z_nave + 41.5), (9.5, 4.0, 4.6), m_stone_ext)
    b_ext.add_cylinder((0.0, y_facade + 2.8, z_nave + 43.8), (0.0, y_facade + 2.8, z_nave + 49.0), 4.6, 0.15, 4, m_gold, smooth=False)

    # TRIPLE DEEPLY RECESSED POINTED WEST PORTALS (Center portal OPEN walkable doorway!)
    for px, pw, ph, is_open in [(-12.6, 4.4, 9.2, False), (0.0, 6.2, 11.4, True), (12.6, 4.4, 9.2, False)]:
        # Deep splayed concentric stepped Gothic archivolts (4 orders!)
        for layer in range(4):
            sc = 1.0 + layer * 0.13
            off_y = y_facade - 0.15 - layer * 0.48
            pts = cl.gothic_arch_curve((px - pw * 0.5 * sc, off_y), (px + pw * 0.5 * sc, off_y),
                                       z_nave + ph * 0.54, z_nave + ph * (0.94 + layer * 0.09), steps=10)
            b_ext.add_swept_tube(pts, 0.30, 6, m_ivory if layer % 2 == 0 else m_stone_ext, smooth=False)
            for s in (-1, 1):
                jp = (px + s * pw * 0.5 * sc, off_y)
                b_ext.add_cylinder((jp[0], jp[1], z_nave), (jp[0], jp[1], z_nave + ph * 0.54),
                                   0.30, 0.28, 6, m_ivory if layer % 2 == 0 else m_stone_ext)
        if not is_open:
            # Solid carved oak doors flanking the grand center entry
            b_ext.add_box((px, y_facade - 0.1, z_nave + ph * 0.36), (pw * 0.85, 0.45, ph * 0.72), m_wood)
            b_ext.add_box((px, y_facade - 0.36, z_nave + ph * 0.36), (0.14, 0.18, ph * 0.70), m_gold)
        else:
            # Warm welcoming lantern glow halo on open jamb lintels!
            for s in (-1, 1):
                b_ext.add_sphere((px + s * 3.8, y_facade - 1.5, z_nave + 3.4), 0.26, m_glow, segs=10, rings=8)

    # Twin Soaring Notre-Dame Bell Towers (68–70.5m!)
    add_twin_west_tower(b_ext, -1, y_facade, z_nave, m_stone_ext, m_ivory, m_gold, m_roof, m_glow, m_glass_rose)
    add_twin_west_tower(b_ext, 1, y_facade, z_nave, m_stone_ext, m_ivory, m_gold, m_roof, m_glow, m_glass_rose)

    # Exterior Nave Pitched Slate Roof & Ridge Cresting (covering vaults seamlessly from outside!)
    y_roof0, y_roof1 = -22.5, y_nave_end + 1.0
    for s in (-1, 1):
        b_ext.add_quad((0.0, y_roof0, z_nave + 39.2), (0.0, y_roof1, z_nave + 39.2),
                       (s * 9.2, y_roof1, z_nave + 30.8), (s * 9.2, y_roof0, z_nave + 30.8), m_roof)
        b_ext.add_quad((s * 9.2, y_roof0, z_nave + 30.8), (s * 9.2, y_roof1, z_nave + 30.8),
                       (0.0, y_roof1, z_nave + 39.2), (0.0, y_roof0, z_nave + 39.2), m_roof)
    # Golden ridge cresting along roof spine
    b_ext.add_box((0.0, (y_roof0 + y_roof1) * 0.5, z_nave + 39.4), (0.42, y_roof1 - y_roof0, 0.9), m_gold)
    # Outer pitched side-aisle roofs
    for s in (-1, 1):
        b_ext.add_quad((s * 8.4, -22.0, z_nave + 16.5), (s * 8.4, y_nave_end, z_nave + 16.5),
                       (s * 16.0, y_nave_end, z_nave + 14.2), (s * 16.0, -22.0, z_nave + 14.2), m_roof)

    # Exterior Flying Buttresses & Spired Pinnacles along all 6 nave bays!
    for i in range(n_bays + 1):
        by = y_nave_start + i * bay_len
        for s in (-1, 1):
            px = s * 17.6
            b_ext.add_box((px, by, z_nave + 11.5), (2.2, 2.2, 23.0), m_stone_ext)
            b_ext.add_cylinder((px, by, z_nave + 23.0), (px, by, z_nave + 29.8), 1.25, 0.10, 6, m_ivory, smooth=False)
            # Twin flying buttress flyers bracing upper nave wall!
            b_ext.add_swept_tube([(s * 16.6, by, z_nave + 19.5), (s * 12.2, by, z_nave + 24.0), (s * 8.3, by, z_nave + 26.8)],
                                 0.62, 6, m_ivory, smooth=False)
            b_ext.add_swept_tube([(s * 16.6, by, z_nave + 13.8), (s * 12.4, by, z_nave + 17.5), (s * 8.3, by, z_nave + 19.8)],
                                 0.54, 6, m_stone_ext, smooth=False)

    # Exterior Soaring Crossing Flèche Spire (Reaching Z = 79m!)
    b_ext.add_cylinder((0.0, y_cross, z_nave + 38.0), (0.0, y_cross, z_nave + 46.5), 5.6, 3.8, 8, m_ivory, smooth=False)
    b_ext.add_cylinder((0.0, y_cross, z_nave + 46.5), (0.0, y_cross, z_nave + 74.5), 3.4, 0.18, 8, m_roof, smooth=False)
    b_ext.add_cylinder((0.0, y_cross, z_nave + 74.5), (0.0, y_cross, z_nave + 79.0), 0.35, 0.05, 6, m_gold, smooth=False)
    # Cross finial glow beacon
    b_ext.add_sphere((0.0, y_cross, z_nave + 79.2), 0.45, m_glow, segs=10, rings=8)

    # Exterior Apse Conical Roof cap
    b_ext.add_cylinder((0.0, 50.0, z_sanc + 27.0), (0.0, 50.0, z_sanc + 38.5), 14.8, 0.3, 8, m_roof, smooth=False)

    # Finalize batched geometry!
    b_int.finalize()
    b_ext.finalize()
    b_plz.finalize()
    b_prp.finalize()

    # Save master .blend
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    # Export Full Cathedral GLB (both interior & exterior + plaza!)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
    )

    # Export SSOT Metadata JSON (coordinates in Three.js Y-up!)
    meta = {
        "naveFloorY": z_nave,
        "sanctuaryFloorY": z_sanc,
        "vaultPeakY": z_nave + 31.6,
        "crossingPeakY": z_nave + 38.0,
        "towerHeightY": z_nave + 70.5,
        "flecheHeightY": z_nave + 79.2,
        "facadeZ": -y_facade,         # +24.0
        "portalClearWidth": 5.8,
        "portalThresholdZ": -y_facade, # +24.0
        "narthexEndZ": -y_nave_start,  # +16.0
        "spawnPlaza": b2t(0.0, -56.0, 1.72),
        "spawnPlazaTarget": b2t(0.0, -24.0, 22.0),
        "pewSeats": pew_seats,
        "candleSpots": candle_spots,
        "stainedGlassShafts": [
            # Left warm shafts (Three.js -X side)
            {"origin": b2t(-7.4, -4.0, z_nave + 20.5), "target": b2t(3.5, -1.0, z_nave), "color": "#ffb968", "intensity": 1.0},
            {"origin": b2t(-7.4, 8.0, z_nave + 20.5), "target": b2t(4.0, 11.5, z_nave), "color": "#f498b8", "intensity": 0.95},
            {"origin": b2t(-7.4, 20.0, z_nave + 20.5), "target": b2t(3.8, 23.0, z_nave), "color": "#ffc675", "intensity": 1.0},
            {"origin": b2t(-13.8, 4.0, z_nave + 8.5), "target": b2t(-6.0, 6.2, z_nave), "color": "#ffa85c", "intensity": 0.72},
            {"origin": b2t(-13.8, 20.0, z_nave + 8.5), "target": b2t(-6.0, 22.0, z_nave), "color": "#f59cc0", "intensity": 0.72},
            # Right cool shafts (Three.js +X side)
            {"origin": b2t(7.4, 0.0, z_nave + 20.5), "target": b2t(-3.5, 2.5, z_nave), "color": "#6cc2ff", "intensity": 0.78},
            {"origin": b2t(7.4, 16.0, z_nave + 20.5), "target": b2t(-3.8, 18.5, z_nave), "color": "#8c9eff", "intensity": 0.75},
            # Apse main golden shaft piercing forward straight down the nave!
            {"origin": b2t(0.0, 60.0, z_sanc + 14.5), "target": b2t(0.0, 32.0, z_nave), "color": "#ffe2a6", "intensity": 1.25},
        ],
        "plazaLamps": [b2t(sx, sy, 0.0) for sx in (-8.2, 8.2) for sy in (-34.0, -48.0, -62.0)],
        "plazaBenches": [
            {"pos": b2t(-18.8, -42.0, 0.0), "rotY": math.pi * 0.5},
            {"pos": b2t(-18.8, -56.0, 0.0), "rotY": math.pi * 0.5},
            {"pos": b2t(18.8, -42.0, 0.0), "rotY": -math.pi * 0.5},
            {"pos": b2t(18.8, -56.0, 0.0), "rotY": -math.pi * 0.5},
        ],
        "plazaTrees": [
            b2t(-24.0, -34.0, 0.0), b2t(-26.0, -50.0, 0.0), b2t(-23.0, -64.0, 0.0),
            b2t(24.0, -34.0, 0.0), b2t(26.0, -50.0, 0.0), b2t(23.0, -64.0, 0.0),
        ],
        "sisterSerenePos": b2t(3.6, 42.2, z_nave),
        "importantNpcPos": b2t(3.6, 42.2, z_nave),
        "caretakerWaypoints": [
            b2t(-1.6, -12.0, z_nave), b2t(-1.8, 12.0, z_nave), b2t(-1.8, 28.0, z_nave),
            b2t(-10.5, 22.0, z_nave), b2t(-10.5, -2.0, z_nave),
        ],
        "visitorWaypoints": [
            b2t(1.5, -14.0, z_nave), b2t(1.4, 24.0, z_nave), b2t(10.8, 14.0, z_nave), b2t(10.8, -10.0, z_nave),
        ],
        "plazaWalkers": [
            b2t(-5.5, -36.0, 0.0), b2t(-6.2, -52.0, 0.0), b2t(5.5, -52.0, 0.0), b2t(5.8, -36.0, 0.0),
        ],
        "plazaTalkPair": [
            {"pos": b2t(-6.4, -44.0, 0.0), "rotY": 1.15},
            {"pos": b2t(-5.2, -44.6, 0.0), "rotY": -1.95},
        ],
        "candleVisitorSpot": {"pos": b2t(-11.4, -9.55, z_nave), "rotY": math.pi},
    }
    with open(OUT_META, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    # Also render 2 quick Blender verification shots (Exterior Twilight Facade + Interior Nave->Apse)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items.keys() else 'BLENDER_EEVEE'
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = 0.15

    world = bpy.data.worlds.new("TwilightWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.08, 0.22, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    cam_d = bpy.data.cameras.new("RenderCam")
    cam_d.lens = 20.0
    cam_d.clip_end = 500.0
    cam = bpy.data.objects.new("RenderCam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    scene.camera = cam

    for px, py, pz, en, col_rgb in [
        (0.0, -34.0, 12.0, 8000, (1.0, 0.85, 0.62)),
        (-16.0, -38.0, 18.0, 6000, (1.0, 0.82, 0.56)),
        (16.0, -38.0, 18.0, 6000, (1.0, 0.82, 0.56)),
        (-4.0, 8.0, 14.0, 3800, (1.0, 0.72, 0.38)),
        (4.0, 22.0, 14.0, 3400, (0.42, 0.74, 1.0)),
        (0.0, 48.0, 12.0, 6000, (1.0, 0.88, 0.66)),
    ]:
        pd = bpy.data.lights.new("Pt", type='POINT')
        pd.energy = en
        pd.color = col_rgb
        pd.shadow_soft_size = 2.0
        po = bpy.data.objects.new("Pt", pd)
        po.location = (px, py, pz)
        bpy.context.scene.collection.objects.link(po)

    def render(pos, tgt, name):
        cam.location = Vector(pos)
        cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(SCREEN_DIR, name)
        bpy.ops.render.render(write_still=True)

    render((0.0, -76.0, 8.0), (0.0, -24.0, 32.0), "blender_full_exterior.png")
    render((0.0, -14.0, 3.6), (0.0, 54.0, 14.5), "blender_full_nave.png")

    # Export lightweight distant silhouette (Exterior collection only -> Phase 1 apartment window!)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in col_ext.objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_DISTANT_GLB,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
    )

    return {
        "blend": OUT_BLEND,
        "glb": OUT_GLB,
        "glb_kb": os.path.getsize(OUT_GLB) // 1024,
        "distant_glb_kb": os.path.getsize(OUT_DISTANT_GLB) // 1024,
        "objects": len(bpy.data.objects),
        "pew_seats": len(pew_seats),
        "candles": len(candle_spots),
    }


result = build_full_cathedral()
