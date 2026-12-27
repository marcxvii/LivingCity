"""
Shared High-Craft Architectural Modeling Library for Ember City Phase 2:
Cathedral of Sacred Light (Sagrada Familia x Notre-Dame x Stylized Minimalism)
Blender 5.3.1 (Z-up in Blender -> exported Y-up glTF where Blender +Y = Three.js -Z).
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Quaternion, Euler


def clear_scene_keep_addon():
    """Clear current scene objects/data WITHOUT calling read_factory_settings()."""
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.scene.unit_settings.scale_length = 1.0


def ensure_collection(name, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def make_mat(name, color, roughness=0.72, metallic=0.0, emission=None, emission_strength=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        nt.nodes.clear()
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def apply_box_uv(bm, scale=0.28):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def finish_bm(bm, name, mat, col, smooth=False, uv_scale=0.28, bevel_width=0.0, bevel_segs=1):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel_width > 0 and len(bm.edges) > 0:
        sharp_edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0.0) > 0.35]
        if sharp_edges:
            bmesh.ops.bevel(
                bm, geom=sharp_edges, offset=bevel_width,
                segments=bevel_segs, profile=0.5, affect='EDGES', clamp_overlap=True
            )
    apply_box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


class MeshBatcher:
    """Accumulates geometry per (material_name, smooth) to keep GLB draw calls ultra-low for 60fps 2K."""
    def __init__(self, col, prefix="Cath", uv_scale=0.26):
        self.col = col
        self.prefix = prefix
        self.uv_scale = uv_scale
        self.buckets = {}

    def get(self, mat, smooth=False):
        key = (mat.name, smooth)
        if key not in self.buckets:
            self.buckets[key] = (bmesh.new(), mat, smooth)
        return self.buckets[key][0]

    def add_box(self, center, size, mat, rot_euler=(0, 0, 0), bevel=0.0, smooth=False):
        bm = self.get(mat, smooth)
        sx, sy, sz = size
        m_rot = Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        m_scale = Matrix.Diagonal((sx, sy, sz, 1.0))
        m_trans = Matrix.Translation(Vector(center))
        mat_xform = m_trans @ m_rot @ m_scale
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat_xform)
        if bevel > 0:
            verts = res['verts']
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)

    def add_cylinder(self, p0, p1, r0, r1, segs, mat, smooth=True, cap=True, flutes=0, flute_amp=0.0):
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-4:
            return
        bm = self.get(mat, smooth)
        z_dir = diff.normalized()
        quat = Vector((0, 0, 1)).rotation_difference(z_dir)
        rot_m = quat.to_matrix().to_4x4()

        ring0 = []
        ring1 = []
        for i in range(segs):
            a = (i / segs) * math.tau
            fl = 1.0 + (flute_amp * math.cos(a * flutes) if flutes > 0 else 0.0)
            p_a = Vector((math.cos(a) * r0 * fl, math.sin(a) * r0 * fl, 0.0))
            p_b = Vector((math.cos(a) * r1 * fl, math.sin(a) * r1 * fl, length))
            ring0.append(bm.verts.new(v0 + (rot_m @ p_a)))
            ring1.append(bm.verts.new(v0 + (rot_m @ p_b)))
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new([ring0[i], ring0[j], ring1[j], ring1[i]])
        if cap:
            bm.faces.new(list(reversed(ring0)))
            bm.faces.new(ring1)

    def add_loft(self, rings, mat, smooth=True, cap_start=True, cap_end=True):
        """Loft a list of closed vertex loops (each loop is list of Vector of same length)."""
        bm = self.get(mat, smooth)
        v_rings = [[bm.verts.new(Vector(p)) for p in r] for r in rings]
        n = len(v_rings[0])
        for k in range(len(v_rings) - 1):
            r0, r1 = v_rings[k], v_rings[k + 1]
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new([r0[i], r0[j], r1[j], r1[i]])
        if cap_start:
            bm.faces.new(list(reversed(v_rings[0])))
        if cap_end:
            bm.faces.new(v_rings[-1])

    def add_swept_tube(self, points, radius, segs, mat, smooth=True, taper_end=None, cap=True):
        """Sweep a circular/polygonal rib along a 3D polyline with parallel-transport frames."""
        if len(points) < 2:
            return
        pts = [Vector(p) for p in points]
        bm = self.get(mat, smooth)
        rings = []
        up_ref = Vector((0, 0, 1))
        prev_t = (pts[1] - pts[0]).normalized()
        if abs(prev_t.dot(up_ref)) > 0.92:
            up_ref = Vector((1, 0, 0))
        prev_n = prev_t.cross(up_ref).normalized()
        prev_b = prev_t.cross(prev_n).normalized()

        for idx, p in enumerate(pts):
            if idx == 0:
                t = (pts[1] - pts[0]).normalized()
            elif idx == len(pts) - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t = ((pts[idx] - pts[idx - 1]).normalized() + (pts[idx + 1] - pts[idx]).normalized())
                t = t.normalized() if t.length > 1e-4 else prev_t
            rot_q = prev_t.rotation_difference(t)
            prev_n = (rot_q @ prev_n).normalized()
            prev_b = t.cross(prev_n).normalized()
            prev_t = t
            frac = idx / (len(pts) - 1)
            r = radius if taper_end is None else (radius * (1 - frac) + taper_end * frac)
            ring = []
            for i in range(segs):
                a = (i / segs) * math.tau
                v = p + (prev_n * math.cos(a) + prev_b * math.sin(a)) * r
                ring.append(bm.verts.new(v))
            rings.append(ring)

        for k in range(len(rings) - 1):
            r0, r1 = rings[k], rings[k + 1]
            for i in range(segs):
                j = (i + 1) % segs
                bm.faces.new([r0[i], r0[j], r1[j], r1[i]])
        if cap:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])

    def add_quad(self, p0, p1, p2, p3, mat, smooth=False):
        bm = self.get(mat, smooth)
        vs = [bm.verts.new(Vector(p)) for p in (p0, p1, p2, p3)]
        bm.faces.new(vs)

    def add_tri(self, p0, p1, p2, mat, smooth=False):
        bm = self.get(mat, smooth)
        vs = [bm.verts.new(Vector(p)) for p in (p0, p1, p2)]
        bm.faces.new(vs)

    def add_sphere(self, center, radius, mat, sx=1.0, sy=1.0, sz=1.0, segs=16, rings=10, smooth=True):
        bm = self.get(mat, smooth)
        m = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius, matrix=m)

    def add_disc(self, center, normal, radius, thickness, segs, mat, smooth=False):
        n = Vector(normal).normalized()
        p0 = Vector(center) - n * (thickness * 0.5)
        p1 = Vector(center) + n * (thickness * 0.5)
        self.add_cylinder(p0, p1, radius, radius, segs, mat, smooth=smooth, cap=True)

    def add_pointed_arch_wall(self, origin, axis_u, normal, width, height, spring_z, thickness, mat,
                              arch_w, arch_spring, arch_peak, segs=12):
        """
        Create a solid wall panel containing a true Gothic pointed-arch cutout!
        origin: bottom-center of wall panel.
        axis_u: horizontal unit vector along wall.
        normal: thickness direction unit vector.
        """
        o = Vector(origin)
        u = Vector(axis_u).normalized()
        n = Vector(normal).normalized()
        z = Vector((0, 0, 1))
        hw = width * 0.5
        ahw = arch_w * 0.5
        ht = thickness * 0.5

        # Arch profile from left springing over apex to right springing
        arch_pts_2d = [(-ahw, 0.0), (-ahw, arch_spring)]
        for i in range(1, segs):
            t = i / segs
            # Pointed Gothic quadratic curve left side
            px = -ahw * (1 - t) ** 1.45
            pz = arch_spring + (arch_peak - arch_spring) * (1 - (1 - t) ** 1.85)
            arch_pts_2d.append((px, pz))
        arch_pts_2d.append((0.0, arch_peak))
        for i in range(segs - 1, 0, -1):
            t = i / segs
            px = ahw * (1 - t) ** 1.45
            pz = arch_spring + (arch_peak - arch_spring) * (1 - (1 - t) ** 1.85)
            arch_pts_2d.append((px, pz))
        arch_pts_2d.extend([(ahw, arch_spring), (ahw, 0.0)])

        def pt(ux, uz, nt):
            return o + u * ux + z * uz + n * nt

        bm = self.get(mat, False)
        # Left solid pier block
        self.add_box(pt((-hw - ahw) * 0.5, height * 0.5, 0),
                     (abs(u.x)*(hw-ahw) + abs(n.x)*thickness,
                      abs(u.y)*(hw-ahw) + abs(n.y)*thickness,
                      height), mat)
        # Right solid pier block
        self.add_box(pt((hw + ahw) * 0.5, height * 0.5, 0),
                     (abs(u.x)*(hw-ahw) + abs(n.x)*thickness,
                      abs(u.y)*(hw-ahw) + abs(n.y)*thickness,
                      height), mat)
        # Spandrel strips from arch curve up to top edge (height)
        for i in range(1, len(arch_pts_2d) - 2):
            x0, z0 = arch_pts_2d[i]
            x1, z1 = arch_pts_2d[i + 1]
            # front face
            bm.faces.new([bm.verts.new(pt(x0, z0, ht)), bm.verts.new(pt(x1, z1, ht)),
                          bm.verts.new(pt(x1, height, ht)), bm.verts.new(pt(x0, height, ht))])
            # back face
            bm.faces.new([bm.verts.new(pt(x1, z1, -ht)), bm.verts.new(pt(x0, z0, -ht)),
                          bm.verts.new(pt(x0, height, -ht)), bm.verts.new(pt(x1, height, -ht))])
            # soffit (underside of arch!)
            bm.faces.new([bm.verts.new(pt(x0, z0, -ht)), bm.verts.new(pt(x1, z1, -ht)),
                          bm.verts.new(pt(x1, z1, ht)), bm.verts.new(pt(x0, z0, ht))])
            # top cap
            bm.faces.new([bm.verts.new(pt(x0, height, ht)), bm.verts.new(pt(x1, height, ht)),
                          bm.verts.new(pt(x1, height, -ht)), bm.verts.new(pt(x0, height, -ht))])

    def finalize(self):
        created = []
        for (mat_name, smooth), (bm, mat, sm) in self.buckets.items():
            if len(bm.verts) == 0:
                bm.free()
                continue
            suffix = "S" if sm else "F"
            obj_name = f"{self.prefix}_{mat_name}_{suffix}"
            obj = finish_bm(bm, obj_name, mat, self.col, smooth=sm, uv_scale=self.uv_scale)
            created.append(obj)
        self.buckets.clear()
        return created


def gothic_arch_curve(p_left, p_right, spring_z, peak_z, steps=12):
    """Return 3D points tracing a pointed Gothic arch from p_left (at spring_z) to apex (peak_z) to p_right."""
    pl = Vector((p_left[0], p_left[1], spring_z))
    pr = Vector((p_right[0], p_right[1], spring_z))
    mid = (pl + pr) * 0.5
    pts = []
    for i in range(steps + 1):
        t = i / steps
        # Pointed Gothic profile (exponent 1.45 in X gives sharp lance apex)
        x_w = (1 - t) ** 1.45
        z_w = 1 - (1 - t) ** 1.9
        p = mid.lerp(pl, x_w)
        p.z = spring_z + (peak_z - spring_z) * z_w
        pts.append(p)
    for i in range(steps - 1, -1, -1):
        t = i / steps
        x_w = (1 - t) ** 1.45
        z_w = 1 - (1 - t) ** 1.9
        p = mid.lerp(pr, x_w)
        p.z = spring_z + (peak_z - spring_z) * z_w
        pts.append(p)
    return pts


def add_sagrada_tree_column(b, bx, by, z_floor=0.0, z_knot=14.6, base_r=0.86, top_r=0.64,
                            m_stone=None, m_ivory=None, m_gold=None, m_glow=None):
    """
    Sagrada Familia inspired organic fluted branching tree column (crisp faceted star flutes!):
    - Octagonal stepped plinth base
    - 24-segment 12-flute tapered shaft catching colorful grazing stained-glass light
    - Sculpted ellipsoidal capital knot adorned with 4 circular skylight medallions (warm gold glow!)
    - Brass trim rings framing base, collar, and knot
    """
    # Octagonal stepped plinth
    b.add_cylinder((bx, by, z_floor), (bx, by, z_floor + 0.35), base_r * 1.66, base_r * 1.58, 8, m_stone, smooth=False)
    b.add_cylinder((bx, by, z_floor + 0.35), (bx, by, z_floor + 0.85), base_r * 1.44, base_r * 1.26, 8, m_ivory, smooth=False)
    b.add_cylinder((bx, by, z_floor + 0.85), (bx, by, z_floor + 1.25), base_r * 1.20, base_r * 1.09, 12, m_stone, smooth=False)
    b.add_cylinder((bx, by, z_floor + 1.25), (bx, by, z_floor + 1.40), base_r * 1.12, base_r * 1.06, 16, m_gold, smooth=True)

    # Crisp fluted tapered trunk (24 verts, flat-shaded flutes catch razor-clean light streaks!)
    segs = 24
    levels = 8
    rings = []
    for lv in range(levels):
        t = lv / (levels - 1)
        z = z_floor + 1.38 + t * (z_knot - 1.12 - (z_floor + 1.38))
        r = base_r * (1 - t) + top_r * t + math.sin(t * math.pi) * 0.048 + (0.16 * (t ** 4))
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            fl = 1.0 + 0.135 * math.cos(a * 12)
            ring.append(Vector((bx + math.cos(a) * r * fl, by + math.sin(a) * r * fl, z)))
        rings.append(ring)
    b.add_loft(rings, m_stone, smooth=False)

    # Capital Knot Neck & Sculpted Ellipsoid Medallion Cluster (User Ref 1!)
    b.add_cylinder((bx, by, z_knot - 1.22), (bx, by, z_knot - 0.94), top_r * 1.18, top_r * 1.40, 16, m_gold, smooth=True)
    b.add_sphere((bx, by, z_knot), 1.08, m_ivory, sx=1.20, sy=1.20, sz=0.92, segs=16, rings=10, smooth=False)
    # 4 recessed luminous skylight medallions around the knot
    for k in range(4):
        a = k * (math.pi * 0.5) + math.pi * 0.25
        nx, ny = math.cos(a), math.sin(a)
        mc = (bx + nx * 1.22, by + ny * 1.22, z_knot + 0.04)
        b.add_disc(mc, (nx, ny, 0.10), 0.36, 0.15, 14, m_gold, smooth=True)
        b.add_disc((mc[0] + nx * 0.06, mc[1] + ny * 0.06, mc[2] + 0.01), (nx, ny, 0.10), 0.25, 0.08, 12, m_glow, smooth=True)


def add_star_vault_bay(b, x_half, y0, y1, z_knot=14.6, z_spring_aisle=11.8, z_ridge=31.6, z_wall_top=27.8,
                       m_stone=None, m_ivory=None, m_gold=None, m_glow=None):
    """
    Build one complete breathtaking Sagrada Familia x Gothic Nave Vault Bay between y0 and y1:
    - 4 branching tree limbs rising from each pier knot to vault keystones & ridge!
    - Scalloped hyperboloid ribbed vault canopy with glowing elliptical skylight oculi at the apex!
    - Transverse pointed arches spanning the nave at y0 and y1
    - Clerestory wall framing with bronze ribs
    """
    ym = (y0 + y1) * 0.5
    bay_len = y1 - y0
    # Vault spring points atop the knots
    cl = Vector((-x_half, y0, z_knot + 0.72))
    cr = Vector((x_half, y0, z_knot + 0.72))
    nl = Vector((-x_half, y1, z_knot + 0.72))
    nr = Vector((x_half, y1, z_knot + 0.72))

    # Central apex star bosses (lower cross-center + quarter-bay mini bosses like Ref 1!)
    apex = Vector((0.0, ym, z_ridge))
    apex0 = Vector((0.0, y0, z_ridge - 0.55))
    apex1 = Vector((0.0, y1, z_ridge - 0.55))

    # Sub-branching intermediate crown nodes forming Gaudí's forest canopy!
    ml = Vector((-x_half * 0.44, ym, z_ridge - 2.6))
    mr = Vector((x_half * 0.44, ym, z_ridge - 2.6))
    ml0 = Vector((-x_half * 0.52, y0, z_ridge - 3.6))
    mr0 = Vector((x_half * 0.52, y0, z_ridge - 3.6))
    ml1 = Vector((-x_half * 0.52, y1, z_ridge - 3.6))
    mr1 = Vector((x_half * 0.52, y1, z_ridge - 3.6))

    # Helper to draw graceful arched rib branch (with gold trim underside!)
    def rib_branch(p0, p1, r0, r1, bow=1.2, segs=7):
        pts = []
        for i in range(segs + 1):
            t = i / segs
            p = p0.lerp(p1, t)
            # Graceful upward arch curvature
            p.z += math.sin(t * math.pi) * bow
            pts.append(p)
        b.add_swept_tube(pts, r0, 8, m_ivory, smooth=True, taper_end=r1)
        # Delicate gilded underside spine rib catching warm candle/window bounce
        pts_g = [Vector((p.x, p.y, p.z - r0 * 0.65)) for p in pts]
        b.add_swept_tube(pts_g, r0 * 0.28, 6, m_gold, smooth=True, taper_end=r1 * 0.28)

    # Diagonal forest branches from all 4 knots to central canopy nodes!
    rib_branch(cl, ml, 0.36, 0.24, bow=1.35)
    rib_branch(nl, ml, 0.36, 0.24, bow=1.35)
    rib_branch(cr, mr, 0.36, 0.24, bow=1.35)
    rib_branch(nr, mr, 0.36, 0.24, bow=1.35)

    # Secondary upper branches directly crowning into the central star boss!
    rib_branch(ml, apex, 0.26, 0.20, bow=0.55)
    rib_branch(mr, apex, 0.26, 0.20, bow=0.55)
    rib_branch(ml, apex0, 0.21, 0.18, bow=0.35)
    rib_branch(ml, apex1, 0.21, 0.18, bow=0.35)
    rib_branch(mr, apex0, 0.21, 0.18, bow=0.35)
    rib_branch(mr, apex1, 0.21, 0.18, bow=0.35)

    # Transverse ribs spanning nave cleanly at y0 and y1 (plus side clerestory forks!)
    rib_branch(cl, ml0, 0.38, 0.26, bow=1.2)
    rib_branch(ml0, apex0, 0.26, 0.20, bow=0.55)
    rib_branch(cr, mr0, 0.38, 0.26, bow=1.2)
    rib_branch(mr0, apex0, 0.26, 0.20, bow=0.55)

    # Longitudinal spine ridge connecting bosses
    rib_branch(apex0, apex, 0.24, 0.24, bow=0.25)
    rib_branch(apex, apex1, 0.24, 0.24, bow=0.25)
    rib_branch(ml0, ml, 0.20, 0.20, bow=0.3)
    rib_branch(ml, ml1, 0.20, 0.20, bow=0.3)
    rib_branch(mr0, mr, 0.20, 0.20, bow=0.3)
    rib_branch(mr, mr1, 0.20, 0.20, bow=0.3)

    # Tall slender clerestory columns soaring straight up to wall cornice
    for px, py in [(-x_half, y0), (x_half, y0)]:
        b.add_cylinder((px, py, z_knot + 0.6), (px, py, z_wall_top), 0.34, 0.26, 8, m_stone, smooth=True)
        # Side diagonal branches into clerestory arch spandrels
        s = -1 if px < 0 else 1
        rib_branch(Vector((px, py, z_knot + 0.7)), Vector((px, py + bay_len * 0.5, z_wall_top - 0.6)), 0.28, 0.20, bow=1.1)
        if py > y0 - 0.1:
            rib_branch(Vector((px, y1, z_knot + 0.7)), Vector((px, y1 - bay_len * 0.5, z_wall_top - 0.6)), 0.28, 0.20, bow=1.1)

    # Sculpted vaulted ceiling webbing (hyperboloid faceted shell — luminous ivory catching bounce!)
    # Double-sided thickness via slightly offset lower inner ceiling & upper roof deck
    def web_quad(a, b_, c, d, m=m_ivory):
        b.add_quad(a, b_, c, d, m, smooth=False)

    # Inner soaring canopy shell (normals facing DOWN into nave!)
    wall_l0 = Vector((-x_half, y0, z_wall_top))
    wall_lm = Vector((-x_half, ym, z_wall_top + 1.0))
    wall_l1 = Vector((-x_half, y1, z_wall_top))
    wall_r0 = Vector((x_half, y0, z_wall_top))
    wall_rm = Vector((x_half, ym, z_wall_top + 1.0))
    wall_r1 = Vector((x_half, y1, z_wall_top))

    # Left & Right sloped ceiling webs
    web_quad(wall_lm, wall_l0, ml0, ml, m_ivory)
    web_quad(wall_l1, wall_lm, ml, ml1, m_ivory)
    web_quad(ml, ml0, apex0, apex, m_stone)
    web_quad(ml1, ml, apex, apex1, m_stone)

    web_quad(wall_r0, wall_rm, mr, mr0, m_ivory)
    web_quad(wall_rm, wall_r1, mr1, mr, m_ivory)
    web_quad(mr0, mr, apex, apex0, m_stone)
    web_quad(mr, mr1, apex1, apex, m_stone)

    # Ornate Sagrada Família Hyperboloid Skylight Bosses (Keystone oculi with warm celestial light!)
    for node_pos, rad in [(apex, 1.38), (ml, 0.78), (mr, 0.78), (apex0, 0.98)]:
        b.add_cylinder((node_pos.x, node_pos.y, node_pos.z - 0.28),
                       (node_pos.x, node_pos.y, node_pos.z + 0.85),
                       rad * 1.16, rad * 0.82, 12, m_ivory, smooth=False)
        b.add_cylinder((node_pos.x, node_pos.y, node_pos.z - 0.42),
                       (node_pos.x, node_pos.y, node_pos.z - 0.24),
                       rad * 0.86, rad * 0.96, 12, m_gold, smooth=True)
        b.add_disc((node_pos.x, node_pos.y, node_pos.z - 0.44), (0, 0, -1), rad * 0.68, 0.08, 12, m_glow, smooth=True)
        # Starburst rays sculpted into the gilded boss collar (like Ref 1!)
        for k in range(8):
            a = (k / 8.0) * math.tau
            p0 = (node_pos.x + math.cos(a) * rad * 0.70, node_pos.y + math.sin(a) * rad * 0.70, node_pos.z - 0.36)
            p1 = (node_pos.x + math.cos(a) * rad * 1.65, node_pos.y + math.sin(a) * rad * 1.65, node_pos.z - 0.10)
            b.add_cylinder(p0, p1, 0.095, 0.03, 5, m_gold, smooth=False)


def add_pointed_lancet_window(b, center, normal, width, height, m_stone, m_gold, m_glass,
                              mullions=2, with_rosette=True, depth=0.85):
    """
    Build a breathtaking Gothic stained-glass lancet window with recessed stone archivolts,
    slender stone mullions, trefoil-inspired top circle rosette, and glowing glass pane!
    """
    c = Vector(center)
    n = Vector(normal).normalized()
    z = Vector((0, 0, 1))
    u = z.cross(n).normalized()
    hw = width * 0.5
    spring_z = c.z + height * 0.12
    peak_z = c.z + height * 0.5
    bot_z = c.z - height * 0.5

    # Luminous glass sheet slightly recessed inside frame
    glass_c = c - n * (depth * 0.18)
    # Bottom rectangular glass
    b.add_quad(
        glass_c - u * hw + z * (bot_z - c.z),
        glass_c + u * hw + z * (bot_z - c.z),
        glass_c + u * hw + z * (spring_z - c.z),
        glass_c - u * hw + z * (spring_z - c.z),
        m_glass,
    )
    # Pointed top glass fan
    arch_pts = gothic_arch_curve(
        glass_c - u * hw, glass_c + u * hw, spring_z, peak_z, steps=10
    )
    apex = arch_pts[len(arch_pts) // 2]
    # Center-top fill triangles
    base_mid = Vector((glass_c.x, glass_c.y, spring_z))
    for i in range(len(arch_pts) - 1):
        b.add_tri(base_mid, arch_pts[i], arch_pts[i + 1], m_glass)

    # Outer splayed stone archivolt molding (rich shadows!)
    for layer_scale, offset_n, rad in [(1.0, 0.0, 0.24), (1.06, 0.28, 0.22)]:
        pts = gothic_arch_curve(
            c + n * offset_n - u * (hw * layer_scale),
            c + n * offset_n + u * (hw * layer_scale),
            spring_z, peak_z + (layer_scale - 1.0) * 1.4, steps=12
        )
        b.add_swept_tube(pts, rad, 6, m_stone, smooth=False)
        # vertical stone jambs
        for s in (-1, 1):
            jp0 = c + n * offset_n + u * (s * hw * layer_scale)
            jp0.z = bot_z
            jp1 = Vector((jp0.x, jp0.y, spring_z))
            b.add_cylinder(jp0, jp1, rad, rad, 6, m_stone, smooth=False)

    # Sill ledge with gold accent lip
    sill_p = Vector((c.x, c.y, bot_z)) + n * 0.16
    b.add_box(sill_p, (abs(u.x)*(width+0.7)+abs(n.x)*(depth+0.35),
                       abs(u.y)*(width+0.7)+abs(n.y)*(depth+0.35), 0.34), m_stone)

    # Interior vertical slender mullions & cross transoms
    for m_i in range(1, mullions + 1):
        frac = -1.0 + 2.0 * m_i / (mullions + 1)
        mp0 = c + u * (frac * hw)
        mp0.z = bot_z
        # Stop at arch height nicely
        mp1 = Vector((mp0.x, mp0.y, spring_z + (peak_z - spring_z) * (1 - abs(frac) ** 1.6) - 0.15))
        b.add_cylinder(mp0, mp1, 0.10, 0.085, 6, m_stone, smooth=False)
    for tz in [bot_z + height * 0.32, spring_z]:
        tp0 = c - u * hw; tp0.z = tz
        tp1 = c + u * hw; tp1.z = tz
        b.add_cylinder(tp0, tp1, 0.08, 0.08, 6, m_gold, smooth=False)

    # Upper circular tracery rosette wheel (classic High Gothic!)
    if with_rosette:
        r_rad = min(width * 0.28, (peak_z - spring_z) * 0.34)
        rc = Vector((c.x, c.y, spring_z + (peak_z - spring_z) * 0.42))
        ring_pts = []
        for k in range(17):
            a = (k / 16.0) * math.tau
            ring_pts.append(rc + u * (math.cos(a) * r_rad) + z * (math.sin(a) * r_rad))
        b.add_swept_tube(ring_pts, 0.095, 6, m_stone, smooth=False, cap=False)
        for k in range(6):
            a = (k / 6.0) * math.tau
            b.add_cylinder(rc, rc + u * (math.cos(a) * r_rad) + z * (math.sin(a) * r_rad),
                           0.055, 0.055, 5, m_gold, smooth=False)


def add_rose_window(b, center, normal, radius, m_stone, m_gold, m_glass_outer, m_glass_inner,
                    spokes=12, outer_depth=1.1, is_dual_sided=True):
    """
    Build a breathtaking monumental Gothic Rose Window (Notre-Dame x Bastion Ref 6!):
    - Thick outer sculpted stone frame collar & inner concentric wheel rings
    - 12 radial gilded mullions + 24 outer lancet petal tracery divisions
    - Inner glowing sunlit core glass + rich colored outer stained glass petal band!
    """
    c = Vector(center)
    n = Vector(normal).normalized()
    z = Vector((0, 0, 1))
    u = z.cross(n).normalized()
    if u.length < 1e-4:
        u = Vector((1, 0, 0))
    v = n.cross(u).normalized()

    # Outer glowing stained glass disc & inner luminous core
    b.add_disc(c, n, radius * 0.98, 0.14, 32, m_glass_outer, smooth=True)
    b.add_disc(c + n * 0.02, n, radius * 0.42, 0.16, 24, m_glass_inner, smooth=True)
    if is_dual_sided:
        b.add_disc(c - n * 0.02, n, radius * 0.42, 0.16, 24, m_glass_inner, smooth=True)

    # Outer deep stepped stone collar ring
    for ring_r, tube_r, mat_r, n_off in [
        (radius * 1.03, radius * 0.105, m_stone, 0.0),
        (radius * 0.96, radius * 0.052, m_stone, 0.18),
        (radius * 0.72, radius * 0.036, m_gold, 0.16),
        (radius * 0.42, radius * 0.044, m_stone, 0.20),
        (radius * 0.16, radius * 0.032, m_gold, 0.22),
    ]:
        for side in ([-1, 1] if is_dual_sided and n_off > 0 else [1]):
            pts = []
            segs = 32
            for k in range(segs + 1):
                a = (k / segs) * math.tau
                pts.append(c + n * (n_off * side) + u * (math.cos(a) * ring_r) + v * (math.sin(a) * ring_r))
            b.add_swept_tube(pts, tube_r, 6, mat_r, smooth=False, cap=False)

    # 12 primary radial stone mullions + 12 secondary outer petal spokes!
    sides = [-1, 1] if is_dual_sided else [1]
    for side in sides:
        off = n * (0.19 * side)
        for k in range(spokes):
            a = (k / spokes) * math.tau
            d = u * math.cos(a) + v * math.sin(a)
            b.add_cylinder(c + off + d * (radius * 0.14), c + off + d * (radius * 1.00),
                           radius * 0.028, radius * 0.034, 6, m_stone, smooth=False)
            # Petal foil loop near outer rim
            a_mid = ((k + 0.5) / spokes) * math.tau
            dm = u * math.cos(a_mid) + v * math.sin(a_mid)
            b.add_cylinder(c + off + dm * (radius * 0.42), c + off + dm * (radius * 0.99),
                           radius * 0.018, radius * 0.024, 5, m_gold, smooth=False)
            # Outer gothic pointed trefoil medallion
            pc = c + off + dm * (radius * 0.84)
            b.add_disc(pc, n, radius * 0.068, 0.12, 8, m_glass_inner, smooth=True)
            b.add_cylinder(pc - n * 0.05, pc + n * 0.05, radius * 0.088, radius * 0.088, 8, m_stone, smooth=False)


def add_gothic_pew(b, cx, cy, z_floor=0.0, width=4.2, depth=0.72, m_wood=None, m_gold=None, m_cushion=None):
    """
    Crafted Gothic walnut cathedral pew (Ref 5 inspired):
    - Shaped paneled side cheek-ends with chamfered armrests and fleur-de-lis/pointed crest finials
    - Sloped plank seat with plush muted fabric cushion pad
    - High paneled backrest with Gothic vertical lancet grooves and carved crenelated top rail
    - Front kneeling rail
    """
    hw = width * 0.5
    # Side carved cheek-end panels (facing +Y toward altar!)
    for sx in (-hw + 0.045, hw - 0.045):
        b.add_box((cx + sx, cy, z_floor + 0.42), (0.09, 0.72, 0.84), m_wood, bevel=0.015)
        b.add_box((cx + sx, cy - 0.25, z_floor + 0.78), (0.09, 0.22, 0.72), m_wood, bevel=0.015)
        # Carved Gothic spire finial on cheek-end top
        b.add_cylinder((cx + sx, cy - 0.25, z_floor + 1.14), (cx + sx, cy - 0.25, z_floor + 1.32),
                       0.068, 0.012, 4, m_gold, smooth=False)
        # Armrest molding
        b.add_box((cx + sx, cy + 0.05, z_floor + 0.68), (0.115, 0.62, 0.048), m_wood, bevel=0.01)

    # Seat slab + plush muted cushion strip
    b.add_box((cx, cy + 0.06, z_floor + 0.46), (width - 0.14, 0.46, 0.055), m_wood, bevel=0.01)
    if m_cushion:
        b.add_box((cx, cy + 0.07, z_floor + 0.505), (width - 0.20, 0.40, 0.042), m_cushion, bevel=0.016)

    # High paneled backrest (angled slightly back toward -Y)
    b.add_box((cx, cy - 0.22, z_floor + 0.82), (width - 0.14, 0.062, 0.76), m_wood, rot_euler=(-0.10, 0, 0), bevel=0.01)
    # Top carved Gothic crest rail + gilded inlay strip
    b.add_box((cx, cy - 0.255, z_floor + 1.21), (width - 0.04, 0.095, 0.075), m_wood, bevel=0.012)
    b.add_box((cx, cy - 0.255, z_floor + 1.16), (width - 0.16, 0.078, 0.018), m_gold)
    # Gothic pointed crest teeth along backrest top rail
    n_teeth = max(6, int(width * 3.2))
    for i in range(n_teeth):
        tx = cx - hw + 0.28 + i * ((width - 0.56) / max(1, n_teeth - 1))
        b.add_cylinder((tx, cy - 0.255, z_floor + 1.245), (tx, cy - 0.255, z_floor + 1.335),
                       0.042, 0.008, 4, m_wood, smooth=False)

    # Lower modesty board & kneeler rail behind pew
    b.add_box((cx, cy - 0.18, z_floor + 0.24), (width - 0.16, 0.04, 0.34), m_wood)
    b.add_box((cx, cy - 0.52, z_floor + 0.13), (width - 0.22, 0.16, 0.048), m_wood, bevel=0.01)
    for sx in (-hw + 0.45, 0.0, hw - 0.45):
        b.add_box((cx + sx, cy - 0.52, z_floor + 0.065), (0.05, 0.14, 0.13), m_wood)


def add_hanging_brazier(b, cx, cy, z_ceil, z_hang, m_iron, m_gold, m_flame, radius=0.68):
    """Wrought-iron & gilded brass sanctuary chandelier/brazier with scalloped bowl & anchored chain."""
    # Suspension chain rod anchored cleanly into ceiling/arch above
    b.add_cylinder((cx, cy, z_hang + 1.25), (cx, cy, z_ceil), 0.032, 0.032, 6, m_iron, smooth=False)
    # Ceiling rose boss
    b.add_cylinder((cx, cy, z_ceil - 0.18), (cx, cy, z_ceil + 0.05), 0.22, 0.10, 8, m_gold, smooth=False)
    # Crown ring
    b.add_cylinder((cx, cy, z_hang + 1.15), (cx, cy, z_hang + 1.32), 0.24, 0.14, 8, m_gold, smooth=False)
    # 4 diagonal suspension chains
    for k in range(4):
        a = k * (math.pi * 0.5) + math.pi * 0.25
        p_bot = (cx + math.cos(a) * radius * 0.96, cy + math.sin(a) * radius * 0.96, z_hang + 0.16)
        p_top = (cx + math.cos(a) * 0.14, cy + math.sin(a) * 0.14, z_hang + 1.22)
        b.add_cylinder(p_bot, p_top, 0.022, 0.022, 5, m_gold, smooth=False)
    # Open gilded-brass wheel hoop & slender bronze under-filigree (much lighter & more refined!)
    b.add_cylinder((cx, cy, z_hang - 0.04), (cx, cy, z_hang + 0.18), radius * 0.88, radius * 1.04, 16, m_gold, smooth=False)
    b.add_cylinder((cx, cy, z_hang + 0.01), (cx, cy, z_hang + 0.12), radius * 1.06, radius * 1.06, 16, m_iron, smooth=False)
    # Graceful tapered shallow bronze cup (not a bulky black diamond!)
    b.add_cylinder((cx, cy, z_hang - 0.26), (cx, cy, z_hang - 0.04), radius * 0.42, radius * 0.86, 12, m_iron, smooth=False)
    b.add_cylinder((cx, cy, z_hang - 0.48), (cx, cy, z_hang - 0.26), 0.04, radius * 0.36, 8, m_gold, smooth=False)
    # 8 candle cups & warm glowing flames ringing the hoop
    for k in range(8):
        a = (k / 8.0) * math.tau
        px, py = cx + math.cos(a) * (radius * 0.97), cy + math.sin(a) * (radius * 0.97)
        b.add_cylinder((px, py, z_hang + 0.18), (px, py, z_hang + 0.26), 0.068, 0.072, 6, m_gold, smooth=False)
        b.add_cylinder((px, py, z_hang + 0.26), (px, py, z_hang + 0.46), 0.036, 0.028, 6, m_flame, smooth=True)
    # Warm glowing alabaster inner lantern core
    b.add_sphere((cx, cy, z_hang + 0.16), radius * 0.36, m_flame, sx=1.0, sy=1.0, sz=0.72, segs=12, rings=8, smooth=True)


def add_banner(b, cx, cy, z_top, width, length, m_fabric, m_gold, rot_z=0.0):
    """Hanging vertical Gothic liturgical banner (Ref 6!) with bronze crossbar & pointed swallowtail."""
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    def pt(lx, ly, lz):
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, z_top + lz)
    # Crossbar & finials
    b.add_cylinder(pt(-width * 0.62, 0, 0), pt(width * 0.62, 0, 0), 0.055, 0.055, 8, m_gold)
    b.add_sphere(pt(-width * 0.65, 0, 0), 0.09, m_gold, segs=8, rings=6)
    b.add_sphere(pt(width * 0.65, 0, 0), 0.09, m_gold, segs=8, rings=6)
    # Fabric body (front+back thickness via thin box + pointed tip + gold trim borders)
    hw = width * 0.48
    body_l = length * 0.78
    b.add_box(pt(0, 0, -body_l * 0.5 - 0.06), (hw * 2, 0.035, body_l), m_fabric, rot_euler=(0, 0, rot_z))
    b.add_box(pt(-hw + 0.06, 0, -body_l * 0.5 - 0.06), (0.075, 0.048, body_l), m_gold, rot_euler=(0, 0, rot_z))
    b.add_box(pt(hw - 0.06, 0, -body_l * 0.5 - 0.06), (0.075, 0.048, body_l), m_gold, rot_euler=(0, 0, rot_z))
    # Pointed Gothic tail chevron
    p_l = pt(-hw, 0, -body_l - 0.06)
    p_r = pt(hw, 0, -body_l - 0.06)
    p_tip = pt(0, 0, -length - 0.06)
    b.add_tri(p_l, p_r, p_tip, m_fabric)
    b.add_tri(p_r, p_l, p_tip, m_fabric)
    b.add_cylinder(p_l, p_tip, 0.04, 0.04, 5, m_gold)
    b.add_cylinder(p_r, p_tip, 0.04, 0.04, 5, m_gold)
    # Stylized sun/diamond crest emblem near center
    b.add_box(pt(0, 0.025, -length * 0.42), (width * 0.24, 0.02, width * 0.24), m_gold, rot_euler=(0, math.pi * 0.25, rot_z))
    b.add_box(pt(0, -0.025, -length * 0.42), (width * 0.24, 0.02, width * 0.24), m_gold, rot_euler=(0, math.pi * 0.25, rot_z))


def add_votive_candle_stand(b, cx, cy, z_floor, m_iron, m_gold, m_wax, m_flame_on,
                            lit_flags=None, rot_z=0.0):
    """
    Two-tier wrought-iron votive prayer candle stand (Ref 4 emotional candle clusters!).
    Returns world positions of candle flames so Three.js can animate/interact with them.
    """
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    def loc(lx, ly, lz):
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, z_floor + lz)

    # Legs & frame
    for lx in (-0.82, 0.82):
        for ly in (-0.28, 0.28):
            b.add_cylinder(loc(lx, ly, 0.0), loc(lx, ly, 0.92), 0.025, 0.022, 6, m_iron)
        b.add_box(loc(lx, 0, 0.92), (0.04, 0.64, 0.04), m_iron, rot_euler=(0, 0, rot_z))
    # Two tiered brass drip trays
    b.add_box(loc(0, 0.14, 0.92), (1.82, 0.32, 0.045), m_gold, rot_euler=(0, 0, rot_z))
    b.add_box(loc(0, -0.14, 1.08), (1.82, 0.30, 0.045), m_gold, rot_euler=(0, 0, rot_z))
    b.add_box(loc(0, 0, 0.28), (1.72, 0.42, 0.03), m_iron, rot_euler=(0, 0, rot_z))

    candle_spots = []
    idx = 0
    for row_y, row_z in [(0.14, 0.945), (-0.14, 1.105)]:
        for col_i in range(7):
            lx = -0.66 + col_i * 0.22
            ch = 0.12 + ((col_i * 3 + idx) % 4) * 0.032
            b.add_cylinder(loc(lx, row_y, row_z), loc(lx, row_y, row_z + ch), 0.028, 0.025, 8, m_wax, smooth=True)
            is_lit = True if lit_flags is None else lit_flags[idx % len(lit_flags)]
            if is_lit and m_flame_on is not None:
                pass # Flames rendered dynamically in Three.js so player can click/press E to light unlit candles!
            candle_spots.append({
                "blender_pos": loc(lx, row_y, row_z + ch + 0.02),
                "lit": is_lit,
            })
            idx += 1
    return candle_spots


def add_sculpted_angel_altar(b, cx, cy, z_floor, m_stone, m_ivory, m_gold, m_glow):
    """
    Monumental stylized angelic/winged figure hovering above the Sacred Light altar (Ref 5 inspiration!).
    Sculpted sleek silhouettes — tapered robe, faceted draped wings soaring outward, halo ring, chalice.
    """
    # Stepped alabaster pedestal
    b.add_cylinder((cx, cy, z_floor), (cx, cy, z_floor + 0.45), 1.95, 1.72, 8, m_stone, smooth=False)
    b.add_cylinder((cx, cy, z_floor + 0.45), (cx, cy, z_floor + 1.15), 1.38, 1.05, 8, m_ivory, smooth=False)
    b.add_cylinder((cx, cy, z_floor + 1.15), (cx, cy, z_floor + 1.30), 1.18, 1.10, 12, m_gold, smooth=True)

    zb = z_floor + 1.30
    # Flowing stylized robe (fluted multi-ring loft)
    robe_rings = []
    for lv, (rz, rx, ry) in enumerate([
        (0.0, 0.88, 0.62), (1.0, 0.72, 0.50), (2.2, 0.50, 0.36),
        (3.2, 0.38, 0.28), (4.0, 0.56, 0.32), (4.4, 0.22, 0.20)
    ]):
        ring = []
        for i in range(12):
            a = (i / 12.0) * math.tau
            fold = 1.0 + 0.09 * math.cos(a * 6)
            ring.append(Vector((cx + math.cos(a) * rx * fold, cy + math.sin(a) * ry * fold, zb + rz)))
        robe_rings.append(ring)
    b.add_loft(robe_rings, m_ivory, smooth=True)
    # Sculpted head & gentle mantle hood
    b.add_sphere((cx, cy + 0.05, zb + 4.82), 0.34, m_ivory, sx=0.92, sy=0.95, sz=1.12, segs=14, rings=10)
    # Raised arms cradling a glowing sacred ember sphere
    for s in (-1, 1):
        b.add_swept_tube([
            (cx + s * 0.48, cy, zb + 3.85),
            (cx + s * 0.92, cy - 0.35, zb + 3.35),
            (cx + s * 0.36, cy - 0.68, zb + 3.55),
        ], 0.13, 8, m_ivory, smooth=True, taper_end=0.08)
    b.add_sphere((cx, cy - 0.68, zb + 3.68), 0.34, m_glow, segs=14, rings=10, smooth=True)

    # Radiant Gilded Halo Sunburst behind head!
    hc = Vector((cx, cy + 0.25, zb + 4.85))
    pts = [hc + Vector((math.cos(k / 24 * math.tau) * 1.15, 0, math.sin(k / 24 * math.tau) * 1.15)) for k in range(25)]
    b.add_swept_tube(pts, 0.065, 6, m_gold, smooth=True, cap=False)
    for k in range(12):
        a = (k / 12.0) * math.tau
        rl = 1.65 if k % 2 == 0 else 1.25
        b.add_cylinder(hc + Vector((math.cos(a) * 0.48, 0, math.sin(a) * 0.48)),
                       hc + Vector((math.cos(a) * rl, 0, math.sin(a) * rl)),
                       0.045, 0.012, 4, m_gold, smooth=False)

    # Dramatic Stylized Layered Golden Wings sweeping 6.8m wide!
    for s in (-1, 1):
        for f_i in range(7):
            frac = f_i / 6.0
            p0 = (cx + s * 0.32, cy + 0.28, zb + 3.75 - frac * 0.55)
            p_mid = (cx + s * (1.85 + frac * 0.35), cy + 0.52, zb + 5.15 - frac * 1.25)
            p_tip = (cx + s * (3.55 - frac * 0.72), cy + 0.75, zb + 6.40 - frac * 3.15)
            b.add_swept_tube([p0, p_mid, p_tip], 0.14 - frac * 0.03, 5, m_gold, smooth=False, taper_end=0.025)
            # Inner translucent/ivory feather vane connecting adjacent shafts
            if f_i < 6:
                nf = (f_i + 1) / 6.0
                np_mid = (cx + s * (1.85 + nf * 0.35), cy + 0.52, zb + 5.15 - nf * 1.25)
                np_tip = (cx + s * (3.55 - nf * 0.72), cy + 0.75, zb + 6.40 - nf * 3.15)
                b.add_quad(p0, p_mid, np_mid, (cx + s * 0.32, cy + 0.28, zb + 3.75 - nf * 0.55), m_ivory)
                b.add_quad(p_mid, p_tip, np_tip, np_mid, m_gold)


def add_pipe_organ(b, cx, cy, z_base, m_wood, m_gold, m_metal, m_glow):
    """
    Monumental Gothic Cathedral Pipe Organ perched in the West Narthex Loft:
    Split into twin soaring towers framing a central low console so the colossal
    West Rose Window above shines majestically down the nave!
    """
    # Carved walnut loft gallery balcony floor & gothic balustrade railing
    b.add_box((cx, cy, z_base - 0.35), (15.4, 5.2, 0.7), m_wood, bevel=0.03)
    b.add_box((cx, cy + 2.48, z_base + 0.55), (15.4, 0.26, 1.15), m_wood, bevel=0.02)
    b.add_box((cx, cy + 2.48, z_base + 1.14), (15.6, 0.34, 0.12), m_gold, bevel=0.01)
    for k in range(-12, 13):
        bx = cx + k * 0.60
        b.add_cylinder((bx, cy + 2.52, z_base + 0.05), (bx, cy + 2.52, z_base + 1.08), 0.045, 0.045, 6, m_gold)

    # Twin Outer Organ Towers (each housing soaring graduated tin/gold pipes!)
    for side in (-1, 1):
        ox = cx + side * 4.85
        # Deep sculpted Gothic walnut cabinet base
        b.add_box((ox, cy + 0.55, z_base + 2.2), (3.8, 2.2, 4.4), m_wood, bevel=0.04)
        b.add_box((ox, cy + 1.65, z_base + 4.45), (4.2, 0.65, 0.38), m_gold, bevel=0.02)
        # Stepped facade pipe array (11 graduated silver-tin pipes per tower!)
        for i in range(11):
            frac = abs(i - 5) / 5.0
            px = ox + (i - 5) * 0.31
            ph = 6.8 - frac * 2.5
            pr = 0.125 - frac * 0.032
            b.add_cylinder((px, cy + 1.48, z_base + 4.6), (px, cy + 1.48, z_base + 4.6 + ph),
                           pr, pr, 10, m_metal if i % 2 == 0 else m_gold, smooth=True)
        # Carved Gothic spire-crown hood over each tower
        b.add_box((ox, cy + 0.55, z_base + 10.6), (3.9, 2.3, 1.3), m_wood, bevel=0.04)
        b.add_cylinder((ox, cy + 1.15, z_base + 11.25), (ox, cy + 1.15, z_base + 14.4), 1.45, 0.08, 4, m_wood, smooth=False)
        for sp_x in (-1.65, 1.65):
            b.add_cylinder((ox + sp_x, cy + 1.55, z_base + 11.2), (ox + sp_x, cy + 1.55, z_base + 13.5),
                           0.28, 0.03, 6, m_gold, smooth=False)

    # Low center console positive organ linking twin towers (stays below Rose Window center!)
    b.add_box((cx, cy + 0.75, z_base + 1.65), (5.6, 1.8, 3.3), m_wood, bevel=0.03)
    for i in range(13):
        frac = abs(i - 6) / 6.0
        px = cx + (i - 6) * 0.36
        ph = 2.6 + frac * 1.4
        b.add_cylinder((px, cy + 1.58, z_base + 3.25), (px, cy + 1.58, z_base + 3.25 + ph),
                       0.095, 0.095, 8, m_metal, smooth=True)
    # Warm console keydesk reading lamp accent
    b.add_box((cx, cy + 1.65, z_base + 1.85), (2.2, 0.25, 0.14), m_glow)
