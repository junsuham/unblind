"""Build, light and bake the original Bible World chapel using Blender 5.x.

Run from the repository root:
  /Applications/Blender.app/Contents/MacOS/Blender -b -t 8 \
    --python scripts/bible-world-art/build_chapel.py -- --size 3072 --samples 32

Scene units match the chapel simulation in src/lib/prayerChapel.ts. The
Blender bridge is (x, yUp, zDepth) -> (x, -zDepth, yUp); Blender's glTF
exporter converts it back to the existing Three.js coordinate system.
"""
import argparse
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector


parser = argparse.ArgumentParser()
parser.add_argument("--size", type=int, default=3072)
parser.add_argument("--samples", type=int, default=32)
parser.add_argument("--preview-only", action="store_true")
parser.add_argument("--skip-preview", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
repo = Path(__file__).resolve().parents[2]
outdir = repo / "output" / "bible-world-art"
assets = repo / "public" / "bible-world" / "art-v1"
outdir.mkdir(parents=True, exist_ok=True)
assets.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 3
scene.render.image_settings.color_mode = "RGB"
scene.render.resolution_x, scene.render.resolution_y = 674, 1056
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0.26
scene.world = bpy.data.worlds.new("Warm afternoon chapel world")
scene.world.use_nodes = True
world = scene.world.node_tree.nodes.get("Background")
world.inputs["Color"].default_value = (0.58, 0.66, 0.72, 1)
world.inputs["Strength"].default_value = .23
room_meshes = []
viewport_glazing = []
authoring_materials = []
variation = random.Random(3092)


def rgb(value):
    channels = [int(value.lstrip("#")[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055)**2.4 for c in channels) + (1,)


def room_point(x, y, z):
    return (x, -z, y)


def choose(*hexs):
    return rgb(hexs[variation.randrange(len(hexs))])


def surface(label, lo, hi, roughness, scale, streak=(1, 1, 1), pores=76, bump=.013, tint=False):
    material = bpy.data.materials.new(label)
    material.use_nodes = True
    material.diffuse_color = rgb(hi)
    tree = material.node_tree
    n, l = tree.nodes, tree.links
    bsdf = n.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Specular IOR Level"].default_value = .31
    position = n.new("ShaderNodeTexCoord")
    shape = n.new("ShaderNodeVectorMath")
    shape.operation = "MULTIPLY"
    shape.inputs[1].default_value = streak
    l.new(position.outputs["Object"], shape.inputs[0])
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 4.2
    noise.inputs["Roughness"].default_value = .71
    l.new(shape.outputs[0], noise.inputs["Vector"])
    split = n.new("ShaderNodeValToRGB")
    split.color_ramp.elements[0].position = .20
    split.color_ramp.elements[0].color = rgb(lo)
    split.color_ramp.elements[1].position = .83
    split.color_ramp.elements[1].color = rgb(hi)
    l.new(noise.outputs["Fac"], split.inputs[0])
    if tint:
        color = n.new("ShaderNodeVertexColor")
        color.layer_name = "Dressed stone tint"
        multiply = n.new("ShaderNodeMixRGB")
        multiply.blend_type = "MULTIPLY"
        multiply.inputs[0].default_value = .68
        l.new(split.outputs["Color"], multiply.inputs[1])
        l.new(color.outputs["Color"], multiply.inputs[2])
        l.new(multiply.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        l.new(split.outputs["Color"], bsdf.inputs["Base Color"])
    texture = n.new("ShaderNodeTexNoise")
    texture.inputs["Scale"].default_value = pores
    texture.inputs["Detail"].default_value = 3
    texture.inputs["Roughness"].default_value = .78
    l.new(shape.outputs[0], texture.inputs["Vector"])
    normal = n.new("ShaderNodeBump")
    normal.inputs["Strength"].default_value = .42
    normal.inputs["Distance"].default_value = bump
    l.new(texture.outputs["Fac"], normal.inputs["Height"])
    l.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
    authoring_materials.append(material)
    return material


def simple(label, color, roughness=.60, metallic=0, emission=0):
    material = bpy.data.materials.new(label)
    material.diffuse_color = rgb(color)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = rgb(color)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if emission:
        shader.inputs["Emission Color"].default_value = rgb(color)
        shader.inputs["Emission Strength"].default_value = emission
    authoring_materials.append(material)
    return material


lime = surface("Hand-floated buttercream lime plaster", "b89e81", "e8d4b8", .91, 1.85, pores=55, bump=.014)
limed_side = surface("Honey lime: interior reveals", "ac947a", "d7bda0", .92, 1.95, pores=48, bump=.013)
mortar = surface("Pale lime grout", "bfa381", "dbc7a8", .94, 4.1, pores=57, bump=.010)
stone = surface("Split limestone flags", "a28b73", "e3ccb1", .82, 3.4, pores=39, bump=.019, tint=True)
walnut = surface("Walnut: horizontal old-growth warm", "3b2015", "8e5734", .57, 4.2, (.18, 5.3, 7.8), pores=14, bump=.012)
walnut_upright = surface("Walnut: vertical oiled joinery", "3d2016", "855131", .59, 4.7, (5.3, 6.5, .14), pores=12, bump=.012)
cut = surface("Walnut: hand-rounded lighter edges", "563222", "9c603c", .53, 3.2, (.24, 5.3, 8), pores=12)
panel_inside = surface("Walnut: inset aged cabinet panels", "4c2d20", "75482c", .73, 6.2, (7.3, 7, .22), pores=9)
cross_wood = surface("Walnut cross: coarse radial grain", "512818", "9e6038", .62, 4.8, (6.3, 6.5, .18), pores=7, bump=.013)
rug = surface("Burgundy handwoven runner", "572427", "8b3d3c", .97, 10.2, (1.5, 2.6, 1.0), pores=143, bump=.010)
rug_border = surface("Runner: gold ochre binding", "6b4327", "b48752", .93, 11, (3.5, .6, 1), pores=104, bump=.010)
paper = surface("Cream cotton-rag Bible pages", "bf9d67", "f4dca7", .88, 19, pores=111, bump=.001)
leather = surface("Old calfskin book binding", "432617", "773d25", .72, 11, pores=65, bump=.006)
ink = simple("Warm inset engraved lectern type", "95734a", .9)
wax = surface("Unbleached beeswax", "c7a466", "f6e2ad", .72, 11.75, pores=64, bump=.006)
brass = simple("Forged old brass", "91704b", .53, .48)
black_iron = simple("Blackened square iron pins", "36271d", .69, .35)
flame = simple("Steady amber flame", "ffcf75", .37, 0, 2.3)


def register(obj, name, mat):
    obj.name = name
    obj.data.materials.append(mat)
    room_meshes.append(obj)
    return obj


def soften(obj, amount, segments=2):
    if amount > 0:
        bevel = obj.modifiers.new("Wear fits the carved edge", "BEVEL")
        bevel.width, bevel.segments, bevel.affect = amount, segments, "EDGES"
        normal = obj.modifiers.new("Preserve planar broad faces", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
        normal.weight = 45
    return obj


def box(name, x, y, z, w, h, d, mat, radius=.0, segments=2, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=room_point(x, y, z))
    obj = bpy.context.object
    obj.dimensions = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if rotation:
        obj.rotation_euler = rotation
    register(obj, name, mat)
    return soften(obj, radius, segments)


def closed_mesh(name, coords, faces, mat, radius=0, segments=2):
    data = bpy.data.meshes.new(name)
    data.from_pydata([room_point(*point) for point in coords], [], faces)
    data.update()
    mesh = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(mesh)
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    return soften(register(mesh, name, mat), radius, segments)


def prism(name, polygon, lower, upper, normal_axis, mat, radius=0, segments=2):
    # Axes of the outline: floor x/z; left wall z/y; front wall x/y.
    transform = {
        "x": lambda a, b, extent: (extent, b, a),
        "y": lambda a, b, extent: (a, extent, b),
        "z": lambda a, b, extent: (a, b, extent),
    }[normal_axis]
    points = [transform(*point, depth) for depth in (lower, upper) for point in polygon]
    size = len(polygon)
    faces = [tuple(reversed(range(size))), tuple(range(size, size*2))]
    faces.extend((i, (i+1)%size, (i+1)%size+size, i+size) for i in range(size))
    return closed_mesh(name, points, faces, mat, radius, segments)


def cylinder(name, x, y, z, radius1, radius2, depth, mat, vertices=16):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius1, radius2=radius2,
                                   depth=depth, location=room_point(x, y, z))
    obj = bpy.context.object
    for poly in obj.data.polygons:
        poly.use_smooth = len(poly.vertices)==4
    return register(obj, name, mat)


def sphere(name, x, y, z, a, b, c, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1, location=room_point(x,y,z))
    obj=bpy.context.object
    obj.scale=(a,c,b)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for poly in obj.data.polygons:
        poly.use_smooth=True
    return register(obj,name,mat)


def to_light(name, kind, start, aim, color, energy, size):
    data = bpy.data.lights.new(name, kind)
    data.color = color
    data.energy = energy
    if kind == "SUN":
        data.angle = size
    elif kind == "AREA":
        data.shape = "DISK"
        data.size = size
    else:
        data.shadow_soft_size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = room_point(*start)
    obj.rotation_euler = (Vector(room_point(*aim)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def visible_unlit(material, image=None, color_attribute=None):
    """Emissive to the camera only: does not block physically baked sunlight.

    The glTF exporter recognizes this camera-ray graph as KHR_materials_unlit.
    Texture JPEG is already transformed through AgX.
    """
    tree = material.node_tree
    nodes, links = tree.nodes, tree.links
    existing = nodes.get("Principled BSDF")
    if existing:
        nodes.remove(existing)
    emission = nodes.new("ShaderNodeEmission")
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    camera_ray = nodes.new("ShaderNodeLightPath")
    select = nodes.new("ShaderNodeMixShader")
    links.new(camera_ray.outputs["Is Camera Ray"],select.inputs[0])
    links.new(transparent.outputs[0],select.inputs[1])
    links.new(emission.outputs[0],select.inputs[2])
    links.new(select.outputs[0],nodes.get("Material Output").inputs["Surface"])
    if image:
        tex=nodes.new("ShaderNodeTexImage")
        tex.image=image
        links.new(tex.outputs["Color"],emission.inputs["Color"])
    if color_attribute:
        tex=nodes.new("ShaderNodeVertexColor")
        tex.layer_name=color_attribute
        links.new(tex.outputs["Color"],emission.inputs["Color"])


# Stone flags: real changes in silhouette and contact instead of a repeated grid.
box("Single mortar foundation",0,-.084,1.26,11.25,.151,14.37,mortar,.02)
for index in range(17):
    y0=-5.85+index*.79
    starts=[-5.54]
    current=-5.54
    if index % 2:
        current=-5.54+variation.uniform(.38,.67)
        starts.append(current)
    while current<4.55:
        current+=variation.uniform(.87,1.28)
        starts.append(current)
    starts.append(5.54)
    for order,(left,right) in enumerate(zip(starts,starts[1:])):
        x0,x1=left+.010,right-.010
        z0,z1=y0+.011,y0+.778
        c=[variation.uniform(.021,.063) for _ in range(4)]
        outline=[(x0+c[0],z0),(x1-c[1],z0+variation.uniform(-.006,.009)),(x1,z0+c[1]),
                 (x1-variation.uniform(0,.011),z1-c[2]),(x1-c[2],z1),(x0+c[3],z1+variation.uniform(-.009,.009)),
                 (x0,z1-c[3]),(x0+variation.uniform(-.006,.009),z0+c[0])]
        obj=prism(f"Hand-dressed floor flag {index}-{order}",outline,-.052,variation.uniform(-.006,-.002),"y",stone,.008,1)
        color=choose("fef6ee","f7eee4","f7e7d8","ecddd0","eae4da","f1e5dc","f7e9df")
        layer=obj.data.color_attributes.new(name="Dressed stone tint",type="FLOAT_COLOR",domain="CORNER")
        for corner in layer.data:
            corner.color=color

# Handwoven runner with a subtle bound double edge and clear center aisle.
box("Continuous wool runner",0,.001,-.35,2.13,.019,10.44,rug,.012,2)
for side in [-1,1]:
    box("Outer woven ochre border",side*1.032,.012,-.35,.036,.006,10.38,rug_border,.003)
    box("Inner fine embroidered thread",side*.987,.012,-.35,.017,.005,10.30,rug_border,.002)
for z in [-5.494,4.783]:
    box("Transverse embroidered yarn edge",0,.012,z,2.08,.005,.026,rug_border,.002)

def wall_with_arch(label, normal, center, thickness, start, end, openings, mat):
    bottom, top = 0, 5.49
    cursor=start
    a, b = center-thickness/2, center+thickness/2
    for loc, width, sill, spring in sorted(openings):
        radius=width/2
        left,right=loc-radius,loc+radius
        outline=[(cursor,bottom),(left,bottom),(left,top),(cursor,top)]
        if left>cursor+.01:
            prism(label+" solid pier",outline,a,b,normal,mat,.01,1)
        prism(label+" glazed opening under-sill",[(left,0),(right,0),(right,sill),(left,sill)],a,b,normal,mat,.01,1)
        top_of_open=[(left+(right-left)*step/20,spring+math.sqrt(max(0,radius**2-((-radius+2*radius*step/20)**2)))) for step in range(21)]
        prism(label+" membrane cut from crown of arch",top_of_open+[(right,top),(left,top)],a,b,normal,mat,.014,2)
        cursor=right
    if cursor<end-.01:
        prism(label+" end pier",[(cursor,bottom),(end,bottom),(end,top),(cursor,top)],a,b,normal,mat,.010,1)


front_window = (-3.06, 1.32, 1.44, 3.54)
side_windows = [(-4.04, 1.50, 1.44, 3.12),(-.97, 1.46, 1.44, 3.05)]
wall_with_arch("Front wall", "z", -5.98, .25, -5.6, 5.6, [front_window], lime)
wall_with_arch("West wall","x",-5.55,.25,-5.97,5.45,side_windows,limed_side)
box("East wall",5.55,2.75,-.22,.25,5.50,11.51,limed_side,.018)
box("Rear lintel hides exterior ceiling gap",0,5.49,5.70,11.31,.30,.42,walnut,.028)
box("Ceiling boards over entire nave",0,5.56,-.26,11.23,.23,11.61,panel_inside,.025)
for z in [-5.62,-3.62,-1.58,.48,2.52,4.58]:
    box("Solid hewn transverse walnut beam",0,5.335,z,11,.28,.24,walnut,.026,2)
    for x in [-5.16,5.16]:
        bracket=box("Carved angle timber supporting beam",x,5.09,z,.19,.468,.19,walnut_upright,.026,2)
        bracket.rotation_euler.y=math.copysign(-.41,x)

# Walnut wainscoting, framed panels, restrained longitudinal grain, cap and base.
for x in [-5.41,5.41]:
    side=-1 if x>0 else 1
    box("Side-wall baseboard",x,.101,-.27,.158,.180,11.36,walnut,.028)
    box("Side walnut backing",x,.541,-.27,.097,.882,11.37,panel_inside,.02)
    box("Rounded lateral chair rail",x+side*.041,.992,-.27,.176,.126,11.39,cut,.023)
    for row in range(13):
        z=-5.55+row*.873
        box("Lateral framed wainscot inset",x+side*.057,.545,z,.072,.648,.738,walnut_upright,.016,2)
        box("Raised side wainscot panel",x+side*.097,.545,z,.042,.506,.605,panel_inside,.017,2)
    for z in [-2.59,.92,3.90]:
        box("Upright walnut column",x+side*.088,2.722,z,.237,5.44,.247,walnut_upright,.025,2)
        box("Column pilaster plinth",x+side*.115,.131,z,.352,.253,.31,walnut,.020)

box("Back walnut wainscot",0,.526,-5.818,10.86,.938,.12,walnut_upright,.014)
box("Back skirting",0,.095,-5.737,10.91,.158,.148,walnut,.026)
box("Far continuous chair rail",0,.999,-5.727,10.98,.132,.176,cut,.023)
for column in range(12):
    x=-5.018+column*.912
    box("Far walnut picture frame",x,.542,-5.747,.819,.669,.064,walnut,.018)
    box("Far beveled field panel",x,.542,-5.712,.666,.507,.061,panel_inside,.021)
for x in [-5.19,-2.15,2.15,5.19]:
    box("Back framing beam with soft gouges",x,2.68,-5.71,.229,5.35,.306,walnut_upright,.022,2)
    box("Molded plinth at foot of pilaster",x,.138,-5.653,.316,.247,.285,walnut,.022)


def arch_trim(normal, depth, desc):
    center,width,sill,spring=desc
    radius=width/2
    if normal=="x":
        inner,outer=depth-.09,depth+.10
        f=lambda a,b,d:(d,b,a)
        put=lambda name,a,b,wi,hi,de,mat,radius=.014:box(name,depth+.103,b,a,de,hi,wi,mat,radius,2)
    else:
        inner,outer=depth-.09,depth+.10
        f=lambda a,b,d:(a,b,d)
        put=lambda name,a,b,wi,hi,de,mat,radius=.014:box(name,a,b,depth+.103,wi,hi,de,mat,radius,2)
    # The opening stays truly empty, so original sunlight actually enters
    # through the arched casing and between its wooden mullions.
    a=.103
    for side in [-1,1]:
        put("Worn vertical chamfered window casing",center+side*(radius+.041),(sill+spring)/2,.111,spring-sill+.09,.15,walnut_upright)
        put("Inset vertical slim gold reveal",center+side*(radius-.030),(sill+spring)/2,.025,spring-sill,.076,cut,.007)
    ring=[]
    outer_arc=radius+a
    inner_arc=radius-.047
    for k in range(33):
        theta=k*math.pi/32
        ring.append((center+outer_arc*math.cos(theta),spring+outer_arc*math.sin(theta)))
    for k in reversed(range(33)):
        theta=k*math.pi/32
        ring.append((center+inner_arc*math.cos(theta),spring+inner_arc*math.sin(theta)))
    prism("Bent walnut arched casing with chamfer",ring,inner,outer+.033,normal,walnut,.014,2)
    put("Slim central stained-oak mullion",center,(sill+spring+radius)/2,.047,spring+radius-sill-.035,.079,walnut_upright,.006)
    for y in [sill+.56,sill+1.12,spring+.025]:
        thickness=2*(math.sqrt(max(0,radius**2-(max(y-spring,0))**2)))
        put("Mullion with authentic soft shadow",center,y,thickness-.01,.043,.074,walnut,.006)
    put("Inset rounded walnut window sill",center,sill-.067,width+.31,.098,.456,cut,.028)
    curtain_facing = f
    return curtain_facing


arch_trim("z",-5.848,front_window)
for desc in side_windows:
    arch_trim("x",-5.41,desc)

glass = bpy.data.materials.new("Ivory daylight beyond clear window glass")
glass.use_nodes=True
visible_unlit(glass,color_attribute="Daylight gradient")
for axis, depth, desc in [("z",-6.22,front_window),*[("x",-5.83,s) for s in side_windows]]:
    center, width, sill, spring=desc
    mesh=prism("Visible courtyard light through the aperture",
        [(center-width/2-.42,sill-.38),(center+width/2+.42,sill-.38),
         (center+width/2+.42,spring+width/2+.44),(center-width/2-.42,spring+width/2+.44)],
        depth,depth+.008,axis,glass)
    attr=mesh.data.color_attributes.new(name="Daylight gradient",type="FLOAT_COLOR",domain="CORNER")
    low,high=rgb("ffce8b"),rgb("fffbec")
    for loop in mesh.data.loops:
        t=max(0,min(1,(mesh.data.vertices[loop.vertex_index].co.z-sill)/(spring+width/2-sill)))
        attr.data[loop.index].color=tuple(lo+(hi-lo)*t for lo,hi in zip(low,high))
    room_meshes.remove(mesh)
    viewport_glazing.append(mesh)

# The tall plain cross uses separate grain direction on each hand-hewn beam.
box("Large upright walnut cross",0,3.03,-5.712,.166,2.07,.181,cross_wood,.022,3)
box("Separate transverse beam of the cross",0,3.406,-5.621,1.48,.151,.155,walnut,.021,3)
for x in [-.50, .50]:
    box("Recessed walnut bead", x,3.362,-5.542,.303,.015,.007,cut,.002)
for sign in (-1, 1):
    box("Sanctuary pilaster inner reveal",sign*2.02,3.115,-5.699,.046,4.08,.106,cut,.012)
    for y, width, h in [(1.152,.309,.112),(1.235,.263,.062),(4.843,.298,.083),(4.956,.362,.147)]:
        box("Hand carved pilaster return",sign*2.15,y,-5.684,width,h,.39,cut,.016)
box("Chancel lintel",0,5.046,-5.64,10.55,.239,.267,walnut,.024)
box("Fine lower lip of chancel lintel",0,4.934,-5.54,10.55,.062,.132,cut,.011)
box("Communion table one thick rolled worktop",0,.822,-4.99,2.56,.149,.876,cut,.042,3)
box("Communion table under carved walnut apron",0,.710,-4.99,2.42,.119,.789,walnut,.024,2)
box("Communion table plinth",0,.103,-4.992,2.45,.166,.771,walnut,.032,3)
box("Communion table deep inset panel",0,.425,-4.923,2.09,.478,.396,panel_inside,.022,3)
box("Communion table central smooth recessed panel",0,.417,-4.709,1.324,.313,.038,walnut_upright,.026,3)
for side in [-1,1]:
    box("Communion table sculpted standing leg",side*1.042,.428,-4.889,.213,.616,.276,walnut_upright,.034,3)
    box("Communion table raised panel molding",side*.676,.425,-4.699,.034,.365,.036,cut,.011)

# Open volume: backs are thick, pages genuinely roll from the gutter to the ends.
book_x,book_z=0,-4.839
box("Open Bible hand-sewn old leather cover",book_x,.916,book_z,.789,.034,.432,leather,.027,2)
for side in [-1,1]:
    slices=12
    coords=[]
    for level in range(2):
        for index in range(slices+1):
            t=index/slices
            x=book_x+side*(.012+t*.366)
            profile=.945+.060*math.sin(math.pi*t)**1.14+.012*t
            y=profile if level else .926+.013*t
            coords.extend([(x,y,book_z-.196),(x,y,book_z+.196)])
    stride=(slices+1)*2
    faces=[]
    for idx in range(slices):
        a=idx*2
        faces.extend([(a,a+2,a+3,a+1),(a+stride,a+stride+1,a+stride+3,a+stride+2),
                      (a,a+stride,a+stride+2,a+2),(a+1,a+3,a+stride+3,a+stride+1)])
    faces.extend([(0,1,1+stride,stride),(2*slices,2*slices+stride,2*slices+1+stride,2*slices+1)])
    book=closed_mesh("Curved top edges and pages",coords,faces,paper,.004,2)
    for j in range(8):
        z=book_z-.136+.036*j
        for k in range(5):
            t=.16+k*.16
            x=book_x+side*(.012+t*.366)
            y=.947+.060*math.sin(math.pi*t)**1.14+.012*t
            dash=box("Quiet hand-pressed blackletter rule",x,y,z,.038,.0008,.0017,ink)
            dy=.060*1.14*(math.sin(math.pi*t)**.14)*math.pi*math.cos(math.pi*t)+.012
            dash.rotation_euler.y=-math.atan(dy/.366)*side
box("Gilt central ribbon trailing from gutter",.017,.950,-4.728,.022,.006,.192,rug_border,.002)
box("Wine silk bookmark over lectern edge",.016,.903,-4.577,.028,.006,.122,rug,.002)
box("Pendant bookmark",.016,.795,-4.545,.029,.185,.010,rug,.003)
box("Gold cap on silk ribbon",.016,.702,-4.545,.032,.023,.012,brass,.003)

for x in [-.91,.91]:
    cylinder("Lathed candlestick pedestal",x,.917,-4.967,.090,.071,.042,brass,28)
    cylinder("Lathed candleholder stem",x,.979,-4.967,.039,.053,.085,brass,20)
    cylinder("Candleholder tray rim",x,1.022,-4.967,.082,.093,.027,brass,26)
    cylinder("Unbleached candle pillar",x,1.145,-4.967,.052,.046,.226,wax,22)
    for angle in [-.62,.17,.84,2.28,3.01]:
        sphere("Irregular melted wax drip",x+math.sin(angle)*.041,1.21+variation.uniform(-.067,.008),-4.967+math.cos(angle)*.038,.018,variation.uniform(.021,.043),.013,wax)
    cylinder("Charred thin wick",x,1.269,-4.967,.006,.006,.026,black_iron,8)
    sphere("Teardrop flame from a quiet burning taper",x,1.294,-4.967,.019,.043,.018,flame)
    to_light("Small candle accent", "POINT", (x,1.299,-4.957), (x,1.26,-4.967), (1,.55,.25), 3.7,.072)

# Pew footprints, face direction and .475 seat tops exactly match the game.
end_profile=[(-.411,.050),(-.385,.011),(-.261,.016),(-.226,.106),(-.169,.189),
             (-.078,.236),(.027,.231),(.105,.168),(.144,.072),(.190,.006),
             (.369,.008),(.407,.071),(.409,.436),(.400,.772),(.385,.903),(.351,.944),
             (.295,.986),(.224,1.001),(.174,.970),(.140,.918),(.112,.739),(.059,.639),
             (.002,.599),(-.103,.584),(-.248,.590),(-.342,.578),(-.390,.537)]
for row,z in enumerate([-2.6,-.25,2.1]):
    for x in [-3.25,3.25]:
        box("Walnut seat with rolled nosing",x,.397,z,2.857,.150,.797,cut,.052,3)
        box("Pew lower carved front apron",x,.337,z-.284,2.711,.109,.094,walnut,.021,2)
        box("Pew support stretcher",x,.244,z+.277,2.703,.094,.071,walnut,.018,3)
        back=box("Pew solid backrest panel with gentle recline",x,.711,z+.327,2.803,.454,.150,walnut,.049,3)
        back.rotation_euler.x=.115
        for j in range(3):
            panel=box("Pew routed rear field molding",x+(j-1)*.857,.718,z+.399,.770,.247,.037,panel_inside,.020,2)
            panel.rotation_euler.x=.115
        box("Pew rounded top crown rail",x,.936,z+.278,2.862,.112,.184,cut,.043,3)
        for side in [-1,1]:
            xend=x+side*1.360
            outline=[(z+dz,h) for dz,h in end_profile]
            prism("Carved walnut pew end frame",outline,xend-.068,xend+.068,"x",walnut_upright,.039,3)
            outer_side = xend + side*.075
            insert_outline=[(z+dz,h) for dz,h in [(-.28,.395),(-.27,.476),(.095,.484),(.186,.73),(.274,.815),(.302,.774),(.325,.443),(.307,.316),(.247,.282),(-.265,.29)]]
            prism("Shaped field grain and panel relief in pew end",insert_outline,outer_side-.012,outer_side+.012,"x",panel_inside,.016,3)

# Small soft ambient touches are baked. Moving avatars are still lit by the
# app renderer. The first sun crosses the western opening; the opposing broad
# area simulates bounce and open antechamber daylight, not another hard sun.
to_light("Low amber window sun across chancel", "SUN", (-5.5,3.16,-.97), (-1.44,1.54,-5.85), (1,.773,.482), 8.35,.068)
to_light("Side sky bounce through left arch", "AREA", (-5.72,3.32,-3.88), (-1.15,1.0,-3.44), (.93,.92,1), 265,2.6)
to_light("West aisle reflected daylight", "AREA", (-5.17,2.75,-.93), (-.45,.62,-1.43), (1,.836,.692), 203,2.05)
to_light("Warm return from the adjoining hall", "AREA", (0.25,3.7,6.08), (-.25,1.5,-2.57), (1,.90,.78), 410,5.20)
to_light("Gentle spill against the altar wall", "AREA", (-1.5,4.18,-2.05), (0,2.2,-5.75), (1,.84,.61), 96,3.2)
# The warm pool around the altar balances the daylight in the portrait shot.
# These small emitters only contribute to the atlas, never to runtime GPU cost.
for side in [-1,1]:
    to_light("Reflected candle glow", "POINT", (side*.91,1.32,-4.95), (0,0,0), (1,.56,.21), 4.1,.095)

camdata=bpy.data.cameras.new("Portrait preview, center aisle")
camera=bpy.data.objects.new("Portrait preview, center aisle",camdata)
bpy.context.collection.objects.link(camera)
camdata.lens=29
camdata.sensor_fit="VERTICAL"
camdata.sensor_height=24
camera.location=room_point(.09,2.92,8.33)
target=Vector(room_point(.03,1.425,-.73))
camera.rotation_euler=(target-camera.location).to_track_quat("-Z","Y").to_euler()
scene.camera=camera

scenery_collection=bpy.data.collections.new("Authored chapel environment meshes")
scene.collection.children.link(scenery_collection)
for obj in room_meshes:
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    scenery_collection.objects.link(obj)

source=outdir / "chapel.blend"
if not args.preview_only:
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)

if not args.skip_preview:
    scene.render.image_settings.file_format="JPEG"
    scene.render.image_settings.quality=95
    scene.render.filepath=str(outdir / "chapel-blender-reference.jpg")
    bpy.ops.render.render(write_still=True)
    if args.preview_only:
        sys.exit(0)

# Collapse only the statics to one atlas and mesh. Apply original bevels first;
# preserve the editable procedural materials and pieces in the saved .blend.
print("CHAPEL_DETAIL: consolidating source meshes",flush=True)
bpy.ops.object.select_all(action="DESELECT")
dependency_graph=bpy.context.evaluated_depsgraph_get()
final_meshes=[]
for obj in room_meshes:
    data=bpy.data.meshes.new_from_object(obj.evaluated_get(dependency_graph),preserve_all_data_layers=True,depsgraph=dependency_graph)
    finished=bpy.data.objects.new(obj.name+" evaluated",data)
    finished.matrix_world=obj.matrix_world
    final_meshes.append(finished)
for original,model in zip(room_meshes,final_meshes):
    bpy.context.collection.objects.link(model)
    bpy.data.objects.remove(original,do_unlink=True)
    model.select_set(True)
room_meshes=final_meshes
bpy.context.view_layer.objects.active=room_meshes[0]
bpy.ops.object.join()
merged=bpy.context.object
merged.name="Baked Chapel Interior"
merged["bibleWorldAssetRevision"]="chapel-window-v3"
merged["coordinateContract"]="Three.js chapel floor y=0; pews x=±3.25 z=-2.6,-.25,2.1; seats .475"
original_uv=merged.data.uv_layers.get("UVMap")
if original_uv:
    merged.data.uv_layers.remove(original_uv)
merged.data.uv_layers.new(name="Chapel combined bake")
print("CHAPEL_DETAIL: packing lightmap UV",flush=True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
# The carved pews contribute thousands of small islands. Keep padding in
# proportion to texels, or the gutters consume the atlas before baking.
bpy.ops.uv.smart_project(angle_limit=math.radians(64),island_margin=2.8/args.size,area_weight=.28)
bpy.ops.object.mode_set(mode="OBJECT")

image=bpy.data.images.new("Fixed afternoon light and limestone atlas",width=args.size,height=args.size,alpha=False,float_buffer=True)
for material in authoring_materials:
    node=material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image=image
    material.node_tree.nodes.active=node
scene.render.bake.use_clear=True
scene.render.bake.margin=5
scene.cycles.samples=args.samples
print(f"CHAPEL_DETAIL: baking {args.size}px final light and material atlas",flush=True)
bpy.ops.object.bake(type="COMBINED",margin=5,use_clear=True)

scene.render.image_settings.file_format="JPEG"
scene.render.image_settings.quality=91
atlas_file=outdir / "chapel-baked-atlas.jpg"
image.save_render(str(atlas_file),scene=scene)
atlas=bpy.data.images.load(str(atlas_file),check_existing=False)
atlas.pack()
mat=bpy.data.materials.new("Baked matte chapel — sRGB lighting")
mat.use_nodes=True
visible_unlit(mat,image=atlas)
merged.data.materials.clear()
merged.data.materials.append(mat)
for poly in merged.data.polygons:
    poly.material_index=0
for name in list(merged.data.color_attributes.keys()):
    merged.data.color_attributes.remove(merged.data.color_attributes[name])
for glazing in viewport_glazing:
    glazing.select_set(True)

scene.render.image_settings.file_format="PNG"
bpy.ops.export_scene.gltf(
    filepath=str(assets / "chapel.glb"),
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=True,
    # Static combined-bake surfaces are explicitly unlit; skip their normals.
    export_normals=False,
    export_texcoords=True,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_extras=True,
    export_image_format="JPEG",
)
print(f"CHAPEL_BAKE_OK mesh {len(merged.data.vertices)} verts, {(assets / 'chapel.glb').stat().st_size:,} bytes")
