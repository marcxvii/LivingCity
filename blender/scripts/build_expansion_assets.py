import math
import os
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import build_living_city_assets as base

OUT_BLEND = r"E:\01_游戏娱乐\Three\living-city\blender\living_city_expansion.blend"
OUT_MODELS = r"E:\01_游戏娱乐\Three\living-city\public\models"
OUT_PREVIEW = r"E:\01_游戏娱乐\Three\living-city\blender\preview_expansion.png"


def build_house_luxury(P):
    col = base.make_collection("house_luxury")
    base.box("yard", col, (15.4, 15.4, 0.18), (0, 0, 0.09), P["grass_bright"], bevel=0.08)
    base.box("drive", col, (5.2, 6.2, 0.20), (-3.8, -4.4, 0.10), P["gravel"], bevel=0.04)
    # Turquoise private garden pool!
    base.box("pool_rim", col, (5.4, 4.0, 0.30), (3.4, -3.5, 0.15), P["stone_light"], bevel=0.04)
    base.box("pool_water", col, (4.6, 3.2, 0.26), (3.4, -3.5, 0.18), P["water"], bevel=0.02)
    # Mediterranean ivory villa + wrap veranda + verdigris round corner turret!
    base.box("plinth", col, (10.8, 7.6, 0.50), (-0.4, 2.2, 0.36), P["stone_base"], bevel=0.06)
    base.box("main", col, (10.2, 7.0, 6.2), (-0.4, 2.2, 3.65), P["ivory"], bevel=0.10)
    base.box("cornice", col, (10.7, 7.5, 0.26), (-0.4, 2.2, 6.82), P["trim"], bevel=0.04)
    base.hip_roof("roof", col, 10.4, 7.2, 2.4, (-0.4, 2.2, 6.95), P["roof_terra"], inset_ratio=0.34, overhang=0.52)
    # Iconic round side turret with verdigris conical spire
    base.cyl("turret", col, 2.25, 2.25, 8.8, (4.8, 2.6, 4.5), P["cream"], segs=16)
    base.cyl("turret_cap", col, 2.65, 0.12, 3.4, (4.8, 2.6, 10.5), P["roof_verdigris"], segs=16, smooth=False)
    base.cyl("turret_finial", col, 0.10, 0.04, 1.0, (4.8, 2.6, 12.6), P["brass"], segs=8)
    # Veranda canopy
    base.box("veranda", col, (7.6, 2.0, 0.22), (-1.2, -2.1, 3.15), P["trim"], bevel=0.03)
    for vx in (-4.4, -2.2, 0.0, 2.2):
        base.cyl("col", col, 0.14, 0.12, 3.0, (vx, -2.8, 1.65), P["stone_light"], segs=8)
    base.add_door(col, P, (-1.2, -1.32, 0.25), 0.0, w=1.55, h=2.25)
    for wx in (-3.6, 1.2):
        base.add_window(col, P, (wx, -1.32, 1.95), 0.0, w=1.15, h=1.4, shutters_mat=P["roof_sage"], flower_box=True)
        base.add_window(col, P, (wx, -1.32, 5.05), 0.0, w=1.15, h=1.35, shutters_mat=P["roof_sage"], flower_box=True)
    base.add_window(col, P, (-1.2, -1.32, 5.05), 0.0, w=1.3, h=1.35, shutters_mat=P["roof_sage"], flower_box=True)
    base.add_stylized_tree(col, P, (-6.1, -1.5, 0.16), height=4.6, leaf_mat_key="leaf_olive", seed=2.1)
    base.add_stylized_tree(col, P, (6.0, -0.5, 0.16), height=4.5, leaf_mat_key="leaf_blossom", seed=6.3)
    return col


def build_apartment_highrise(P):
    col = base.make_collection("apartment_highrise")
    base.box("lot", col, (15.4, 15.4, 0.20), (0, 0, 0.10), P["stone_light"], bevel=0.06)
    # Grand stone arcade podium
    base.box("podium", col, (12.8, 11.4, 3.8), (0, 0.2, 2.05), P["stone_base"], bevel=0.10)
    base.box("podium_trim", col, (13.3, 11.9, 0.34), (0, 0.2, 4.08), P["trim"], bevel=0.04)
    # Stepped Art-Deco residential tower (26m tall — dramatic modern-classical skyline!)
    base.box("lower", col, (11.4, 10.0, 13.5), (0, 0.2, 10.9), P["cream"], bevel=0.14)
    base.box("mid_trim", col, (11.9, 10.5, 0.35), (0, 0.2, 17.8), P["trim"], bevel=0.05)
    base.box("upper", col, (9.4, 8.2, 7.6), (0, 0.2, 21.7), P["ivory"], bevel=0.12)
    base.box("crown_base", col, (9.9, 8.7, 0.45), (0, 0.2, 25.7), P["trim"], bevel=0.05)
    base.hip_roof("crown_roof", col, 7.6, 6.6, 3.2, (0, 0.2, 25.9), P["roof_verdigris"], inset_ratio=0.44, overhang=0.4)
    base.cyl("spire", col, 0.18, 0.05, 3.4, (0, 0.2, 30.6), P["brass"], segs=8)
    base.add_door(col, P, (0, -5.52, 0.18), 0.0, w=2.8, h=2.5, canopy_mat=P["roof_verdigris"])
    for z in (6.4, 9.4, 12.4, 15.4):
        for ox in (-3.6, 0, 3.6):
            base.add_window(col, P, (ox, -4.82, z), 0.0, w=1.7, h=1.65)
            base.add_window(col, P, (ox, 5.22, z), math.pi, w=1.7, h=1.65)
            base.box("balc", col, (2.3, 0.9, 0.14), (ox, -5.22, z - 0.9), P["stone_light"], bevel=0.02)
            base.box("rail", col, (2.3, 0.09, 0.09), (ox, -5.62, z + 0.08), P["iron"], bevel=0.01)
            for post in range(-4, 5):
                base.box("post", col, (0.05, 0.05, 0.92), (ox + post * 0.275, -5.62, z - 0.37), P["iron"], bevel=0)
            for side in (-1, 1):
                base.box("return", col, (0.08, 0.84, 0.08), (ox + side * 1.1, -5.21, z + 0.08), P["iron"], bevel=0)
            if (ox == 0) == (z in (6.4, 12.4)):
                base.planter(col, P, ox, -5.27, z - 0.83, 1.65, flowers=True)
        for oy in (-2.4, 2.6):
            base.add_window(col, P, (5.72, oy, z), math.pi * 0.5, w=1.7, h=1.65)
            base.add_window(col, P, (-5.72, oy, z), -math.pi * 0.5, w=1.7, h=1.65)
    for side in (-1, 1):
        base.planter(col, P, side * 2.8, -4.48, 17.98, 5.35)
        for y in (-2.9, 0.2, 3.3):
            base.add_window(col, P, (side * 6.42, y, 2.1), side * math.pi / 2, w=1.85, h=2.2)
        for x in ((-4.6, -1.55, 1.55, 4.6) if side > 0 else (-4.6, 4.6)):
            base.add_window(col, P, (x, 0.2 + side * 5.72, 2.1), math.pi if side > 0 else 0, w=1.7, h=2.2)
    for z in (20.2, 23.4):
        for side in (-1, 1):
            for y in (-1.8, 2.2):
                base.add_window(col, P, (side * 4.72, y, z), side * math.pi / 2, w=1.6, h=1.6)
        for ox in (-2.6, 2.6):
            base.add_window(col, P, (ox, -3.92, z), 0.0, w=1.6, h=1.6)
            base.add_window(col, P, (ox, 4.32, z), math.pi, w=1.6, h=1.6)
    base.add_stylized_tree(col, P, (-6.2, -5.8, 0.18), height=4.4, leaf_mat_key="leaf_olive", seed=3.1)
    base.add_stylized_tree(col, P, (6.2, -5.8, 0.18), height=4.4, leaf_mat_key="leaf_gold", seed=7.2)
    return col


def build_shop_restaurant(P):
    col = base.make_collection("shop_restaurant")
    base.box("lot", col, (15.4, 7.4, 0.16), (0, 0, 0.08), P["stone_light"], bevel=0.05)
    base.box("body", col, (8.8, 5.4, 5.8), (-2.7, 0.5, 3.05), P["apricot"], bevel=0.10)
    base.dentil_course(col, P, -2.7, -2.28, 5.85, 8.95)
    base.gable_roof("roof", col, 9.0, 5.6, 2.1, (-2.7, 0.5, 5.95), P["roof_terra"], ridge_along_x=True, overhang=0.45)
    base.box("chimney", col, (0.72, 0.72, 2.2), (-5.8, 1.5, 7.4), P["brick"], bevel=0.03)
    base.add_striped_awning(col, P, (-2.7, -2.68, 2.75), 8.2, 1.25, P["awn_red"], P["awn_cream"], stripes=9)
    base.add_door(col, P, (-2.7, -2.22, 0.15), 0.0, w=1.35, h=2.15)
    for wx in (-5.4, 0.0):
        base.box("r_win", col, (2.0, 0.16, 1.8), (wx, -2.22, 1.45), P["glass"], bevel=0.02)
        base.shopfront(col, P, wx, -2.31, 1.45, 2.0, 1.8, P["wood"])
        base.add_window(col, P, (wx, -2.22, 4.5), 0.0, w=1.05, h=1.2, shutters_mat=P["awn_red"], flower_box=True)
    # Pergola outdoor dining patio on east half
    base.box("deck", col, (5.8, 5.4, 0.22), (4.5, 0.1, 0.14), P["wood_warm"], bevel=0.04)
    for px in (2.0, 7.0):
        for py in (-2.2, 2.4):
            base.cyl("perg_p", col, 0.12, 0.10, 3.1, (px, py, 1.7), P["wood"], segs=8)
    for py in (-2.2, 2.4):
        base.box("perg_rail", col, (5.5, 0.2, 0.22), (4.5, py, 3.15), P["wood"], bevel=0.02)
    for bx in (2.4, 3.6, 4.8, 6.0):
        base.box("perg_b", col, (0.20, 5.2, 0.18), (bx, 0.1, 3.25), P["wood"], bevel=0.02)
    for x, y in [(3.2, -0.7), (5.8, -0.7), (4.5, 1.32)]:
        base.bistro_set(col, P, x, y, 0.25)
    for x in (3.05, 5.95):
        base.planter(col, P, x, -3.04, 0.16, 1.7, flowers=True)
    for i in range(13):
        x = 2 + i * 0.42
        z = 3.32 + .1 * math.sin(i * 1.4)
        base.ico_blob("vine", col, .35, (1.18, .9, .78), (x, -2.2, z),
                      P["leaf_sage" if i % 3 else "leaf_olive"], subdiv=1, seed=i)
        if i % 3 != 1:
            base.ico_blob("wisteria", col, .15, (.85, .85, 1.85), (x, -2.43, z - .24),
                          P["flower_lav"], subdiv=1, seed=i)
    return col


def build_shop_bookstore(P):
    col = base.make_collection("shop_bookstore")
    base.box("lot", col, (7.4, 7.4, 0.16), (0, 0, 0.08), P["stone_light"], bevel=0.05)
    base.box("body", col, (5.6, 5.0, 5.4), (0, 0.4, 2.85), P["sage_wall"], bevel=0.08)
    base.dentil_course(col, P, 0, -2.18, 5.49, 5.75)
    base.gable_roof("roof", col, 5.8, 5.2, 2.2, (0, 0.4, 5.55), P["roof_slate"], ridge_along_x=True, overhang=0.4)
    base.box("bay_base", col, (2.6, 0.75, 0.65), (-1.1, -2.35, 0.50), P["wood"], bevel=0.03)
    base.box("bay_glass", col, (2.4, 0.55, 1.9), (-1.1, -2.35, 1.75), P["glass"], bevel=0.02)
    base.shopfront(col, P, -1.1, -2.64, 1.75, 2.4, 1.9, P["wood"])
    base.box("bay_top", col, (2.8, 0.95, 0.24), (-1.1, -2.35, 2.80), P["roof_verdigris"], bevel=0.03)
    base.add_door(col, P, (1.4, -2.12, 0.15), 0.0, w=1.05, h=2.05, canopy_mat=P["awn_amber"])
    base.box("sign", col, (3.2, 0.22, 0.55), (0, -2.20, 3.35), P["wood"], bevel=0.03)
    base.add_window(col, P, (-1.2, -2.12, 4.45), 0.0, w=0.95, h=1.15, shutters_mat=P["awn_teal"], flower_box=True)
    base.add_window(col, P, (1.2, -2.12, 4.45), 0.0, w=0.95, h=1.15, shutters_mat=P["awn_teal"], flower_box=True)
    # Open book emblem and brass rules on the walnut fascia.
    for side in (-1, 1):
        base.box("page", col, (.4, .055, .31), (side * .207, -2.33, 3.35),
                 P["trim"], bevel=.015, rot=(0, -side * .18, 0))
        base.box("rule", col, (.86, .045, .045), (side, -2.33, 3.35), P["brass"], bevel=.008)
    for x in (-1.82, -.58):
        base.box("bench_leg", col, (.085, .43, .42), (x, -3.18, .37), P["iron"], bevel=.01)
        base.box("bench_post", col, (.065, .065, .91), (x, -2.97, .615), P["iron"], bevel=.01)
    for i in range(3):
        base.box("seat", col, (1.7, .14, .06), (-1.2, -3.34 + .16 * i, .61), P["wood_warm"], bevel=.012)
        base.box("back", col, (1.7, .055, .115), (-1.2, -3.01, .75 + .14 * i), P["wood_warm"], bevel=.012)
    base.planter(col, P, -2.88, -3.08, .16, 1.05, flowers=True)
    # Display a row of books beside the door.
    base.box("stand", col, (1.1, .54, .68), (2.65, -2.63, .5), P["wood"], bevel=.025)
    for i, color in enumerate(("awn_teal", "awn_red", "awn_cream", "roof_slate", "awn_amber", "awn_teal")):
        h = .37 + .06 * (i % 3)
        base.box("book", col, (.14, .32, h), (2.25 + i * .16, -2.64, .84 + h / 2), P[color], bevel=.008)
    base.box("rail", col, (1.1, .06, .12), (2.65, -2.88, .89), P["wood_warm"], bevel=.01)
    return col


def build_shop_supermarket(P):
    col = base.make_collection("shop_supermarket")
    base.box("lot", col, (15.4, 15.4, 0.18), (0, 0, 0.09), P["stone_light"], bevel=0.06)
    base.box("hall", col, (12.8, 9.8, 5.2), (0, 1.4, 2.75), P["sky_wall"], bevel=0.10)
    base.box("parapet", col, (13.2, 10.2, 0.55), (0, 1.4, 5.55), P["trim"], bevel=0.05)
    # Curved verdigris barrel vault market roof!
    base.cyl("vault", col, 4.6, 4.6, 12.2, (0, 1.4, 5.3), P["roof_verdigris"], segs=18, rot=(0, math.pi * 0.5, 0))
    base.box("facade_glass", col, (10.6, 0.20, 3.2), (0, -3.52, 1.85), P["glass_modern"], bevel=0.02)
    base.box("sign_band", col, (9.4, 0.35, 0.95), (0, -3.65, 4.55), P["awn_amber"], bevel=0.04)
    base.add_striped_awning(col, P, (0, -4.15, 3.55), 11.4, 1.35, P["awn_teal"], P["awn_cream"], stripes=11)
    # Outdoor produce market stalls!
    for sx, mk in [(-4.2, "awn_red"), (0, "awn_amber"), (4.2, "awn_teal")]:
        for dx in (-1, 1):
            base.cyl("stall_post", col, 0.055, 0.055, 1.12, (sx + dx, -5.6, 1.6), P["wood"], segs=8)
        base.box("stall", col, (2.2, 1.2, 0.9), (sx, -5.6, 0.62), P["wood_warm"], bevel=0.03)
        base.box("stall_top", col, (2.5, 1.5, 0.16), (sx, -5.6, 2.15), P[mk], bevel=0.03, rot=(0.2, 0, 0))
    base.add_stylized_tree(col, P, (-6.2, -5.6, 0.18), height=4.2, leaf_mat_key="leaf_olive", seed=1.4)
    base.add_stylized_tree(col, P, (6.2, -5.6, 0.18), height=4.2, leaf_mat_key="leaf_olive", seed=4.5)
    return col


def build_work_tech(P):
    col = base.make_collection("work_tech")
    base.box("lot", col, (15.4, 15.4, 0.18), (0, 0, 0.09), P["stone_light"], bevel=0.06)
    base.box("lawn", col, (13.6, 4.2, 0.22), (0, -5.1, 0.11), P["grass_bright"], bevel=0.04)
    # Cantilevered ivory + cerulean glass tech studio campus
    base.box("wing_a", col, (11.8, 7.6, 6.2), (-0.6, 2.0, 3.25), P["modern_stone"], bevel=0.14)
    base.box("gl_a", col, (10.6, 7.82, 4.2), (-0.6, 2.0, 3.2), P["glass_modern"], bevel=0.02)
    # Cantilevered upper cube shifted forward slightly!
    base.box("wing_b", col, (10.8, 8.6, 6.6), (0.8, 0.2, 9.7), P["ivory"], bevel=0.16)
    base.box("gl_b", col, (9.6, 8.82, 4.6), (0.8, 0.2, 9.8), P["glass_modern"], bevel=0.02)
    base.box("roof_cap", col, (11.2, 9.0, 0.38), (0.8, 0.2, 13.15), P["roof_slate"], bevel=0.04)
    base.box("walk", col, (3.6, 5.85, 0.24), (0, -4.78, 0.12), P["stone_light"])
    base.glazed_entry(col, P, -1.91, 0.24, 3.6, 2.1, "wood_warm")
    for side in (-1, 1):
        base.planter(col, P, side * 3.1, -4.6, 0.22, 2.1)
        for i in range(-4, 5):
            base.box("sunshade", col, (0.13, 0.55, 5.2), (0.8 + i * 1.15, 0.2 + side * 4.51, 9.8),
                     P["wood_warm"], bevel=0.02, rot=(0, 0, 0.36))
        for x, y, z, w in ((-0.6, 2, 3.2, 5.9), (0.8, 0.2, 9.8, 5.4)):
            for dz in (-1.18, 1.18):
                base.box("ribbon", col, (0.14, 6.2, 1.55), (x + side * w, y, z + dz), P["glass_modern"], bevel=0)
            for dy in (-1.55, 0, 1.55):
                base.box("rib", col, (0.32, 0.12, 4.2), (x + side * w, y + dy, z), P["trim"], bevel=0.01)
    # Tilted panels with standoffs down to the roof deck.
    tilt = 0.24
    for x in (-2, 0.8, 3.6):
        base.box("solar", col, (2.2, 5.4, 0.12), (x, 0.2, 14.16), P["iron"], bevel=0.02, rot=(tilt, 0, 0))
        for i in range(-3, 4):
            offset = i * 0.87
            base.box("divider", col, (2.2, 0.04, 0.035), (x, 0.2 + offset * math.cos(tilt), 14.23 + offset * math.sin(tilt)),
                     P["modern_stone"], bevel=0, rot=(tilt, 0, 0))
        for dy in (-2, 2):
            h = 0.82 + dy * math.tan(tilt)
            base.box("rack", col, (1.65, 0.15, h), (x, 0.2 + dy, 13.34 + h / 2), P["iron"], bevel=0)
    base.add_stylized_tree(col, P, (-5.4, -5.1, 0.20), height=4.4, leaf_mat_key="leaf_olive", seed=2.2)
    base.add_stylized_tree(col, P, (5.4, -5.1, 0.20), height=4.1, leaf_mat_key="leaf_blossom", seed=5.5)
    base.add_bench(col, P, (3.1, -5.8, 0.22), 0.0)
    return col


def build_work_service(P):
    col = base.make_collection("work_service")
    base.box("lot", col, (7.4, 7.4, 0.16), (0, 0, 0.08), P["stone_light"], bevel=0.05)
    base.box("body", col, (5.8, 5.0, 6.4), (0, 0.4, 3.35), P["cream"], bevel=0.09)
    base.hip_roof("roof", col, 6.0, 5.2, 1.9, (0, 0.4, 6.55), P["roof_verdigris"], inset_ratio=0.36, overhang=0.42)
    base.add_door(col, P, (0, -2.12, 0.15), 0.0, w=1.25, h=2.15, canopy_mat=P["awn_teal"])
    for z in (4.0, 5.5):
        for wx in (-1.5, 1.5):
            base.add_window(col, P, (wx, -2.12, z), 0.0, w=0.95, h=1.1, shutters_mat=P["roof_slate"])
    base.box("plaque", col, (0.9, 0.12, 0.55), (1.7, -2.14, 1.8), P["brass"], bevel=0.02)
    return col


def build_civic_school(P):
    col = base.make_collection("civic_school")
    base.box("lot", col, (15.4, 15.4, 0.18), (0, 0, 0.09), P["grass_bright"], bevel=0.06)
    base.box("quad", col, (11.2, 5.8, 0.22), (0, -4.4, 0.11), P["gravel"], bevel=0.04)
    base.box("main", col, (12.8, 6.8, 6.6), (0, 2.2, 3.45), P["brick"], bevel=0.10)
    base.box("trim_b", col, (13.2, 7.2, 0.30), (0, 2.2, 6.8), P["trim"], bevel=0.04)
    base.gable_roof("roof", col, 13.0, 7.0, 2.8, (0, 2.2, 6.95), P["roof_slate"], ridge_along_x=True, overhang=0.45)
    # Central ivory clock gable & belfry cupola!
    base.box("tower", col, (3.8, 3.4, 9.2), (0, -0.2, 4.75), P["ivory"], bevel=0.08)
    base.gable_roof("t_roof", col, 4.0, 3.6, 2.2, (0, -0.2, 9.35), P["roof_verdigris"], ridge_along_x=False, overhang=0.35)
    base.cyl("clock", col, 0.85, 0.85, 0.18, (0, -1.96, 7.8), P["trim"], segs=16, rot=(math.pi * 0.5, 0, 0))
    base.cyl("cupola", col, 0.72, 0.1, 2.2, (0, -0.2, 12.2), P["brass"], segs=10, smooth=False)
    base.add_door(col, P, (0, -1.92, 0.20), 0.0, w=1.8, h=2.25)
    for wx in (-4.4, -2.4, 2.4, 4.4):
        for z in (2.1, 4.8):
            base.add_window(col, P, (wx, -1.22, z), 0.0, w=1.05, h=1.35)
    base.add_stylized_tree(col, P, (-5.8, -4.8, 0.18), height=4.8, leaf_mat_key="leaf_olive", seed=3.4)
    base.add_stylized_tree(col, P, (5.8, -4.8, 0.18), height=4.8, leaf_mat_key="leaf_gold", seed=6.8)
    return col


def build_civic_library(P):
    col = base.make_collection("civic_library")
    base.box("lot", col, (15.4, 15.4, 0.20), (0, 0, 0.10), P["stone_light"], bevel=0.06)
    base.box("steps", col, (12.8, 10.6, 0.85), (0, 0.4, 0.52), P["ivory"], bevel=0.05)
    base.box("hall", col, (11.4, 8.8, 6.2), (0, 0.9, 4.0), P["ivory"], bevel=0.10)
    base.box("entab", col, (12.0, 9.6, 0.8), (0, 0.6, 7.4), P["trim"], bevel=0.05)
    # Classical front portico columns!
    for cx in (-4.2, -2.1, 0.0, 2.1, 4.2):
        base.cyl("col", col, 0.34, 0.30, 6.0, (cx, -4.0, 3.95), P["ivory"], segs=12)
    # Verdigris domed reading room rotunda!
    base.cyl("drum", col, 3.6, 3.6, 2.6, (0, 0.9, 8.8), P["cream"], segs=20)
    base.ico_blob("dome", col, 3.6, (1.0, 1.0, 0.72), (0, 0.9, 10.1), P["roof_verdigris"], subdiv=2, seed=0.0)
    base.cyl("lantern", col, 0.65, 0.15, 1.8, (0, 0.9, 13.4), P["brass"], segs=10, smooth=False)
    base.add_door(col, P, (0, -3.52, 0.90), 0.0, w=2.2, h=2.6)
    for wx in (-3.6, 3.6):
        base.add_window(col, P, (wx, -3.52, 3.8), 0.0, w=1.4, h=2.6)
    base.add_stylized_tree(col, P, (-6.2, -5.4, 0.20), height=4.4, leaf_mat_key="leaf_blossom", seed=1.9)
    base.add_stylized_tree(col, P, (6.2, -5.4, 0.20), height=4.4, leaf_mat_key="leaf_blossom", seed=4.2)
    return col


def build_civic_hospital(P):
    col = base.make_collection("civic_hospital")
    base.box("lot", col, (15.4, 15.4, 0.18), (0, 0, 0.09), P["grass_bright"], bevel=0.06)
    base.box("pad", col, (13.4, 12.2, 0.22), (0, 0, 0.11), P["stone_light"], bevel=0.04)
    # Calm ivory & soft sage pavilion
    base.box("base", col, (12.0, 9.2, 4.0), (0, 0.6, 2.15), P["ivory"], bevel=0.10)
    base.box("upper", col, (10.4, 7.6, 6.2), (0, 0.9, 7.25), P["trim"], bevel=0.12)
    base.box("roof", col, (10.8, 8.0, 0.45), (0, 0.9, 10.55), P["sage_wall"], bevel=0.04)
    # Subtle coral medical cross emblem
    base.box("cross_v", col, (0.65, 0.20, 2.1), (0, -3.03, 8.2), P["awn_red"], bevel=0.02)
    base.box("cross_h", col, (2.1, 0.20, 0.65), (0, -3.02, 8.2), P["awn_red"], bevel=0.02)
    base.box("atrium", col, (4.2, 1.4, 3.0), (0, -4.4, 1.65), P["glass_modern"], bevel=0.04)
    base.glazed_entry(col, P, -5.1, 0.22, 4.8, 1.18, "roof_verdigris")
    base.box("path", col, (5, 1.62, 0.23), (0, -6.89, 0.115), P["stone_light"], bevel=0.02)
    for side in (-1, 1):
        base.planter(col, P, side * 3.85, -4.65, 0.22, 2.4, flowers=True)
        base.planter(col, P, side * 2.55, -2.52, 10.78, 4.9)
        base.add_window(col, P, (side * 3.95, -4.02, 2.4), w=2.35, h=1.6)
        for y in (-2.2, 0.6, 3.4):
            base.add_window(col, P, (side * 6.02, y, 2.2), side * math.pi / 2, w=1.8, h=1.65)
        base.box("roof_vent", col, (2.45, 2, 0.95), (side * 1.65, 2.45, 11.22), P["modern_stone"])
        for dx in (-0.55, 0.55):
            base.cyl("fan", col, 0.46, 0.46, 0.10, (side * 1.65 + dx, 2.45, 11.73), P["iron"])
    for z in (5.9, 8.5):
        for side in (-1, 1):
            for y in (-1.4, 0.9, 3.2):
                base.add_window(col, P, (side * 5.22, y, z), side * math.pi / 2, w=1.25, h=1.4)
            for x in (1.35, 3.65):
                base.add_window(col, P, (side * x, 4.72, z), math.pi, w=1.45, h=1.4)
        for wx in (-3.95, -2.0, 2.0, 3.95):
            base.add_window(col, P, (wx, -2.92, z), 0.0, w=1.25, h=1.4)
    base.add_stylized_tree(col, P, (-5.8, -5.4, 0.18), height=4.4, leaf_mat_key="leaf_olive", seed=7.1)
    base.add_stylized_tree(col, P, (5.8, -5.4, 0.18), height=4.4, leaf_mat_key="leaf_sage", seed=8.8)
    return col


def build_civic_sports(P):
    col = base.make_collection("civic_sports")
    base.box("lot", col, (23.4, 15.4, 0.18), (0, 0, 0.09), P["grass_bright"], bevel=0.06)
    # Terracotta oval running track + mint infield pitch
    base.cyl("track", col, 7.2, 7.2, 0.24, (0, 0, 0.12), P["roof_terra"], segs=28)
    base.cyl("pitch", col, 5.4, 5.4, 0.28, (0, 0, 0.14), P["grass_bright"], segs=28)
    base.box("mid_line", col, (0.22, 8.8, 0.30), (0, 0, 0.15), P["trim"], bevel=0.0)
    # North & south arched ivory grandstand canopies
    for sy in (-6.2, 6.2):
        base.box("stand", col, (13.0, 2.2, 1.9), (0, sy, 1.05), P["stone_light"], bevel=0.06)
        base.box("canopy", col, (13.6, 3.0, 0.26), (0, sy * 0.94, 3.45), P["ivory"], bevel=0.04, rot=(sy * 0.025, 0, 0))
    for lx in (-9.2, 9.2):
        for ly in (-5.6, 5.6):
            base.add_lamp_post(col, P, (lx, ly, 0.18), h=6.2)
    return col


def build_transit_stop(P):
    col = base.make_collection("transit_stop")
    base.box("plat", col, (7.4, 4.6, 0.28), (0, 0.6, 0.14), P["stone_light"], bevel=0.05)
    base.box("back", col, (4.8, 0.16, 2.5), (0, 1.8, 1.55), P["glass_modern"], bevel=0.02)
    base.box("roof", col, (5.4, 2.6, 0.22), (0, 1.1, 2.95), P["roof_verdigris"], bevel=0.04, rot=(-0.12, 0, 0))
    for sx in (-2.2, 2.2):
        base.cyl("post", col, 0.10, 0.09, 2.7, (sx, 1.8, 1.55), P["iron"], segs=8)
    base.add_bench(col, P, (0, 1.2, 0.28), 0.0)
    base.add_lamp_post(col, P, (2.8, -0.8, 0.28), h=3.8)
    return col


def run():
    base.clear_scene()
    P = base.init_palette()
    cols = [
        build_house_luxury(P),
        build_apartment_highrise(P),
        build_shop_restaurant(P),
        build_shop_bookstore(P),
        build_shop_supermarket(P),
        build_work_tech(P),
        build_work_service(P),
        build_civic_school(P),
        build_civic_library(P),
        build_civic_hospital(P),
        build_civic_sports(P),
        build_transit_stop(P),
    ]
    exported = []
    for c in cols:
        p = base.export_collection_glb(c, f"{c.name}.glb")
        exported.append((c.name, os.path.getsize(p)))

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, copy=True)
    return exported


if __name__ == "__main__":
    print("EXPANSION EXPORTED:", run())
