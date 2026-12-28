"""Original limestone church. Run from project root with Blender 5.x:

blender -b --factory-startup --python scripts/bible-world-art/build_village_church.py -- --preview
node scripts/bible-world-art/pack-glb.mjs village-church-v2

The export uses metres, y up, front +z, centred on WORLD_CHURCH. All repeat
details are collected into four mesh/material batches before glTF export.
"""
import json
import random
import sys
from math import cos, pi, sin, sqrt
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output/bible-world-art'
ART = ROOT / 'public/bible-world/art-v1'
NAME = 'village-church-v2'
OUT.mkdir(parents=True, exist_ok=True)
ART.mkdir(parents=True, exist_ok=True)
rng = random.Random(1619)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'


def linear(rgb):
    channels = (int(rgb[i:i+2], 16) / 255 for i in (0, 2, 4))
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055)**2.4 for c in channels)


def limestone_texture():
    """Seamless local-space mottling; the cut joints are actual geometry."""
    n = 256
    noise = np.random.default_rng(357)
    values = np.full((n, n), .903)
    for size, amount in ((5, .025), (14, .042), (63, .028), (170, .042)):
        xy = np.arange(n) * size / n
        i = xy.astype(int)
        t = xy - i
        matrix = noise.normal(size=(size, size))
        rows = matrix[i] * (1 - t[:, None]) + matrix[(i+1) % size] * t[:, None]
        values += amount * (rows[:, i] * (1-t) + rows[:, (i+1) % size] * t)
    pixels = np.ones((n, n, 4), dtype=np.float32)
    pixels[:, :, :3] = np.clip(values[:, :, None], .59, 1)
    image = bpy.data.images.new('Limestone | mineral pores', n, n, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = str(OUT / (NAME + '-mineral.png'))
    image.file_format = 'PNG'
    image.save()
    image.pack()
    return image


class Batch:
    def __init__(self, name, rough, metal=0, texture=None, emissive=False):
        self.name = name
        self.positions, self.faces, self.tints, self.uv = [], [], [], []
        mat = self.material = bpy.data.materials.new(name)
        mat.use_nodes = True
        mat.use_backface_culling = True
        tree = mat.node_tree
        shader = tree.nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value = rough
        shader.inputs['Metallic'].default_value = metal
        colour = tree.nodes.new('ShaderNodeVertexColor')
        colour.layer_name = 'Tint'
        colour_output = colour.outputs['Color']
        if texture:
            mapping = tree.nodes.new('ShaderNodeTexImage')
            mapping.image = texture
            mix = tree.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            tree.links.new(colour_output, mix.inputs[6])
            tree.links.new(mapping.outputs['Color'], mix.inputs[7])
            colour_output = mix.outputs[2]
        tree.links.new(colour_output, shader.inputs['Base Color'])
        if emissive:
            shader.inputs['Emission Color'].default_value = (*linear('ffbb56'), 1)
            shader.inputs['Emission Strength'].default_value = 1.7

    def append(self, points, faces, tint, turn=0, centre=(0, 0), shade=1):
        start = len(self.positions)
        color = tuple(min(1, value*shade) for value in linear(tint))
        a, b = cos(turn), sin(turn)
        for x, y, z in points:
            vx, vz = x*a + z*b + centre[0], z*a - x*b + centre[1]
            self.positions.append((vx, -vz, y))
            self.uv.append(((vx + vz) * .586, y * .61 + vz * .13))
            self.tints.append((*color, 1))
        self.faces.extend(tuple(start + idx for idx in face) for face in faces)

    def emit(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.positions, [], self.faces)
        mesh.update()
        assert not mesh.validate(), self.name
        colors = mesh.color_attributes.new(name='Tint', type='BYTE_COLOR', domain='POINT')
        for sample, tint in zip(colors.data, self.tints):
            sample.color = tint
        uv = mesh.uv_layers.new(name='Local grain')
        for loop, loc in zip(mesh.loops, uv.data):
            loc.uv = self.uv[loop.vertex_index]
        mesh.materials.append(self.material)
        obj = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(obj)
        obj.select_set(True)
        return obj


stone = Batch('Hewn limestone | warm lime mortar', .91, texture=limestone_texture())
joinery = Batch('Cedar, lead and coloured glass', .61)
metal = Batch('Turned bronze | aged and burnished edges', .36, .39)
flame = Batch('Lanterns | amber wick', .37, emissive=True)
ashlar = ['eedbc4', 'eed8bf', 'e4cfb5', 'f1dfc8', 'ecd8c2', 'ead1b9', 'e5cdb5']


def prism(batch, tint, border, front, depth, bevel=0, shell=False, **frame):
    """CCW face with optional chamfer; omit occluded backs on embedded stone."""
    n = len(border)
    points, faces = [], []
    def ring(outline, z):
        j = len(points)
        points.extend((x, y, z) for x, y in outline)
        if j:
            for i in range(n):
                k = (i + 1) % n
                faces.append((j-n+i, j-n+k, j+k, j+i))
    if not shell:
        ring(border, front-depth)
        faces.append(tuple(reversed(range(n))))
    if bevel:
        ring(border, front-bevel)
        mx, my = (sum(p[i] for p in border)/n for i in (0, 1))
        face = [(x + max(-bevel, min(bevel, (mx-x)*.42)),
                 y + max(-bevel, min(bevel, (my-y)*.42))) for x, y in border]
    else:
        face = border
    ring(face, front)
    faces.append(tuple(range(len(points)-n, len(points))))
    batch.append(points, faces, tint, **frame)


def slab(batch, tint, x, y, z, width, height, depth, bevel=0, **frame):
    l, r, d, u = x-width/2, x+width/2, y-height/2, y+height/2
    prism(batch, tint, [(l, d), (r, d), (r, u), (l, u)], z+depth/2, depth, bevel, **frame)


def arch(batch, tint, x, y, r, width, front, depth, segments=16, rise=None, **frame):
    for i in range(segments):
        a, b = pi*i/segments+.004, pi*(i+1)/segments-.004
        def pt(t, dr):
            return x+(r+dr)*cos(t), y+((r if rise is None else rise)+dr)*sin(t)
        color = tint if isinstance(tint, str) else rng.choice(tint)
        prism(batch, color, [pt(a, 0), pt(a, width), pt(b, width), pt(b, 0)],
              front, depth, min(width*.11, .013), **frame)


def curved_top(x, foot, y, r):
    return [(x-r, foot), (x+r, foot)] + [(x+r*cos(i*pi/20), y+r*sin(i*pi/20)) for i in range(21)]


def turned(batch, x, z, points, sides=20):
    vertices, faces, color = [], [], None
    for j, (r, y, tint) in enumerate(points):
        if j and color != tint:
            batch.append(vertices, faces, color)
            vertices, faces = vertices[-sides:], []
        color = tint
        end = len(vertices)
        vertices.extend((x+r*cos(2*pi*i/sides), y, z-r*sin(2*pi*i/sides)) for i in range(sides))
        if j:
            for i in range(sides):
                a, b = end+i, end+(i+1) % sides
                faces.append((a-sides, b-sides, b, a))
    batch.append(vertices, faces, color)


# Front plane rakes shallowly behind the stone arch. The west, east and
# rear walls share the same stone scale; all are visible while orbiting.
slab(stone, 'd7c1aa', 0, 3.05, 0, 9.974, 6.14, 8.974)
for side in range(4):
    turn = side*pi/2
    width, z = (10, 4.5) if side % 2 == 0 else (9, 5)
    for row in range(15):
        x = -width/2
        while x < width/2-.0001:
            w = rng.uniform(.67, .99) * (.54 if row % 2 and x == -width/2 else 1)
            if x+w > width/2-.35:
                w = width/2-x
            shade = (.80, .90, .97)[min(2, row)] * (.91 if row == 14 else 1)
            # Reserve geometric chamfers for the approach. Lateral courses
            # are two triangles per stone, sitting just proud of the mortar.
            slab(stone, rng.choice(ashlar), x+w/2, (row+.5)*.41, z-.053+rng.uniform(-.003, .003),
                 w-.006, .404, .104, .009 if side == 0 else 0, turn=turn, shell=True, shade=shade)
            x += w
    for h, protrusion, height, color in ((.12, .06, .24, 'cebaa4'), (.27, .10, .067, 'ead5b7'),
                                         (6.06, .062, .09, 'd9bfa4'), (6.19, .11, .17, 'f2dfc9'),
                                         (6.33, .165, .105, 'e4ceb6')):
        slab(stone, color, 0, h, z-.095+protrusion, width+protrusion*1.94, height, .19, .022, turn=turn)
    for j in range(11):
        slab(stone, rng.choice(ashlar), (j-5)*width/11, 6.59, z-.106, width/11-.014, .408, .22, .014, turn=turn)
        slab(stone, 'f4e1c9', (j-5)*width/11, 6.836, z-.112, width/11-.008, .11, .39, .023, turn=turn)


def lancet(x, z, turn):
    # Articulated rosette, lancets and leadwork (no transparent draw order).
    w, foot, spring = .436, 1.55, 2.945
    prism(joinery, '453f47', curved_top(x, foot, spring, w+.052), z+.057, .076, shell=True, turn=turn)
    glass = ['83b4d1', 'bf875f', '869dc4', 'b9add1', 'dbac73', '8190b3', '8fbeb9']
    for i in range(-1, 2):
        cx = x+i*.283
        for j in range(3):
            cy = foot+.23+j*.379
            prism(joinery, glass[(j*2+i+3) % 7], [(cx-.126, cy), (cx, cy-.172), (cx+.126, cy), (cx, cy+.172)],
                  z+.067, .02, shell=True, turn=turn)
            for s in (-1, 1):
                tri = [(cx+s*.018, cy-.17), (cx+s*.116, cy-.17), (cx+s*.116, cy-.037)]
                prism(joinery, glass[(i+j+s+4) % 7], tri if s > 0 else tri[::-1], z+.067, .02, shell=True, turn=turn)
                tri = [(xx, 2*cy-yy) for xx, yy in tri]
                prism(joinery, glass[(i-j+s+5) % 7], tri[::-1] if s > 0 else tri, z+.067, .02, shell=True, turn=turn)
    for j in range(10):
        p = (j+.051)*pi/5
        q = (j+.949)*pi/5
        def ray(t, r):
            return x+r*cos(t), spring+.069+r*sin(t)
        prism(joinery, glass[j % 7], [ray(p,.089), ray(p,.232), ray((p+q)/2,.32), ray(q,.232), ray(q,.089)],
              z+.070, .02, shell=True, turn=turn)
    prism(joinery, 'ffca78', [(x+cos(t*pi/4)*.077,spring+.069+sin(t*pi/4)*.077) for t in range(8)],
          z+.072, .025, shell=True, turn=turn)
    arch(stone, ashlar, x, spring, .48, .172, z+.185, .2, 9, turn=turn)
    for sign in (-1, 1):
        for layer in range(5):
            slab(stone, rng.choice(ashlar), x+sign*.564, foot+(layer+.5)*.279, z+.086,
                 .18, .274, .20, .014, turn=turn)
    slab(stone, 'f1dbc0', x, foot-.052, z+.104, 1.44, .122, .275, .023, turn=turn)


for s in (-1, 1):
    lancet(s*3.13, 4.5, 0)
    for centre in (-2.62, 0, 2.62):
        lancet(centre, 5, s*pi/2)
    lancet(s*2.3, 4.5, pi)

# Painted timber entry with eight individual rails and inset panels.
prism(joinery, '223237', curved_top(0, .08, 2.022, .99), 4.565, .1)
for s in (-1, 1):
    for j in range(5):
        a, b = j*.183+.012, (j+1)*.183+.004
        edge = [(a, .09), (b, .09), (b, 2.022+sqrt(.94**2-b**2)), (a, 2.022+sqrt(.94**2-a**2))]
        prism(joinery, rng.choice(['396369', '3b6066', '436b6f']), [(s*x, y) for x, y in (edge if s > 0 else edge[::-1])],
              4.59, .04, .007)
    for k in range(7):
        slab(stone, rng.choice(ashlar), s*1.103, (k+.5)*.289, 4.608, .272, .284, .235, .015)
    for y in (.185, 1.09, 1.99):
        slab(joinery, '51787a', s*.476, y, 4.604, .898, .092, .065, .01)
    for x in (.085, .846):
        slab(joinery, '507578', s*x, 1.08, 4.608, .09, 1.87, .061, .012)
    for y in (.65, 1.55):
        slab(joinery, '2b5156', s*.47, y, 4.605, .586, .707, .047, .033)
        slab(joinery, '446d6e', s*.47, y, 4.622, .518, .637, .049, .013)
    for h in (.272, 1.896):
        slab(metal, '725739', s*.783, h, 4.66, .211, .057, .045, .008)
    slab(metal, 'a2703f', s*.108, 1.169, 4.657, .103, .388, .052, .021)
    for h in (1.08, 1.27):
        slab(metal, 'efbd6e', s*.108, h, 4.694, .077, .066, .102, .013)
    slab(metal, 'f5c272', s*.108, 1.175, 4.745, .048, .213, .062, .009)
    slab(metal, '564632', s*1.61, 2.02, 4.59, .159, .388, .17, .024)
    for h, r, tint in ((1.73, .012, '4d3a29'), (1.82, .102, 'ba834a'), (1.885, .122, '4d3a29'),
                       (2.09, .148, '4d3a29'), (2.132, .171, 'ab7741'), (2.239, .047, '5c4328')):
        slab(metal, tint, s*1.61, h, 4.713, r*2, .069, r*1.37, .01)
    slab(flame, 'ffe39b', s*1.61, 1.992, 4.713, .214, .228, .149, .026)
arch(stone, ashlar, 0, 2.022, .964, .274, 4.73, .24, 15)
arch(joinery, '507578', 0, 2.022, .861, .077, 4.642, .066, 17)
prism(stone, 'ffeed7', [(-.108, 2.965), (.108, 2.965), (.159, 3.32), (-.159, 3.32)], 4.77, .29, .015)
slab(stone, 'ead5ba', 0, .044, 4.61, 3.08, .091, .436, .025)

# Open four-sided belfry. Model the curved soffit too, so blue sky reads
# through the arch from the approach as well as from the side lanes.
centre = (0, 3.05)
for sign in (-1, 1):
    for layer in range(16):
        slab(stone, rng.choice(ashlar), sign*1.387, (layer+.5)*.415, 4.524, .232, .412, .232, .014)
for x in (-1.16, 1.16):
    for z in (-1.16, 1.16):
        for i in range(8):
            slab(stone, rng.choice(ashlar), x, 6.728+(i+.5)*.383, 3.05+z, .55, .375, .55, .016)
        for y in (6.94, 8.777):
            slab(stone, 'f8e6cf', x, y, 3.05+z, .636, .154, .636, .023)
for side in range(4):
    arch(stone, ashlar, 0, 8.787, .894, .322, 1.468, .52, 13, turn=side*pi/2, centre=centre)
    for sign in (-1, 1):
        edge = [(.02, 9.85), (.48, 9.773), (.87, 9.585), (.944, 9.45), (.944, 9.98), (.02, 9.98)]
        prism(stone, 'e4ccb2', [(sign*x,y) for x,y in (edge if sign == 1 else edge[::-1])],
              1.399, .32, turn=side*pi/2, centre=centre)
for y, h, size, color in ((6.807, .24, 3.194, 'f5e0c9'), (9.91, .206, 2.881, 'e1c8af'),
                          (10.037, .117, 3.049, 'edd8c1'), (10.167, .15, 3.197, 'f7e8d2'),
                          (10.334, .175, 2.724, 'ead5bb'), (10.492, .155, 1.442, 'f4e3c8')):
    slab(stone, color, 0, y, 3.05, size, h, size, .034)
slab(joinery, '7c5034', 0, 11.132, 3.05, .136, 1.225, .139, .016)
slab(joinery, '875636', 0, 11.33, 3.05, .964, .136, .16, .016)
slab(joinery, '603b24', 0, 9.637, 3.618, 1.652, .168, .21, .018)
slab(metal, '664025', 0, 9.286, 3.618, .091, .696, .114, .011)
slab(metal, '996534', 0, 8.502, 3.618, .066, 1.173, .074)
turned(metal, 0, 3.618, [
    (.001, 7.751, '795033'), (.067, 7.77, 'a57b4a'), (.105, 7.838, 'ab7640'), (.083, 7.919, 'd1984d'),
    (.025, 7.949, 'a87941'), (.021, 7.985, '613e22'), (.457, 7.948, '674421'), (.494, 7.966, 'f4bd66'),
    (.498, 8.024, 'c28e45'), (.442, 8.079, 'e3ae5b'), (.414, 8.113, 'c18c4a'), (.416, 8.142, 'efba70'),
    (.391, 8.158, 'ce9650'), (.344, 8.28, 'b38047'), (.304, 8.678, 'bc8945'), (.279, 8.757, 'eeba6c'),
    (.196, 8.839, 'd4a163'), (.106, 8.856, 'bf8a4b'), (.102, 8.949, '9c6e39'), (.002, 8.961, 'd19948'),
], 24)

parts = [batch.emit() for batch in (stone, joinery, metal, flame)]
bpy.context.view_layer.objects.active = parts[0]
parts[0]['portal'] = [0, 0, 4.5]
parts[0]['footprint'] = [10, 9]
asset = ART / (NAME + '.glb')
bpy.ops.export_scene.gltf(filepath=str(asset), export_format='GLB', use_selection=True, export_extras=True,
                          export_yup=True, export_animations=False, export_vertex_color='ACTIVE')
raw = asset.read_bytes()
data = json.loads(raw[20:20+int.from_bytes(raw[12:16], 'little')])
primitives = [primitive for mesh in data['meshes'] for primitive in mesh['primitives']]
assert len(primitives) == 4 and all('COLOR_0' in p['attributes'] for p in primitives)
assert data.get('images') and all('uri' not in i for i in data['images'])
triangles = sum(data['accessors'][p['indices']]['count']//3 for p in primitives)
assert triangles <= 18000
print(NAME, triangles, 'triangles', len(raw), 'unpacked bytes')

# Preview-only studio; the game uses the scene's one cached sun shadow map.
scene.world = bpy.data.worlds.new('Galilee daylight')
scene.world.use_nodes = True
sky = scene.world.node_tree.nodes.get('Background')
sky.inputs['Color'].default_value = (.67, .80, .99, 1)
sky.inputs['Strength'].default_value = .69
sun = bpy.data.lights.new('Late morning sun', 'SUN')
sun.energy, sun.angle, sun.color = 3.0, .081, (1, .89, .74)
lamp = bpy.data.objects.new('Sun', sun)
scene.collection.objects.link(lamp)
lamp.rotation_euler = Vector((31, 23, -37)).to_track_quat('-Z', 'Y').to_euler()
camera = bpy.data.objects.new('Church square', bpy.data.cameras.new('Village lens'))
scene.collection.objects.link(camera)
scene.camera = camera
camera.location = (3.4, -24, 3.2)
camera.rotation_euler = (Vector((0, -3.8, 5.62))-camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.lens = 51
scene.render.engine = 'CYCLES'
scene.cycles.samples = 5
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 738, 894
scene.render.resolution_percentage = 100
scene.render.filepath = str(OUT / (NAME + '-studio.png'))
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / (NAME + '.blend')), compress=True)
if '--preview' in sys.argv:
    bpy.ops.render.render(write_still=True)
