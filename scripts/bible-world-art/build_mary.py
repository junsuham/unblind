"""Turn the app's original Mary sprite into a three-head 3D character.
The five base actions retain the live armature required by the carry solver.

Run Blender background from the repository, or point at another output folder:
  Blender -b --factory-startup -t 5 --python scripts/bible-world-art/build_mary.py
  Blender -b --factory-startup -t 5 --python ... -- --render
Blender +Z is up and -Y is character forward. Exported glTF uses +Y up, +Z forward.
"""
from math import cos, exp, pi, sin, sqrt, tau
from pathlib import Path
import argparse
import json
import mathutils
import bpy
from hashlib import sha256
import struct
import sys

from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
args = argparse.ArgumentParser()
args.add_argument('--render', action='store_true')
args.add_argument('--render-only', choices=('front', 'side', 'back', 'prayer', 'portrait', 'walk', 'run', 'sit', 'all'))
opts = args.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
GLB = ROOT / 'public/bible-world/art-v1/mary-pixel-v2.glb'
OUTPUT = ROOT / 'output/bible-world-art'
SPRITE = ROOT / 'public/avatars/bible-v1/mary.webp'
TURNAROUND = OUTPUT / 'mary-pixel-v2-turnaround.png'
GLB.parent.mkdir(parents=True, exist_ok=True)
OUTPUT.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.render.fps = 30
scn.unit_settings.system = 'METRIC'


def linear(hex_value):
    h = hex_value.removeprefix('#')
    nums = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(n / 12.92 if n <= .04045 else ((n + .055) / 1.055) ** 2.4 for n in nums)


def texture_sheet(name, normal=False, warm=False, coarse=1):
    n = 128
    im = bpy.data.images.new(name, n, n, alpha=False)
    if normal:
        im.colorspace_settings.name = 'Non-Color'
    pixels = []
    for j in range(n):
        y = j / n * tau
        for i in range(n):
            x = i / n * tau
            if normal:
                # A periodic, gentle weave of tightly interlaced diagonal warp threads.
                sx = (.105 * sin(29*x + 2*y) * (cos(23*y)+.3) +
                      .022 * sin(12*x - 4*y) + .012*sin(5*x+7*y))
                sy = (.091 * cos(23*y + 2*x) * (sin(29*x)+.35) +
                      .022 * sin(18*y + x))
                sx *= coarse
                sy *= coarse
                v = Vector((sx, sy, 1)).normalized()
                pixels.extend((.5 + .5*v.x, .5 + .5*v.y, .5 + .5*v.z, 1))
            else:
                noise = .003*sin(3*x+5*y) + .004*sin(6*x-11*y) + .002*sin(19*x-13*y)
                grain = .018*cos(29*x+2*y)*cos(23*y) + .009*cos(23*y)
                grain += .008*sin(43*x+sin(8*y)) + .006*sin(49*y+cos(6*x))
                c = min(.995, .902 + (noise+grain)*coarse)
                pixels.extend((c, c*(.988 if warm else 1), c*(.956 if warm else 1), 1))
    im.pixels.foreach_set(pixels)
    im.pack()
    return im


fiber_color = texture_sheet('Woven linen | tileable albedo', warm=True)
fiber_normal = texture_sheet('Woven linen | tileable tangent normals', normal=True)
fabric_factors = {}


def material(name, hex_value, roughness=.85, textile=False, spec=.25):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*linear(hex_value), 1)
    m.use_nodes = True
    tree = m.node_tree
    p = tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = m.diffuse_color
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Specular IOR Level'].default_value = spec
    if textile:
        # The Blender material uses the repeated weave as a neutral layer.
        # Store the authored tint so the same neutral image can be shared in glTF.
        fabric_factors[name] = tuple(m.diffuse_color)
        tex = tree.nodes.new('ShaderNodeTexImage')
        tex.image = fiber_color
        mul = tree.nodes.new('ShaderNodeMixRGB')
        mul.blend_type = 'MULTIPLY'
        mul.inputs[0].default_value = 1
        mul.inputs[2].default_value = m.diffuse_color
        tree.links.new(tex.outputs['Color'], mul.inputs[1])
        tree.links.new(mul.outputs['Color'], p.inputs['Base Color'])
        nt = tree.nodes.new('ShaderNodeTexImage')
        nt.image = fiber_normal
        nm = tree.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = .37
        tree.links.new(nt.outputs['Color'], nm.inputs['Color'])
        tree.links.new(nm.outputs[0], p.inputs['Normal'])
    return m


skin = material('Skin | apricot', '#f3b783', .73, spec=.22)
skin_shade = material('Skin | warm recess', '#d88862', .76, spec=.14)
lip = material('Lips | rose clay', '#9f4936', .70, spec=.17)
eye = material('Eyes | warm ivory', '#fff4e3', .42, spec=.27)
iris = material('Eyes | toasted chestnut', '#884b29', .42, spec=.27)
iris_edge = material('Eyes | chestnut rim', '#43211e', .40, spec=.30)
pupil = material('Eyes | dark pupil', '#211213', .34, spec=.33)
glint = material('Eyes | soft catchlight', '#fffdf8', .41, spec=.26)
hair = material('Hair | chestnut waves', '#49312d', .68, spec=.25)
hair_mid = material('Hair | soft chestnut highlight', '#67433b', .65, spec=.25)
hair_shade = material('Hair | chestnut shadow', '#301e20', .69, spec=.18)
linen = material('Tunic | warm unbleached linen', '#fff0cc', .85, textile=True, spec=.18)
linen_trim = material('Tunic | turned almond edge', '#e0be8b', .90, textile=True, spec=.16)
wrap = material('Wrap | slate blue folds', '#779aca', .88, textile=True, spec=.20)
binding = material('Mantle | powder blue veil', '#a3ccff', .87, textile=True, spec=.18)
leather = material('Sandals | dark chestnut leather', '#774532', .75, spec=.21)
sole = material('Sandals | walnut sole', '#523123', .89, spec=.14)


arm = bpy.data.armatures.new('Mary · skeletal rig')
rig = bpy.data.objects.new('Mary Rig', arm)
rig['sourceSpriteSha256'] = sha256(SPRITE.read_bytes()).hexdigest()
rig['turnaroundSha256'] = sha256(TURNAROUND.read_bytes()).hexdigest()
rig['designRevision'] = 'mary-sprite-3heads-01'
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
specs = {}
# Apply the same proportions to the rest mesh, bind joints and IK targets.
# Keep authored floor/seat heights stable when changing the torso-to-head ratio.
STATURE = 1.04
def stature(p):
    return Vector((1.12*p[0],1.17*p[1],STATURE*p[2]))


def ease(x):
    x = max(0.,min(1.,x))
    return x*x*(3-2*x)


def trunk(p):
    v=stature(p)
    v.x*=1.02+.065*ease((p[2]-.57)/.22)
    v.y*=1.04
    v.z+=.028*ease((p[2]-.72)/.23)
    return v


def arm_shape(p):
    v=stature(p)
    v.z+=.024*ease((p[2]-.625)/.31)
    return v


def portrait(p):
    # 1.62 m total. A 56 cm face-and-veil silhouette, short body, and
    # bright oversized eyes recover the shape language of the tiny sprite.
    x,y,z=p
    return Vector((1.005*x,1.015*y-.008,1.036+.815*(z-.998)))


def bone(name, head, tail, parent=None):
    if name in ('Head','VeilA','VeilB','Blink'): proportion=portrait
    elif name.startswith(('Hand.','Fingers.','UpperArm.','Forearm.')): proportion=arm_shape
    elif name=='Spine': proportion=trunk
    else: proportion=stature
    head,tail=proportion(head),proportion(tail)
    b = arm.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = arm.edit_bones[parent]
    specs[name] = (Vector(head), Vector(tail), parent)
    return b


bone('Root', (0,0,0), (0,0,.18))
bone('Pelvis', (0,0,.635), (0,0,.793), 'Root')
bone('Spine', (0,0,.717), (0,-.012,.947), 'Pelvis')
bone('Head', (0,-.014,.998), (0,-.017,1.362), 'Spine')
bone('Blink', (0,-.160,1.180), (0,-.160,1.223), 'Head')
bone('Drape', (0,0,.635), (0,-.008,.200), 'Pelvis')
bone('DrapeBack', (0,0,.635), (0,.008,.200), 'Pelvis')
bone('Hem', (0,0,.354), (0,-.003,.115), 'Drape')
bone('VeilA', (0,.240,1.243), (0,.248,.984), 'Head')
bone('VeilB', (0,.248,.984), (0,.221,.557), 'VeilA')
for side, s in (('L',1),('R',-1)):
    bone('UpperArm.'+side, (s*.139,-.003,.933), (s*.216,-.003,.762), 'Spine')
    bone('Forearm.'+side, (s*.216,-.003,.762), (s*.260,-.021,.625), 'UpperArm.'+side)
    bone('Hand.'+side, (s*.260,-.021,.625), (s*.306,-.043,.523), 'Forearm.'+side)
    bone('Fingers.'+side, (s*.287,-.038,.564), (s*.301,-.052,.519), 'Hand.'+side)
    bone('Thigh.'+side, (s*.081,.0,.635), (s*.091,-.017,.343), 'Pelvis')
    bone('Shin.'+side, (s*.091,-.017,.343), (s*.097,.011,.088), 'Thigh.'+side)
    bone('Foot.'+side, (s*.097,.011,.088), (s*.097,-.133,.046), 'Shin.'+side)
bpy.ops.object.mode_set(mode='OBJECT')
rig.select_set(False)

pieces = []
def mesh(name, vertices, faces, mat, weights, uvs=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    o = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(o)
    data.materials.append(mat)
    for p in data.polygons:
        p.use_smooth = True
    if uvs:
        uv = data.uv_layers.new(name='Fabric UV')
        for p in data.polygons:
            coords = [list(uvs[data.loops[idx].vertex_index]) for idx in p.loop_indices]
            # Around a circumference, keep the wrapped seam in the final strip.
            unwrap = max(c[0] for c in coords) - min(c[0] for c in coords) > .62
            for idx,(u,v) in zip(p.loop_indices,coords):
                uv.data[idx].uv = (u + (1 if unwrap and u < .5 else 0), v)
    if isinstance(weights,str):
        o.vertex_groups.new(name=weights).add(list(range(len(vertices))),1,'REPLACE')
    else:
        groups = {}
        for i, w in enumerate(weights):
            for key,value in w.items():
                if value > .00001:
                    if key not in groups:
                        groups[key] = o.vertex_groups.new(name=key)
                    groups[key].add([i],value,'REPLACE')
    pieces.append(o)
    return o


def mix(weight_a, weight_b, blend):
    return {weight_a:1-blend, weight_b:blend}


def loft_z(name, rings, mat, weight_function, n=32, pattern=None, caps=True):
    """Tailored closed cross sections: z, x-center, depth-center, width/2, depth/2."""
    vv, uv, ww, ff = [], [], [], []
    start, end = rings[0][0], rings[-1][0]
    for j,(z,x,y,rx,ry) in enumerate(rings):
        v=(z-start)/max(.0001,end-start)
        for i in range(n):
            theta = i*tau/n
            dx,dy = sin(theta)*rx, -cos(theta)*ry
            dz=0
            if pattern:
                dx,dy,dz=pattern(v,theta,dx,dy)
            vv.append((x+dx,y+dy,z+dz))
            uv.append((i/n,v))
            ww.append(weight_function(z, theta) if callable(weight_function) else {weight_function:1})
            if j:
                ff.append(((j-1)*n+i,(j-1)*n+(i+1)%n,j*n+(i+1)%n,j*n+i))
    # Ring exterior winding follows angle around +Z. The two caps face out.
    if caps:
        ff.append(tuple(range(n-1,-1,-1)))
        if caps!='hem':
            ff.append(tuple((len(rings)-1)*n+i for i in range(n)))
    return mesh(name,vv,ff,mat,ww,uv)


def ellipse(name,x,y,z,rx,ry,rz,mat,bind,segments=19,lat=9):
    return loft_z(name,[
        (z+rz*sin(t),x,y,rx*max(.001,cos(t)),ry*max(.001,cos(t)))
        for t in [-pi/2 + pi*i/lat for i in range(lat+1)]],mat,bind,segments)


def smoothpath(points, steps=3):
    points = [Vector(v) for v in points]
    out=[]
    for i,(a,b) in enumerate(zip(points,points[1:])):
        p=points[max(i-1,0)]
        q=points[min(i+2,len(points)-1)]
        for j in range(steps):
            t=j/steps
            out.append(.5*((2*a)+(-p+b)*t+(2*p-5*a+4*b-q)*t*t+(-p+3*a-3*b+q)*t*t*t))
    return out+[points[-1]]


def tube(name, start_path, widths, depths, mat, bind, n=14, smooth=2, fabric=0, cap=True, profile=None):
    """Sweep a shaped section along a centerline; widths and depths are radii."""
    path=smoothpath(start_path,smooth) if smooth!=1 else [Vector(p) for p in start_path]
    out, ff, uv, ww=[],[],[],[]
    for j,cur in enumerate(path):
        t=j/(len(path)-1)
        k=min(len(widths)-2,int(t*(len(widths)-1)))
        kf=t*(len(widths)-1)-k
        w=widths[k]*(1-kf)+widths[k+1]*kf
        d=depths[k]*(1-kf)+depths[k+1]*kf
        tangent=(path[min(len(path)-1,j+1)]-path[max(0,j-1)]).normalized()
        # Parallel transport avoids the twisting seam that a fixed reference
        # axis introduced over the shoulder and along the curved hair locks.
        if not j:
            axis=Vector((1,0,0)) if abs(tangent.x)<.86 else Vector((0,0,1))
            xx=(axis-tangent*tangent.dot(axis)).normalized()
        else:
            xx=direction.rotation_difference(tangent) @ xx
        direction=tangent
        yy=tangent.cross(xx)
        for i in range(n):
            theta=tau*i/n
            fold=(1+fabric*(.64*cos(5*theta+3*t)+.36*sin(8*theta-9*t)))
            extra=profile(t,theta) if profile else 1
            out.append(cur+fold*extra*(w*cos(theta)*xx+d*sin(theta)*yy))
            uv.append((i/n,t))
            ww.append(bind(t) if callable(bind) else {bind:1})
            if j:
                ff.append(((j-1)*n+i,(j-1)*n+(i+1)%n,j*n+(i+1)%n,j*n+i))
    if cap:
        ff.extend((tuple(range(n-1,-1,-1)), tuple((len(path)-1)*n+i for i in range(n))))
    return mesh(name,out,ff,mat,ww,uv)


def clamp(x,a=0,b=1):
    return max(a,min(b,x))


def torso_weight(z,_):
    return mix('Pelvis','Spine',clamp((z-.667)/.170))


def dress_weight(z, angle):
    if z>.696: return torso_weight(z,angle)
    waist=clamp((z-.485)/.210)
    front=clamp((cos(angle)+.65)/1.30)
    # Split the skirt at the knee. The lower front panel can now hang
    # naturally over the shins instead of sticking out past the pew.
    below=clamp((.432-z)/.172)
    lower=below*below*(3-2*below)
    return {'Pelvis':waist,'Drape':(1-waist)*front*(1-lower),
            'Hem':(1-waist)*front*lower,'DrapeBack':(1-waist)*(1-front)}


def dress_folds(z,t,dx,dy):
    skirt=1-clamp((z-.16)/.68)
    loosen=1+.126*skirt*(.53*sin(8*t-1.8*z)+.38*cos(6*t+1.9*z)+.15*sin(13*t))
    return dx*loosen,dy*loosen,.009*skirt*skirt*(sin(6*t+.72)+.53*cos(9*t))


# Warm underdress beneath the pleated outer linen.
tunica = [
    (.115,0,.011,.215,.137),(.127,0,.013,.223,.143),(.145,0,.013,.224,.144),
    (.188,0,.016,.222,.141),(.250,0,.018,.215,.129),(.316,0,.014,.208,.125),
    (.382,0,.009,.197,.118),(.449,0,.006,.181,.110),(.520,0,.007,.162,.100),
    (.581,0,.009,.153,.094),(.634,0,.008,.130,.082),(.672,0,.005,.125,.080),
    (.711,0,.002,.134,.086),(.757,0,.001,.141,.090),(.788,0,-.001,.145,.092),
    (.806,0,-.003,.147,.093),(.822,0,-.003,.147,.094),(.841,0,-.003,.147,.094),
    (.861,0,-.003,.147,.092),(.881,0,-.002,.147,.086),(.915,0,.001,.149,.074),
    (.937,0,.001,.121,.066),(.948,0,.001,.088,.054),(.958,0,-.001,.050,.045),
]
# The upper layers are opaque. Trimming the unseen lining prevents
# poke-through where the skirt doubles over at a seated hip.
lining=[row for row in tunica if row[0]<=.316]
low,high=lining[0][0],lining[-1][0]
loft_z('Single cream ankle-length tunic',lining,linen,dress_weight,52,
       lambda v,t,dx,dy:dress_folds(low+(high-low)*v,t,dx,dy),caps='hem')


def body_at(z, theta, relief=0):
    for (z0,x0,y0,rx0,ry0),(z1,x1,y1,rx1,ry1) in zip(tunica,tunica[1:]):
        if z<=z1:
            t=clamp((z-z0)/(z1-z0))
            x=x0+(x1-x0)*t
            y=y0+(y1-y0)*t
            rx=rx0+(rx1-rx0)*t
            ry=ry0+(ry1-ry0)*t
            break
    else: _,x,y,rx,ry=tunica[-1]
    dx,dy,dz=dress_folds(z,theta,sin(theta)*rx,-cos(theta)*ry)
    return (x+dx+relief*sin(theta),y+dy-relief*cos(theta),z+dz)


# Vertical folds run from a gathered waist to a free, softly scalloped
# hem. Both layers use the same skin weights so they flex together.
def tailored_panel(name,mat,low,high,relief,sections,cells,edge=False):
    vv, ww, ff, uv=[],[],[],[]
    for j in range(sections):
        theta=tau*j/sections
        for i in range(cells+1):
            u=i/cells
            z=low+(high-low)*u
            skirt=clamp((.67-z)/.4)
            dart=cos(9*theta+2*z)+.47*sin(14*theta+z)
            z += skirt**3*(.008*sin(4*theta+.31)+.003*dart)
            fold=clamp(1-abs(z-.66)/.17)
            lift=relief+(.0035+.0055*skirt+.003*fold)*dart+.0018*sin(7*theta-18*z)
            lift+=.004*sin(16*theta+.6*sin(theta*2)+z*4)*clamp((.69-z)/.13)
            # Let the gathers taper into a close-fitting inset neckline.
            if z>.895:
                lift+=(.014-lift)*clamp((z-.895)/.047)
                if edge: lift+=.0018
                z-=.015*max(0,cos(theta))**5*clamp((z-.895)/.05)
            if .673 < z < .90:
                yoke=clamp((z-.673)/.227)
                lift+=sin(pi*yoke)*(.0027*sin(13*theta+19*z)
                        +.0045*sin(7*theta-5*yoke)*cos(4*theta+yoke)
                        -.003*sin(10*theta+2*yoke))
                lift+=.0043*exp(-((z-.703)/.020)**2)*cos(6*theta+1.5)
            if edge: lift+=.0016*sin(pi*u)
            vv.append(body_at(z,theta,lift))
            ww.append(dress_weight(z,theta))
            # Constant weave spacing on cuffs, hem and the long skirt panels.
            uv.append((j/sections,u*(high-low)*1.62))
            if i:
                n=(cells+1)*j+i
                previous=(cells+1)*((j-1)%sections)+i
                ff.append((previous-1,n-1,n,previous))
    mesh(name,vv,ff,mat,ww,uv)


tailored_panel('Ivory floor-length robe',linen,.162,.969,.017,60,35)
tailored_panel('Fine rolled collar',linen_trim,.941,.962,.021,60,3,True)
tailored_panel('Hand-bound almond hem',linen_trim,.159,.175,.021,60,2,True)


def blue_sash():
    # Closed, bias-cut band, not a painted stripe. Drapes from the character's
    # left shoulder diagonally to the opposite hip and returns over the back.
    # A second fold hangs lower on the hip, as in the app's blue mantle.
    for layer in (0,1):
        vv,ff,uv,weights=[],[],[],[]
        rings,rows=76,12
        for j in range(rings):
            a=tau*j/rings
            rise=sin(a)
            low=(.545+.200*rise if layer==0 else .402+.175*rise)
            high=(.817+.155*rise if layer==0 else .660+.138*rise)
            for i in range(rows+1):
                u=i/rows
                z=low+(high-low)*u-.025*cos(a)*cos(a)+.015*cos(a*3-.4)
                folds=.005*sin(pi*u)+.004*cos(tau*(1.72*u+.11*sin(2*a)))+.002*sin(5*a-4*u)
                offset=.036+folds+.016*(1-layer)
                x,y,zz=body_at(z,a,offset)
                # Return behind the armhole rather than crossing the upper
                # sleeve. Ease the inner selvage up towards the collarbone.
                tuck=ease((zz-.709)/.181)*ease((rise-.09)/.76)
                x*=1-.375*tuck
                y*=1+.11*tuck
                vv.append((x,y,zz+.009*tuck))
                uv.append((j/rings,u*.28))
                weights.append(dress_weight(z,a))
                if i:
                    k=j*(rows+1)+i
                    m=((j-1)%rings)*(rows+1)+i
                    ff.append((m-1,k-1,k,m))
        mesh('Powder blue sash | diagonal fold',vv,ff,wrap,weights,uv)
        for idx in (0,rows):
            line=[vv[j*(rows+1)+idx] for j in range(rings)]
            line.append(line[0])
            def follow(t):
                a=t*tau
                return dress_weight(line[round(t*rings)][2],a)
            tube('Woven selvage',line,[.0031,.0031],[.0031,.0031],
                 binding if idx==rows else wrap,follow,n=6,smooth=1)


blue_sash()
loft_z('Soft transition from collar to jaw',[
    (.919,0,.002,.088,.069),(.948,0,.002,.068,.051),
    (.967,0,.002,.049,.046),(.984,0,.002,.041,.042),
    (1.000,0,.001,.039,.041),(1.017,0,-.001,.039,.043),
    (1.038,0,-.002,.044,.047),(1.053,0,-.005,.048,.049)
],skin,'Spine',32,lambda v,t,x,y:(x,y-.0022*sin(pi*v)*cos(t*5),.0015*cos(t*2)))
face_rings=[
    (1.018,0,-.080,.012,.022),(1.021,0,-.075,.055,.060),
    (1.029,0,-.070,.092,.084),(1.046,0,-.049,.133,.120),
    (1.066,0,-.031,.165,.148),(1.096,0,-.013,.196,.173),
    (1.135,0,-.003,.216,.188),(1.173,0,.002,.224,.193),
    (1.220,0,.010,.224,.198),(1.290,0,.014,.222,.200),
    (1.374,0,.018,.214,.197),(1.431,0,.021,.194,.177),
    (1.476,0,.026,.160,.145),(1.527,0,.027,.119,.108),
    (1.568,0,.028,.070,.077),(1.591,0,.029,.028,.042),(1.597,0,.030,.008,.018),
]


def face_depth(x,z):
    x=abs(x)
    def feature(cx,cz,w,h):
        return exp(-((x-cx)/w)**2-((z-cz)/h)**2)
    return (.013*feature(.117,1.145,.069,.044)
            -.007*feature(.095,1.226,.077,.045)
            +.003*feature(.089,1.30,.082,.042)
            +.004*feature(0,1.183,.036,.072)
            +.010*feature(0,1.145,.023,.021)
            +.004*feature(0,1.094,.049,.029))


def profile(z):
    # Nonuniform Hermite sections avoid the angular transitions between
    # cheekbone and mandible that were visible from a three-quarter view.
    for i,(a,b) in enumerate(zip(face_rings,face_rings[1:])):
        if z<=b[0]:
            dz=b[0]-a[0]
            t=clamp((z-a[0])/dz)
            prev=face_rings[max(i-1,0)]
            following=face_rings[min(i+2,len(face_rings)-1)]
            return tuple(x+(y-x)*ease(t)+dz*t*(1-t)*(
                (1-t)*(y-p)/(b[0]-prev[0])-t*(n-x)/(following[0]-a[0]))
                for p,x,y,n in zip(prev,a,b,following))
    return face_rings[-1]

def face_y(x,z):
    _,_,cy,rx,ry=profile(z)
    c=sqrt(max(0,1-(x/rx)**2))
    return cy-ry*c-face_depth(x,z)*c*c

# Concentrate rings around the face and redistribute meridians toward the nose.
face_rows=sorted({r[0] for r in face_rings}|{round(1.023+i*.007,4) for i in range(46)})
def sculpt_head():
    vertices,faces=[],[]
    count=66
    for row,z in enumerate(face_rows):
        _,_,cy,rx,ry=profile(z)
        for index in range(count):
            angle=index*tau/count
            angle-=.51*sin(angle)
            x=rx*sin(angle)
            y=cy-ry*cos(angle)-face_depth(x,z)*max(0,cos(angle))**2
            vertices.append((x,y,z))
            if row:
                j=row*count+index
                k=row*count+(index+1)%count
                faces.append((j-count,k-count,k,j))
    faces.extend((tuple(reversed(range(count))),tuple(range(len(vertices)-count,len(vertices)))))
    mesh('Mary | soft jaw, nasal plane and cheeks',vertices,faces,skin,'Head')
sculpt_head()

def contour(name,path,width,mat,relief=.002,sides=8):
    pts=[(x,face_y(x,z)-relief,z) for x,z in path]
    tube(name,pts,width,[v*.74 for v in width],mat,'Head',n=sides,smooth=2)

for s in (-1,1):
    ellipse('Shell of ear',s*.219,-.022,1.157,.035,.037,.054,skin,'Head',18,8)
    ellipse('Warm ear recess',s*.234,-.049,1.158,.015,.014,.027,skin_shade,'Head',14,7)
contour('Tiny smile',[(-.025,1.098),(-.016,1.095),(0,1.094),(.016,1.095),(.026,1.099)],
        [.001,.0041,.0048,.0041,.001],lip,.0026)


# Thin curved almond patches, rather than overlapping spherical eyeballs.
# The iris disks end precisely at the lids, so there are no protruding
# pupils in profile and the eye can close using only one extra shared joint.
def sculpt_eye(side):
    cx,cz=.097,1.217
    half=.061
    def bounds(x):
        u=(x-cx)/half
        m=cz+.006*u
        f=max(.0001,1-u*u)**.62
        return m-.039*f,m+.061*f*(1-.08*u)
    def depth(x,z):
        u=(x-cx)/half
        v=(z-cz)/(.044 if z<cz else .067)
        return face_y(x,z)-.0025-.013*max(0,1-u*u)*max(0,1-v*v)
    def patch(name,mat,offset,x0=cx,z0=cz,r=None):
        verts,faces=[],[]
        n,m=(24,8) if r is None else (20,6)
        for i in range(n+1):
            x=x0+(r or half)*(2*i/n-1)
            lo,hi=bounds(x)
            if r:
                span=sqrt(max(.0000001,r*r-(x-x0)**2))
                lo,hi=max(lo,z0-span),min(hi,z0+span)
            for j in range(m+1):
                z=lo+(hi-lo)*(j/m)
                verts.append((side*x,depth(x,z)-offset,z))
                if j and i:
                    k=i*(m+1)+j
                    quad=(k-m-2,k-1,k,k-m-1)
                    faces.append(quad if side>0 else quad[::-1])
        mesh(name,verts,faces,mat,'Blink')
    patch('Eye | almond sclera',eye,0)
    patch('Eye | limbal ring',iris_edge,.0013,.094,1.228,.048)
    patch('Eye | chestnut iris',iris,.0025,.094,1.221,.042)
    patch('Eye | pupil',pupil,.0039,.094,1.235,.033)
    patch('Eye | large catchlight',glint,.0056,.094-side*.016,1.254,.0098)
    patch('Eye | pin light',glint,.0058,.094+side*.017,1.206,.0043)
    for upper in (False,True):
        path,verts,faces=[],[],[]
        for i in range(21):
            u=i/10-1
            x=cx+half*u
            z=bounds(x)[int(upper)]
            path.append((side*x,depth(x,z)-.0032,z))
            # The narrow shelf bends over the eyeball, then blends back into
            # the socket. Keep the orbital rim in place during blinks.
            for j in range(6):
                v=j/5
                h=max(.001,1-u*u)**.6
                a=z+(.024 if upper else -.032)*v*h
                relief=(face_y(x,z)-depth(x,z)+.0015)*(1-ease(v))+.0007*h*sin(pi*v)-.0002*v
                verts.append((side*x,face_y(x,a)-relief,a))
                if i and j:
                    k=i*6+j
                    quad=(k-7,k-1,k,k-6)
                    faces.append(quad if (side>0)==upper else quad[::-1])
        mesh('Folded upper eyelid' if upper else 'Lower orbital rim',verts,faces,skin,'Blink')
        sizes=[.002,.0058,.0078,.0095,.0026] if upper else [.0004,.0013,.0020,.0028,.0010]
        tube('Lash arch' if upper else 'Lower lid',path,sizes,sizes,
             hair_shade if upper else skin_shade,'Blink',n=8,smooth=1)
    contour('Resting eyelid',[(side*x,z) for x,z in
             [(.038,1.210),(.055,1.191),(.088,1.178),(.117,1.182),(.144,1.199),(.158,1.222)]],
             [.0004,.0021,.0037,.0037,.0021,.0005],hair_shade,.0011)
    contour('Brow | playful arch',[(side*x,z) for x,z in
             [(.049,1.315),(.069,1.323),(.097,1.328),(.116,1.326),(.136,1.321),(.147,1.314)]],
             [.0013,.0062,.0074,.0065,.0049,.0016],hair,.0022,8)

for side in (-1,1):
    sculpt_eye(side)


def veil_weights(z):
    # The veil and curls settle on two joints with gentle spine influence.
    join=ease((1.21-z)/.28)
    end=ease((1.005-z)/.37)
    return {'Head':1-join,'VeilA':join*(1-end),'VeilB':join*end*.58,'Spine':join*end*.42}


# Off-centre part. The ear remains visible between the long chestnut
# waves, while the hair floats behind the figure's short ivory sleeves.
crown=[
    (.683,0,.155,.084,.049),(.705,0,.157,.197,.072),
    (.768,0,.148,.226,.106),(.857,0,.147,.235,.100),
    (1.005,0,.143,.240,.114),(1.090,0,.123,.247,.130),
    (1.204,0,.107,.242,.160),(1.308,0,.089,.247,.195),
    (1.403,0,.060,.252,.226),(1.470,0,.049,.233,.219),
    (1.530,0,.052,.203,.182),(1.584,0,.051,.159,.153),
    (1.625,0,.051,.092,.088),(1.644,0,.051,.011,.016),
]
loft_z('Chestnut crown and wavy fall',crown,hair,lambda z,_:veil_weights(z),44,
       lambda v,t,x,y:(x*(1+.035*cos(8*t-11*v)),y+.045*max(0,cos(t))**4,.006*cos(6*t+2*v)))


def lock(name,pts,width,depth,mat,steps=2,n=12):
    curve=smoothpath(pts,steps)
    tube(name,curve,width,depth,mat,lambda u:veil_weights(curve[round(u*(len(curve)-1))].z),
         n=n,smooth=1,fabric=.034)


for side in (-1,1):
    for i in range(3):
        v=i/2
        origin=.047
        pts=[(origin+side*(.007+.004*v),-.117+.026*v,1.552+.021*v),
             (origin+side*(.011+.036*v),-.161+.019*v,1.512+.032*v),
             (side*(.078+.030*v),-.175+.025*v,1.459+.030*v+.010*side),
             (side*(.154+.025*v),-.158+.030*v,1.397+.035*v+.011*side),
             (side*(.206+.025*v),-.115+.032*v,1.340+.037*v+.013*side),
             (side*(.235+.018*v),-.057+.032*v,1.282+.057*v+.024*side),
             (side*(.241+.008*v),.010+.011*v,1.215+.053*v)]
        lock('Swept chestnut forelock',pts,
             [.023,.031,.038,.046,.046,.033,.018],[.023,.031,.034,.039,.039,.028,.014],
             hair_mid if i==1 else hair,steps=3,n=14)
        if i==0:
            line=[(x-.006*side,y-.031,z-.009) for x,y,z in pts]
            lock('Sunlit hair ribbon',line,[.001,.005,.006,.005,.004,.003,.0006],
                 [.001,.004,.005,.004,.004,.002,.0003],hair_mid,steps=3,n=7)
    for i in range(4):
        a=i/3
        v=(a-.5)
        pts=[(side*(.208+v*.034),-.067+.12*a,1.388+.028*a),
             (side*(.236+v*.035),-.054+.14*a,1.283+.023*a),
             (side*(.242+v*.018),.031+.101*a,1.174+.021*a),
             (side*(.225+v*.058),-.008+.140*a,1.071+.026*a),
             (side*(.223+v*.053),-.003+.152*a,.973+.041*a),
             (side*(.252+v*.047),.003+.121*a,.873+.04*a),
             (side*(.246+v*.042),.009+.118*a,.782+.044*a),
             (side*(.208+v*.054),.058+.102*a,.709+.019*a),
             (side*(.223+v*.039),.061+.081*a,.651+.051*a)]
        pts=[((x+side*.015*sin(14*z+side*1.7+a))*(1-.13*a),
              y-.032*a,z+.017*sin(a*8+side)) for x,y,z in pts]
        lock('Long chestnut curl',pts,[.016,.042,.041,.048,.048,.047,.041,.024,.002],
             [.014,.048,.042,.052,.043,.041,.037,.020,.002],
             [hair,hair_mid,hair,hair_shade][i],steps=3)
    lock('Curl framing the cheek',[(side*.187,-.136,1.389),(side*.225,-.101,1.318),
         (side*.226,-.085,1.239),(side*.204,-.088,1.165),(side*.212,-.059,1.110)],
         [.014,.023,.023,.014,.001],[.014,.024,.021,.012,.001],hair,steps=3,n=10)


def mantle():
    # From the front arc over the crown to the draped hem. The curved edge
    # gives the powder-blue cloth real thickness in silhouette.
    # Width, edge y, depth at centre, edge z, centre height above the edge.
    sections=[
        (.287,-.064,-.184,1.221,.334),(.299,-.057,-.176,1.202,.382),
        (.311,-.043,-.140,1.185,.465),(.327,-.014,-.078,1.163,.522),
        (.338,.007,-.017,1.140,.566),(.342,.020,.055,1.120,.590),
        (.345,.031,.127,1.100,.574),(.347,.044,.190,1.076,.537),
        (.348,.055,.241,1.056,.464),(.350,.064,.268,1.023,.365),
        (.351,.065,.269,.996,.249),(.354,.067,.261,.969,.143),
        (.351,.057,.254,.937,.063),(.342,.055,.245,.879,.014),
        (.325,.040,.248,.771,.012),(.328,.027,.240,.676,.008),
        (.318,.021,.232,.610,-.004),(.294,.014,.234,.565,-.010),
    ]
    vv,ww,uv,ff=[],[],[],[]
    columns=48
    for j,(width,base,depth,z0,rise) in enumerate(sections):
        for i in range(columns+1):
            q=i/columns
            a=(q-.5)*pi
            k=cos(a)
            swing=ease((j-9)/8)
            folds=swing*(.012*sin(9*a+.37*j)+.005*cos(14*a+j*.13))
            x=sin(a)*(width+folds)
            y=base+k*(depth+folds)-.023*ease((2-j)/2)*sin(pi*q*2)**2
            y+=ease((j-7)/8)*k*(.013+.014*cos(9*a+.43*sin(j*.52)))
            z=z0+k*rise+swing*(.014*cos(a*6+.4)+.012*sin(4*a+.45))
            vv.append((x,y,z))
            ww.append(veil_weights(z))
            uv.append((q,j/(len(sections)-1)))
            if j and i:
                m=j*(columns+1)+i
                ff.append((m-columns-2,m-columns-1,m,m-1))
    mesh('Powder-blue hood | softly draped back',vv,ff,binding,ww,uv)
    rows=len(sections)
    for j in (0,2,rows-2,rows-1):
        line=vv[j*(columns+1):(j+1)*(columns+1)]
        if j==2: line=[(x*1.008,y-.003,z+.003) for x,y,z in line]
        if j==rows-2: line=[(x*1.008,y+.003,z) for x,y,z in line]
        radius=.0038 if j in (2,rows-2) else .008
        lock('Blue rim of the headscarf',line,[radius,radius],[radius,radius],
             wrap if j!=rows-1 else binding,steps=1,n=8)
    for start in (0,columns):
        line=vv[start::columns+1]
        lock('Turned veil edge',line,[.008,.009,.007],[.008,.008,.007],binding,steps=2,n=8)


mantle()


for side,s in (('L',1),('R',-1)):
    upper,fore,hand='UpperArm.'+side,'Forearm.'+side,'Hand.'+side
    thigh,shin,foot='Thigh.'+side,'Shin.'+side,'Foot.'+side
    tube('Ivory gathered sleeve',[(s*.085,.007,.926),(s*.129,.006,.925),
         (s*.153,.003,.901),(s*.180,-.002,.848),(s*.207,-.004,.787),
         (s*.220,-.009,.750),(s*.237,-.014,.699),(s*.249,-.015,.668),
         (s*.253,-.017,.658)],
         [.036,.051,.058,.060,.061,.062,.064,.060,.044],
         [.039,.056,.062,.063,.061,.060,.059,.056,.044],linen,
         lambda t:mix('Spine',upper,ease(t/.30)) if t<.42 else mix(upper,fore,ease((t-.42)/.33)),
         n=22,smooth=2,fabric=.067,cap=True)
    tube('Embroidered sleeve edge',[(s*.242,-.015,.680),(s*.245,-.016,.673),
         (s*.248,-.017,.663),(s*.254,-.018,.655)],
         [.065,.067,.065,.047],[.059,.061,.059,.044],linen_trim,fore,n=20,smooth=2,fabric=.027)
    tube('Forearm and continuous tapered palm',[(s*.213,-.005,.788),(s*.221,-.010,.756),
         (s*.233,-.015,.715),(s*.247,-.019,.665),(s*.254,-.020,.641),
         (s*.260,-.021,.625),(s*.267,-.024,.612),(s*.274,-.029,.596),
         (s*.282,-.033,.578),(s*.289,-.036,.564),(s*.294,-.039,.555)],
         [.029,.038,.035,.027,.023,.021,.023,.028,.032,.029,.016],
         [.030,.036,.033,.026,.021,.018,.018,.017,.016,.013,.009],skin,
         lambda t:mix(upper,fore,clamp((t+.01)/.25)) if t<.37 else mix(fore,hand,ease((t-.37)/.28)),n=20,smooth=3)
    for k in range(4):
        fx=s*(.264+.0135*k)
        reach=[.051,.057,.052,.043][k]
        start=.568+.0035*(k-1)
        curl=.011+.003*k
        tube('Curled fingertip',[(fx,-.037,start),(fx+s*.010,-.040,start-.018),
              (fx+s*.015,-.041-curl*.43,start-reach*.70),(fx+s*.015,-.041-curl*.87,start-reach*.91),
              (fx+s*.013,-.041-curl,start-reach)],
              [.009,.008,.0072,.0061,.002],[.009,.008,.0067,.0054,.002],skin,
              lambda u:mix(hand,'Fingers.'+side,ease(u/.60)*(.59+.132*k)),n=8,smooth=2)
    tube('Turned thumb',[(s*.263,-.030,.601),(s*.248,-.042,.584),
         (s*.249,-.055,.563),(s*.254,-.059,.555)],[.012,.012,.010,.004],[.011,.012,.009,.004],skin,hand,n=10,smooth=2)

    tube('Calf under ankle hem',[(s*.091,-.016,.320),(s*.092,-.014,.291),
          (s*.096,.002,.239),(s*.098,.011,.164),(s*.097,.009,.085),(s*.097,.002,.056)],
          [.021,.036,.039,.030,.027,.025],[.024,.038,.041,.032,.031,.025],skin,
          lambda t:mix(thigh,shin,clamp((t+.08)/.32)) if t<.74 else mix(shin,foot,clamp((t-.78)/.22)),
          n=19,smooth=2)
    footc=s*.097
    tube('Small bare foot top',[(footc,.046,.044),(footc,.018,.049),(footc,-.023,.043),
         (footc,-.064,.036),(footc-.006*s,-.101,.034),(footc-.008*s,-.133,.029)],
         [.026,.035,.035,.045,.046,.024],[.021,.033,.027,.021,.019,.012],skin,foot,n=21,smooth=3)
    tube('Walnut brown sandal sole',[(footc,.046,.016),(footc,.031,.017),(footc,-.018,.015),
         (footc,-.070,.017),(footc-.007*s,-.120,.016),(footc-.012*s,-.141,.019)],
         [.003,.033,.036,.046,.044,.006],[.004,.013,.014,.015,.015,.004],sole,foot,n=23,smooth=3)
    for i,(y,z,w) in enumerate(((-.089,.041,.043),(-.041,.049,.038))):
        tube('Chestnut leather sandal strap',[(footc-w+.005,y+.012,z-.015),(footc-w*.59,y+.008,z+.009),
             (footc,y-.002,z+.021),(footc+w*.54,y-.010,z+.011),(footc+w-.003,y-.015,z-.016)],
             [.004,.005,.005,.006,.004],[.007,.012,.014,.012,.005],leather,foot,n=10,smooth=2)
    tube('Soft rear sandal strap',[(footc-.029,.019,.037),(footc-.025,.041,.043),(footc,.049,.044),
          (footc+.025,.041,.044),(footc+.027,.018,.038)],[.004,.010,.009,.009,.004],[.003,.005,.005,.004,.003],
          leather,foot,n=10,smooth=2)
# Weld the geometry handling to one skinned object. Different materials remain
# distinct primitives, but per-finger/per-strand parts no longer cost a draw.
bpy.ops.object.select_all(action='DESELECT')
for o in pieces:
    groups={g.name for g in o.vertex_groups}
    if groups.intersection(('Head','VeilA','VeilB','Blink')): proportion=portrait
    elif any(g.startswith(('UpperArm.', 'Forearm.', 'Hand.')) for g in groups): proportion=arm_shape
    elif any(g.startswith(('Thigh.', 'Shin.', 'Foot.')) for g in groups): proportion=stature
    else: proportion=trunk
    foot=next((g.name for g in o.vertex_groups if g.name.startswith('Foot.')),None)
    for vertex in o.data.vertices:
        p=vertex.co.copy()
        if foot:
            axle=.097 if foot.endswith('.L') else -.097
            p.x=axle+1.08*(p.x-axle)
            p.y*=1.095
        vertex.co=proportion(p)
    o.select_set(True)
bpy.context.view_layer.objects.active = pieces[0]
bpy.ops.object.join()
body = bpy.context.object
body.name = 'Mary · powder blue veil and ivory tunic'
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')


def complexion():
    # Store the warmth of the cheeks, ear and nose and the deeper orbital
    # planes in the skin primitive itself, with no new material or texture.
    # This also keeps the portrait and the unlit mobile fallback in sync.
    attr=body.data.color_attributes.new(name='Complexion',type='BYTE_COLOR',domain='POINT')
    base=skin.diffuse_color[:3]
    keys={g.index for g in body.vertex_groups if g.name in ('Head','Blink')}
    for v in body.data.vertices:
        r,g,b=base
        if any(a.group in keys for a in v.groups):
            x,y,z=v.co
            x=abs(x)/1.005
            z=(z-1.036)/.815+.998
            def field(u,w,f,h):
                return exp(-((x-u)/f)**2-((z-w)/h)**2)
            cheek=field(.126,1.144,.046,.023)
            flush=1.96*cheek+.24*field(0,1.145,.027,.019)+.68*field(.228,1.154,.027,.049)
            orbit=field(.093,1.245,.068,.039)
            warm=ease((.026-y)/.066)
            shadow=warm*.08*orbit
            r*=1-shadow+.044*flush
            g*=1-1.17*shadow-.175*flush
            b*=1-1.23*shadow-.114*flush
        attr.data[v.index].color=(r,g,b,1.)
    node=skin.node_tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name=attr.name
    skin.node_tree.links.new(node.outputs['Color'],skin.node_tree.nodes['Principled BSDF'].inputs['Base Color'])


complexion()
sole_slot=next(i for i,m in enumerate(body.data.materials) if m==sole)
sole_clearance=min(body.data.vertices[i].co.z for face in body.data.polygons
                   if face.material_index==sole_slot for i in face.vertices)
skin_modifier = body.modifiers.new('Chapel skeleton', 'ARMATURE')
skin_modifier.object = rig
body.parent = rig


# ── Animation authoring ───────────────────────────────────────────────────
def rotate_x(a):
    return Matrix.Rotation(a,3,'X')


def two_bone(start, target, pole, upper, lower):
    direction=(target-start).normalized()
    length=clamp((target-start).length,abs(upper-lower)+.0006,upper+lower-.0007)
    plane=(pole-start)-direction*(pole-start).dot(direction)
    if plane.length < .00001:
        plane = direction.cross(Vector((0,0,1)))
    proj=(upper**2-lower**2+length**2)/(2*length)
    radius=sqrt(max(0,upper**2-proj**2))
    knee=start+direction*proj+plane.normalized()*radius
    return knee,start+direction*length


def limb_len(key):
    return (specs[key][1]-specs[key][0]).length


rest = {b.name:b.matrix_local.copy() for b in arm.bones}
def transform(head, aim, name, twist=0):
    rot = ((specs[name][1] - specs[name][0]).normalized()).rotation_difference(aim.normalized()) @ rest[name].to_quaternion()
    if twist:
        rot = mathutils.Quaternion(aim.normalized(),twist) @ rot
    return Matrix.Translation(head) @ rot.to_matrix().to_4x4()


def praying_hand(key, wrist, aim, side):
    # Keep palms parallel: shortest-arc rotation alone can roll the thumbs
    # through one another when the hand goes from hanging to almost upright.
    def basis(axis, normal):
        along=axis.normalized()
        across=along.cross(normal).normalized()
        return Matrix((across,across.cross(along),along))
    joint=arm.bones[key]
    source=basis(joint.tail_local-joint.head_local,Vector((0,-1,0)))
    target=basis(aim,Vector((side,0,0)))
    rotation=target.transposed()@source@rest[key].to_3x3()
    return Matrix.Translation(wrist)@rotation.to_4x4()


def pose(mode, progress):
    t=progress*tau
    hip=Vector((0,0,.635))
    lean, gaze, flying, drop, drop_back = .009*sin(t), -.015*sin(t), 0, 0, 0
    turn=.045*sin(t-.2)-.012
    shoulder_twist=.026*sin(t)-.021
    counterpoise=0.
    if mode=='Idle':
        # Stand over the left heel, with that hip higher, the opposite leg
        # relaxed forward and the rib cage balancing across the supporting foot.
        hip+=Vector((.016+.003*sin(t),.004,-.009))
        counterpoise=.032+.007*sin(t-.35)
        shoulder_twist=.045+.015*sin(t-.12)
        turn=.038+.035*sin(t-.25)
        lean=.022+.009*sin(t)
        gaze=.017-.015*sin(t-.30)
    # The blink is shorter than a footfall. Keep the face composed and
    # eyelids closed for the whole prayer, including reduced-motion playback.
    shut=1 if mode=='Pray' else 0
    if mode in ('Idle','Sit'):
        shut=clamp(1-abs(progress-.625)*17)
    if mode in ('Walk','Run'):
        flying=mode=='Run'
        turn=.017*cos(t-.34)
        shoulder_twist=(.133 if flying else .102)*cos(t-.14)
        hip += Vector((.018*sin(t),.005,-.011*cos(2*t)-(.061 if flying else .024)))
        lean=(.108 if flying else .047)+.017*cos(2*t)
        gaze=-(.017 if flying else .012)-.010*cos(2*t)
        # Swing the skirt around the shins at full stride rather than letting
        # the faster leg poke through a rigid hem. Two billows per gait cycle.
        stride=.5+.5*cos(2*t-.16)
        drop=(.36 if flying else .19)+.159*stride
        drop_back=(.20 if flying else .095)+(.15 if flying else .108)*stride
    elif mode=='Sit':
        hip=Vector((0,.010,.513+.0018*sin(t)))
        lean=.056+.014*sin(t)
        gaze=.034
        drop=1.33
        drop_back=1.19
    elif mode=='Pray':
        turn=shoulder_twist=0
        hip=Vector((0,.106,.289+.003*sin(t)))
        lean=.17+.012*sin(t)
        gaze=.250+.019*sin(t)
        drop=.78
        drop_back=.57

    hip=stature(hip)
    if mode=='Sit': hip.z=.514+.002*sin(t)
    if mode=='Pray': hip.z=.346+.002*sin(t)
    matrix={}
    for name in specs:
        matrix[name]=rest[name].copy()
    basis=Matrix.Rotation(shoulder_twist,3,'Z')@Matrix.Rotation(counterpoise,3,'Y')@rotate_x(lean)
    pelvic=Matrix.Rotation(-.89*counterpoise,3,'Y')@rotate_x(lean*.28)
    matrix['Pelvis']=transform(hip,pelvic@Vector((0,0,1)),'Pelvis')
    spine_start=hip+Matrix.Rotation(-.25*counterpoise,3,'Y')@(specs['Spine'][0]-specs['Pelvis'][0])
    spine_aim=basis@(specs['Spine'][1]-specs['Spine'][0])
    matrix['Spine']=transform(spine_start,spine_aim,'Spine',shoulder_twist)
    head=spine_start+basis@(specs['Head'][0]-specs['Spine'][0])
    matrix['Head']=transform(head,Matrix.Rotation(-.48*counterpoise,3,'Y')@rotate_x(lean*.39+gaze)@Vector((0,-.003,.364)),'Head',turn)
    matrix['Blink']=matrix['Head']@rest['Head'].inverted_safe()@rest['Blink']@Matrix.Diagonal((1,1-.97*shut,1,1))
    matrix['Blink'].translation+=matrix['Head'].to_3x3()@rest['Head'].to_3x3().inverted_safe()@Vector((0,.045*shut,0))
    matrix['Drape']=transform(hip,Vector((0,-sin(drop),-cos(drop))), 'Drape')
    matrix['DrapeBack']=transform(hip,Vector((0,sin(drop_back),-cos(drop_back))), 'DrapeBack')
    if mode=='Idle':
        matrix['Drape']=transform(hip,Vector((-.048,-.181,-1)), 'Drape')
        matrix['DrapeBack']=transform(hip,Vector((-.053,-.015,-1)), 'DrapeBack')
    if mode=='Sit':
        # Keep the fabric on top of the lap and gather the rear hem between
        # hip and backrest instead of letting it hang through the wooden seat.
        matrix['Drape']=matrix['Drape']@Matrix.Diagonal((.94,.86,.90,1))
        matrix['DrapeBack']=matrix['DrapeBack']@Matrix.Diagonal((.92,.32,.85,1))
        matrix['DrapeBack'].translation.z+=.024
    if mode=='Pray':
        # Separate front and back flex avoids the rigid skirt becoming a
        # horizontal, meter-wide sheet as the knees and hem come together.
        for key in ('Drape','DrapeBack'):
            length=.775 if key=='Drape' else .687
            matrix[key]=matrix[key]@Matrix.Diagonal((.86,length,.82,1))
            matrix[key].translation.z-=.010
        matrix['Drape'].translation.y+=.006
        matrix['DrapeBack'].translation.y-=.062
    matrix['Hem']=matrix['Drape']@rest['Drape'].inverted_safe()@rest['Hem']
    if mode=='Sit':
        hem_start=hip+Vector((0,-.285,-.013))
        matrix['Hem']=transform(hem_start,Vector((0,-.14,-1)),'Hem')@Matrix.Diagonal((.929,.93,.88,1))
    follows = [('VeilA',-lean*.51+.013*sin(t)),('VeilB',-.025*sin(t-.6)-gaze*.18)]
    for name,adjust in follows:
        parent=specs[name][2]
        r=rest[parent].inverted_safe() @ rest[name]
        drift=(.069 if flying else .038 if mode=='Walk' else .009)
        matrix[name]=matrix[parent]@r@Matrix.Rotation(adjust,4,'X')@Matrix.Rotation(drift*sin(t-(.75 if name=='VeilB' else .28)),4,'Z')

    for side,s in (('L',1),('R',-1)):
        offset=t+(pi if s<0 else 0)
        shoulder=spine_start+basis@(specs['UpperArm.'+side][0]-specs['Spine'][0])
        knee_from=hip+stature((s*.081,0,0))
        wrist=Vector((s*(.205+.004*sin(t+s)),-.058+.006*cos(t+s)+s*.018,.622+.003*sin(t)))
        fingertip=Vector((s*-.006,-.018,-.108))
        arm_pole=Vector((s*.225,.158,.778))
        ankle=Vector((s*.097,.011,.088))
        foot_dir=Vector((0,-.144,-.042))
        leg_pole=Vector((s*.092,-.645,.308))
        wrist_roll=-s*1.02
        if mode=='Idle':
            knee_from=hip+pelvic@stature((s*.081,0,0))
            shoulder+=Vector((-.004*s,0,-.004))
            if s>0:
                ankle=Vector((.103,.035,.088))
                wrist=Vector((.235+.003*sin(t),-.061+.005*sin(t-.47),.603+.002*sin(t)))
                arm_pole=Vector((.268,.17,.76))
                fingertip=Vector((-.008,-.021,-.105))
                wrist_roll=-1.29
            else:
                ankle=Vector((-.071,-.042,.088))
                wrist=Vector((-.223,-.088+.004*sin(t),.615+.004*sin(t+.25)))
                arm_pole=Vector((-.266,.141,.73))
                fingertip=Vector((.020,-.020,-.098))
                wrist_roll=1.54
        if mode in ('Walk','Run'):
            # Steady in-place foot arcs: the scene sets root speed on the floor.
            reach=.219 if flying else .158
            lift=max(0,sin(offset))*(.132 if flying else .067)
            ankle += Vector((0,reach*cos(offset),lift))
            foot_dir=rotate_x(-max(0,sin(offset+.20))*(.51 if flying else .32))@foot_dir
            wrist += Vector((s*.012,(-.184 if flying else -.139)*cos(offset-.1),
                            hip.z/STATURE-.635+.039*abs(cos(offset-.1))))
            fingertip.y=-.010-.038*cos(offset-.18)
            if flying:
                wrist.z=hip.z/STATURE+.100+.080*cos(offset-.10)
                wrist.y=-.154-.116*cos(offset-.10)
                arm_pole=Vector((s*.313,.190,.616))
        elif mode=='Sit':
            ankle=Vector((s*.103,-.302,.089))
            leg_pole=Vector((s*.096,-.64,.414))
            wrist=Vector((s*.087,-.193,.601))
            arm_pole=Vector((s*.234,.062,.644))
            fingertip=Vector((.012*s,-.111,-.036))
            wrist_roll=-s*.62
        elif mode=='Pray':
            ankle=Vector((s*.083,.314,.126))
            leg_pole=Vector((s*.095,-.154,.044))
            foot_dir=Vector((0,.085,-.127))
            wrist=Vector((s*.011,-.253,.538+.003*sin(t)))
            arm_pole=Vector((s*.228,.009,.429))
            fingertip=Vector((-s*.009,-.014,.105))
            wrist_roll=-s*.63
        wrist,arm_pole,ankle,leg_pole=map(stature,(wrist,arm_pole,ankle,leg_pole))
        if mode=='Idle':
            ankle.z-=sole_clearance
        if mode=='Sit':
            wrist.z+=.027
            arm_pole.z-=.021
            ankle.y+=.068
        if mode=='Pray':
            wrist.z-=.016
            arm_pole.z-=.016
        bend,wrist=two_bone(shoulder,wrist,arm_pole,limb_len('UpperArm.'+side),limb_len('Forearm.'+side))
        knees,ankle=two_bone(knee_from,ankle,leg_pole,limb_len('Thigh.'+side),limb_len('Shin.'+side))
        if mode=='Pray':
            # Rest both knees on the floor instead of letting the bent IK
            # chain choose a point below the floor under the calf-length hem.
            knee_hint=Vector((s*.091,-.017,.079))
            knees=ankle-(ankle-knee_hint).normalized()*limb_len('Shin.'+side)
        elif flying:
            fingertip=(wrist-bend).normalized()*.68+Vector((0,-.22,-.03))
        targets=[
          ('UpperArm.',shoulder,bend-shoulder,0),
          ('Forearm.',bend,wrist-bend,0),
          ('Hand.',wrist,fingertip,wrist_roll),
          ('Thigh.',knee_from,knees-knee_from,0),
          ('Shin.',knees,ankle-knees,0),
          ('Foot.',ankle,foot_dir,0)
        ]
        for prefix, start, aim, twist in targets:
            key=prefix+side
            matrix[key]=(praying_hand(key,start,aim,s) if (mode=='Pray' or flying) and prefix=='Hand.'
                         else transform(start,aim,key,twist))
        if mode=='Idle':
            # Rotate planted sandals only about the floor normal, never the
            # ankle pitch. Both soles stay still through the breathing cycle.
            key='Foot.'+side
            matrix[key]=Matrix.Translation(ankle)@Matrix.Rotation(.098 if s>0 else -.28,4,'Z')@rest[key].to_3x3().to_4x4()
        key='Fingers.'+side
        hand='Hand.'+side
        offset=matrix[hand]@rest[hand].inverted_safe()
        knuckle=rest[key].translation
        curl=(.87 if s>0 else .71)+.04*sin(t+s) if mode=='Idle' else 0.
        matrix[key]=offset@Matrix.Translation(knuckle)@rotate_x(curl).to_4x4()@Matrix.Translation(-knuckle)@rest[key]
    if mode=='Pray':
        for key in matrix:
            if key!='Root':
                matrix[key].translation.z-=.020
    return matrix


def set_pose(matrix):
    for key in specs:
        pb=rig.pose.bones[key]
        parent=specs[key][-1]
        mb = rest[key].inverted_safe() @ matrix[key]
        if parent:
            mb=(rest[parent].inverted_safe() @ rest[key]).inverted_safe() @ matrix[parent].inverted_safe() @ matrix[key]
        pb.rotation_mode='QUATERNION'
        pb.matrix_basis=mb


rig.animation_data_create()
actions={}
for state, frames in [('Idle',73),('Walk',31),('Run',25),('Sit',73),('Pray',73)]:
    action=bpy.data.actions.new(state)
    action.use_fake_user=True
    actions[state]=action
    rig.animation_data.action=action
    sampling=set(range(1,frames,3))|{frames}
    if state in ('Idle','Sit'):
        sampling.update(range(41,52))
    for frame in sorted(sampling):
        set_pose(pose(state,(frame-1)/(frames-1)))
        for pb in rig.pose.bones:
            # Exclude the root from animation to keep network position authoritative.
            if pb.name=='Root': continue
            pb.keyframe_insert(data_path='location',frame=frame,group=pb.name)
            pb.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=pb.name)
            if pb.name in ('Drape','DrapeBack','Hem','Blink'):
                pb.keyframe_insert(data_path='scale',frame=frame,group=pb.name)
    rig.animation_data.action=None


def export():
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = rig
    for pb in rig.pose.bones: pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(GLB), export_format='GLB', use_selection=True,
                             export_yup=True, export_skins=True, export_animations=True,
                             export_animation_mode='ACTIONS', export_optimize_animation_size=True,
                             export_anim_slide_to_zero=True, export_force_sampling=True,
                             export_extras=True)
    with GLB.open('rb') as f:
        magic, version, _ = struct.unpack('<4sII', f.read(12))
        ln,json_type=struct.unpack('<I4s',f.read(8))
        content=json.loads(f.read(ln))
        remaining=f.read()
    # Blender 5.3 can emit the neutral RGB image of the MixRGB graph but
    # omit its color factor. Reinsert our source factors without repainting or
    # becoming dependent on the importer's handling of custom shader metadata.
    for item in content.get('materials',[]):
        if item.get('name') in fabric_factors:
            pbr=item['pbrMetallicRoughness']
            assert 'baseColorTexture' in pbr and 'normalTexture' in item
            pbr.setdefault('baseColorFactor', fabric_factors[item['name']])
    json_data=json.dumps(content,ensure_ascii=False,separators=(',',':')).encode('utf-8')
    json_data+=b' ' * ((-len(json_data))%4)
    header_size=12+8+len(json_data)
    data=struct.pack('<4sII',magic,version,header_size+len(remaining))
    data+=struct.pack('<I4s',len(json_data),json_type)+json_data+remaining
    GLB.write_bytes(data)
    exported={a['name'] for a in content.get('animations',[])}
    assert exported==set(actions), (exported,set(actions))
    assert len(content.get('skins',[]))==1
    actual={k for node in content['nodes'] for k in node.get('extras',{})}
    assert {'sourceSpriteSha256','turnaroundSha256'}<=actual
    print('Mary GLB:', GLB.stat().st_size, 'bytes;', sorted(exported))


def area(name, at, target, power, size, color):
    l=bpy.data.lights.new(name,'AREA')
    l.energy,l.shape,l.size,l.color=power,'DISK',size,color
    o=bpy.data.objects.new(name,l)
    bpy.context.collection.objects.link(o)
    o.location=at
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()


def studio():
    # Studio exists only in .blend review and optional offline turntable stills.
    # The selected-character GLB deliberately has no cameras/lights/floor.
    bg=material('Studio matte warm clay','#a48670',.97,spec=.02)
    bpy.ops.mesh.primitive_plane_add(size=400)
    bpy.context.object.name='Studio floor (not exported)'
    bpy.context.object.data.materials.append(bg)
    area('Large soft north light',(-2.9,-3.8,4.4),(0,0,.9),360,3.1,(1,.82,.68))
    area('Cooler fill',(2.7,-1.8,2.0),(0,0,.9),108,2.4,(.76,.84,1))
    area('Soft crown rim',(-1.3,2.9,3.1),(0,0,1.05),240,2.7,(1,.82,.65))
    world=bpy.data.worlds.new('Soft weak studio fill')
    world.use_nodes=True
    world.node_tree.nodes['Background'].inputs['Strength'].default_value=.24
    world.node_tree.nodes['Background'].inputs['Color'].default_value=(.455,.357,.27,1)
    scn.world=world
    camdata=bpy.data.cameras.new('Clay studio character lens')
    cam=bpy.data.objects.new('Clay studio character lens',camdata)
    bpy.context.collection.objects.link(cam)
    scn.camera=cam
    camdata.type='ORTHO'
    scn.render.engine='CYCLES'
    scn.cycles.samples=14
    scn.cycles.use_denoising=True
    scn.render.resolution_x=660
    scn.render.resolution_y=800
    scn.render.resolution_percentage=100
    scn.view_settings.view_transform='AgX'
    scn.view_settings.look='AgX - Medium High Contrast'
    return cam


def gallery(cam, label):
    if label in ('front','side','back'):
        cam.location={'front':(0,-5.7,.889),'side':(5.7,0,.889),'back':(0,5.7,.889)}[label]
        subject=(0,0,.889)
        cam.data.ortho_scale=1.99
        state='Idle'
    elif label=='portrait':
        cam.location=(1.30,-5.7,1.53)
        subject=(0,0,1.244)
        cam.data.ortho_scale=.956
        state='Idle'
    elif label in ('walk','run','sit'):
        cam.location=(2.1,-4.7,1.30)
        subject=(0,0,.80)
        cam.data.ortho_scale=1.92
        state=label.capitalize()
    else:
        cam.location=(3.3,-4.2,1.80)
        subject=(0,0,.695)
        cam.data.ortho_scale=1.63
        state='Pray'
    cam.rotation_euler=(Vector(subject)-cam.location).to_track_quat('-Z','Y').to_euler()
    rig.animation_data.action=actions[state]
    scn.frame_set(1)
    scn.render.filepath=str(OUTPUT/('mary-pixel-v2-'+label+'.png'))
    bpy.ops.render.render(write_still=True)


if not opts.render_only:
    export()
cam=studio()
if not opts.render_only:
    for path,label in [(SPRITE,'01 | App pixel sprite (source)'),(TURNAROUND,'02 | Canonical 3D turnaround')]:
        image=bpy.data.images.load(str(path),check_existing=True)
        image.name=label
        image.use_fake_user=True
        image.pack()
    rig.animation_data.action=actions['Idle']
    scn.frame_set(1)
    cam.location=(0,-5.7,.889)
    cam.rotation_euler=(Vector((0,0,.889))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=1.99
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT/'mary-pixel-v2.blend'),compress=True)
if opts.render or opts.render_only:
    for view in ('front','side','back','prayer','portrait','walk','run','sit'):
        if opts.render_only in (None,'all',view):
            gallery(cam,view)
