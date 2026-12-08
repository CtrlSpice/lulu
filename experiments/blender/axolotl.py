"""Chubby axolotl, sitting like the big bear in the reference sheet, rendered as sketchy pencil lines with Freestyle.

Run: blender -b -P axolotl.py -- <output.png>
"""
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/axolotl.png'
LEAD = (0.055, 0.038, 0.032)

# ---------- scene reset ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, colour):
    """Flat colour (emission only), so the render is plain paper with pencil lines on top."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*colour, 1)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(em.outputs[0], out.inputs[0])
    return m


PAPER_MAT = material('paper', (0.99, 0.985, 0.97))
INK_MAT = material('ink', LEAD)


def finish(obj, mat=PAPER_MAT, subdiv=2):
    obj.data.materials.append(mat)
    if subdiv:
        mod = obj.modifiers.new('smooth', 'SUBSURF')
        mod.levels = subdiv
        mod.render_levels = subdiv
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def lathe(name, profile, segments=48, shape=None):
    """Surface of revolution around Z from (radius, z) profile points; `shape(x, y, z)` can then bend it."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        ring = []
        for i in range(segments):
            a = 2 * math.pi * i / segments
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    if shape:
        for v in bm.verts:
            v.co = Vector(shape(*v.co))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    scene.collection.objects.link(obj)
    return obj


def blob(name, loc, scale, rot=(0, 0, 0), mat=PAPER_MAT):
    """An ellipsoid: the sausage-like limb shape."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = [math.radians(a) for a in rot]
    return finish(obj, mat, 1)


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------- body and head: one bell shape ----------
# Character faces -Y (towards the camera side). Profile: (radius, height).
profile = [(0.02, 0.0), (0.58, 0.02), (0.84, 0.14), (0.92, 0.40), (0.88, 0.72), (0.76, 1.05),
           (0.66, 1.32), (0.61, 1.54), (0.54, 1.74), (0.40, 1.91), (0.20, 2.00), (0.02, 2.02)]


def bell(x, y, z):
    # Broad, flat axolotl head: wider side to side and a little flatter front to back near the top.
    head = smoothstep(1.3, 1.85, z)
    x *= 1 + 0.14 * head
    y *= 1 - 0.08 * head
    # Belly sags forward low down; the back is straighter.
    if y < 0:
        y *= 1 + 0.2 * smoothstep(0.1, 0.6, z) * (1 - smoothstep(0.8, 1.3, z))
    else:
        y *= 0.9
    # Lean slightly forward and to her left, for gesture.
    return (x + 0.05 * z, y - 0.06 * z, z)


body = finish(lathe('body', profile, shape=bell))

# ---------- limbs: simple sausages ----------
blob('front_leg_R', (0.30, -1.02, 0.40), (0.17, 0.18, 0.40), (18, 0, -6))
blob('front_paw_R', (0.32, -1.16, 0.07), (0.15, 0.17, 0.08), (0, 0, -10))
blob('front_leg_L', (-0.24, -1.04, 0.38), (0.16, 0.17, 0.38), (20, 0, 6))
blob('front_paw_L', (-0.26, -1.18, 0.07), (0.14, 0.16, 0.08), (0, 0, 10))
blob('haunch_R', (0.70, -0.30, 0.30), (0.30, 0.40, 0.30), (0, 0, -20))
blob('foot_R', (0.80, -0.66, 0.06), (0.13, 0.22, 0.06), (0, 0, -25))
blob('haunch_L', (-0.66, -0.28, 0.29), (0.28, 0.38, 0.29), (0, 0, 20))
blob('foot_L', (-0.74, -0.64, 0.06), (0.12, 0.21, 0.06), (0, 0, 25))

# ---------- tail: thick at the base, curling round the seat on the ground ----------
curve = bpy.data.curves.new('tail_curve', 'CURVE')
curve.dimensions = '3D'
spline = curve.splines.new('BEZIER')
pts = [((0.0, 0.70, 0.18), 1.0), ((0.80, 0.62, 0.12), 0.85), ((1.20, 0.05, 0.09), 0.62), ((1.05, -0.62, 0.07), 0.38), ((0.70, -0.95, 0.06), 0.16)]
spline.bezier_points.add(len(pts) - 1)
for bp, (co, radius) in zip(spline.bezier_points, pts):
    bp.co = co
    bp.handle_left_type = bp.handle_right_type = 'AUTO'
    bp.radius = radius
curve.bevel_depth = 0.2
curve.bevel_resolution = 6
curve.resolution_u = 24
tail_obj = bpy.data.objects.new('tail', curve)
scene.collection.objects.link(tail_obj)
bpy.context.view_layer.objects.active = tail_obj
tail_obj.select_set(True)
bpy.ops.object.convert(target='MESH')
tail_obj = bpy.context.active_object
tail_obj.scale = (1, 1, 0.8)
finish(tail_obj, PAPER_MAT, 1)

# ---------- gills: three soft fronds on each side, fanning back from behind the head ----------
def frond(name, base, direction, length, width):
    """A flat frond: narrow at the base, widest past the middle, rounded at the tip, with soft scallops along both edges."""
    outline = []
    n = 40
    for side in (1, -1):
        rng = range(n + 1) if side == 1 else range(n, -1, -1)
        for i in rng:
            t = i / n
            w = width * (math.sin(math.pi * min(1.0, t * 0.9 + 0.05)) ** 0.45) * (0.45 + 0.55 * t ** 0.4)
            w *= 1 + 0.1 * abs(math.sin(t * math.pi * 4))
            outline.append((t * length, side * w))
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, 0)) for x, y in outline]
    bm.faces.new(verts)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    scene.collection.objects.link(obj)
    sol = obj.modifiers.new('thick', 'SOLIDIFY')
    sol.thickness = 0.04
    sol.offset = 0
    obj.location = base
    to_cam = (Vector((3.0, -5.4, 2.6)) - Vector(base)).normalized()
    x = direction.normalized()
    z = (to_cam - x * to_cam.dot(x)).normalized()
    y = z.cross(x)
    obj.rotation_euler = Matrix((x, y, z)).transposed().to_euler()
    obj.data.materials.append(PAPER_MAT)
    return obj


gill_parts = []


def capsule(name, a, b, radius):
    """A thin rounded rod from point a to point b."""
    mid = (a + b) / 2
    d = b - a
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, location=mid)
    o = bpy.context.active_object
    o.name = name
    o.scale = (d.length / 2, radius, radius)
    o.rotation_euler = Vector((1, 0, 0)).rotation_difference(d.normalized()).to_euler()
    o.data.materials.append(PAPER_MAT)
    for p in o.data.polygons:
        p.use_smooth = True
    gill_parts.append(o)
    return o


cam_pos = Vector((3.0, -5.4, 2.6))
for side in (1, -1):
    for k, (tilt, length) in enumerate([(48, 0.78), (14, 0.86), (-20, 0.74)]):
        base = Vector((side * 0.58, -0.08, 1.70 - k * 0.16))
        direction = Vector((side * math.cos(math.radians(tilt)), -0.25, math.sin(math.radians(tilt)) + 0.15)).normalized()
        tip = base + direction * length
        capsule(f'gill_stalk_{side}_{k}', base, tip, 0.034)
        # Filaments fan off both sides of the stalk, in the plane facing the camera.
        to_cam = (cam_pos - base).normalized()
        across = to_cam.cross(direction).normalized()
        for i in range(9):
            t = 0.25 + 0.75 * i / 8
            p = base + direction * length * t
            flen = 0.09 + 0.07 * math.sin(math.pi * min(1, t * 1.05))
            for sgn in (1, -1):
                d = (direction * 0.55 + across * sgn).normalized()
                capsule(f'gill_fil_{side}_{k}_{i}_{sgn}', p, p + d * flen, 0.02)

face_col = bpy.data.collections.new('face')
scene.collection.children.link(face_col)
form_col = bpy.data.collections.new('forms')
scene.collection.children.link(form_col)
gill_col = bpy.data.collections.new('gills')
scene.collection.children.link(gill_col)
for o in list(scene.collection.objects):
    scene.collection.objects.unlink(o)
    (gill_col if o in gill_parts else form_col).objects.link(o)

# ---------- face: small, low on the front of the broad head, placed on the surface ----------
deps = bpy.context.evaluated_depsgraph_get()


def on_face(x, z, lift=0.0):
    hit, loc, normal, *_ = scene.ray_cast(deps, Vector((x, -6, z)), Vector((0, 1, 0)))
    return (loc + normal * lift) if hit else Vector((x, -0.8, z))


for x in (-0.06, 0.34):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.05, location=on_face(x, 1.46, 0.0))
    e = bpy.context.active_object
    e.name = 'eye'
    e.scale = (1, 0.6, 1.3)
    finish(e, INK_MAT, 1)
    for c in e.users_collection:
        c.objects.unlink(e)
    face_col.objects.link(e)

# Mouth: a thin dark curve on the snout, wide and gently upturned like a real axolotl's.
mc = bpy.data.curves.new('mouth_curve', 'CURVE')
mc.dimensions = '3D'
ms = mc.splines.new('BEZIER')
mouth = [on_face(x, z, 0.008) for x, z in [(0.02, 1.36), (0.10, 1.33), (0.19, 1.33), (0.27, 1.36)]]
ms.bezier_points.add(len(mouth) - 1)
for bp, co in zip(ms.bezier_points, mouth):
    bp.co = co
    bp.handle_left_type = bp.handle_right_type = 'AUTO'
mc.bevel_depth = 0.007
mouth_obj = bpy.data.objects.new('mouth', mc)
mouth_obj.data.materials.append(INK_MAT)
face_col.objects.link(mouth_obj)

for o in list(form_col.objects) + list(face_col.objects) + list(gill_col.objects):
    o.matrix_world = Matrix.Rotation(math.radians(-38), 4, 'Z') @ o.matrix_world

# ---------- camera: three-quarter view from her front right, slightly above ----------
cam_data = bpy.data.cameras.new('cam')
cam_data.lens = 60
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
cam.location = (3.0, -5.4, 2.6)
target = Vector((0.05, -0.1, 0.95))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam

# ---------- render: white paper, Freestyle pencil lines ----------
scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items.keys() else 'BLENDER_EEVEE'
scene.render.resolution_x = 1000
scene.render.resolution_y = 1100
scene.render.film_transparent = False
world = bpy.data.worlds.new('world')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.99, 0.985, 0.97, 1)
scene.world = world
scene.view_settings.view_transform = 'Standard'
scene.render.use_freestyle = True
scene.render.line_thickness_mode = 'ABSOLUTE'

fs = bpy.context.view_layer.freestyle_settings
fs.crease_angle = math.radians(140)
for ls in list(fs.linesets):
    fs.linesets.remove(ls)


def pencil_pass(name, thickness, alpha, rounds, noise_amp, noise_freq, seed, stretch, col=None):
    """One set of pencil passes: sketchy chaining draws each edge several times, each slightly off, tapering at both ends."""
    ls = fs.linesets.new(name)
    ls.select_by_visibility = True
    ls.visibility = 'VISIBLE'
    ls.select_by_edge_types = True
    ls.select_by_collection = True
    ls.collection = col or form_col
    ls.select_silhouette = ls.select_border = ls.select_crease = True
    ls.select_contour = ls.select_external_contour = True
    st = ls.linestyle
    st.color = LEAD
    st.alpha = alpha
    st.thickness = thickness
    st.chaining = 'SKETCHY'
    st.rounds = rounds
    st.caps = 'ROUND'
    st.use_length_min = True
    st.length_min = 18
    if stretch:
        stretcher = st.geometry_modifiers.new('overshoot', 'BACKBONE_STRETCHER')
        stretcher.backbone_length = stretch
    wave = st.geometry_modifiers.new('wobble', 'SINUS_DISPLACEMENT')
    wave.wavelength = 140 + seed * 7
    wave.amplitude = noise_amp
    wave.phase = seed * 0.37
    drift = st.geometry_modifiers.new('drift', 'SPATIAL_NOISE')
    drift.amplitude = noise_amp * 0.4
    drift.scale = 80
    drift.octaves = 1
    drift.smooth = True
    taper = st.thickness_modifiers.new('taper', 'ALONG_STROKE')
    taper.mapping = 'CURVE'
    pts = taper.curve.curves[0].points
    pts[0].location = (0, 0.15)
    pts[1].location = (1, 0.15)
    pts.new(0.5, 1.0)
    taper.curve.update()
    weight = st.thickness_modifiers.new('weight_low', 'DISTANCE_FROM_OBJECT')
    weight.target = above
    weight.range_min, weight.range_max = 1.2, 3.6
    weight.value_min, weight.value_max = 0.5, 2.4
    weight.blend = 'MULTIPLY'
    calli = st.thickness_modifiers.new('pressure', 'CALLIGRAPHY')
    calli.orientation = math.radians(60)
    calli.thickness_min = thickness * 0.5
    calli.thickness_max = thickness * 1.4
    calli.blend = 'MULTIPLY'
    calli.influence = 0.6
    return ls


above = bpy.data.objects.new('above', None)
above.location = (0, 0, 3.4)
scene.collection.objects.link(above)
pencil_pass('main', 5.5, 1.0, 1, 1.0, 9, 3, 6)
pencil_pass('search', 2.6, 0.7, 1, 6.0, 12, 11, 0)
pencil_pass('search2', 2.0, 0.55, 1, 8.0, 6, 29, 0)
pencil_pass('gills', 2.2, 0.95, 1, 0.6, 5, 41, 0, gill_col)

scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('WROTE', OUT)
