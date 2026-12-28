"""Build Bible World's Paul: 3D from the app's canonical Paul sprite and turnaround.

Run Blender 5.x in background: --python scripts/bible-world-art/build_paul.py --
Add --render for neutral front, back, profile and pose inspection renders.
The Blender character looks down -Y; glTF therefore faces +Z with +Y up.
No external mesh, texture, animation, or runtime provider is required.
"""
from math import asin, cos, exp, pi, sin, sqrt, tau
from pathlib import Path
import argparse
from hashlib import sha256
import json
import struct
import sys

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'public/bible-world/art-v1'
PROOF = ROOT / 'output/bible-world-art'
SPRITE = ROOT / 'public/avatars/bible-v1/paul.webp'
TURNAROUND = PROOF / 'paul-v1-turnaround.png'
parser = argparse.ArgumentParser()
parser.add_argument('--render', action='store_true')
parser.add_argument('--preview-only', action='store_true')
options = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
ART.mkdir(parents=True, exist_ok=True)
PROOF.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.fps = 30

def clamp(x, lo=0, hi=1):
    return max(lo, min(hi, x))

def linear(hex_color):
    n = tuple(int(hex_color[i:i+2],16)/255 for i in (0,2,4))
    return tuple(c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in n)

def weave():
    n=96
    im=bpy.data.images.new('Paul | embedded tileable linen normal',n,n,alpha=False)
    im.colorspace_settings.name='Non-Color'
    px=[]
    for j in range(n):
        y=j/n*tau
        for i in range(n):
            x=i/n*tau
            v=Vector((.083*sin(19*x+2*y)*(.53+cos(24*y))+.03*sin(8*x-5*y),
                      .072*cos(24*y+2*x)*(.47+sin(19*x))+.025*cos(12*y),1)).normalized()
            px.extend(((1+v.x)*.5,(1+v.y)*.5,(1+v.z)*.5,1))
    im.pixels.foreach_set(px)
    im.pack()
    return im

fiber_normal=weave()

def mat(name, color, rough=.76, textile=False, spec=.26):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*linear(color),1)
    m.use_nodes=True
    nt=m.node_tree
    p=nt.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=m.diffuse_color
    p.inputs['Roughness'].default_value=rough
    p.inputs['Specular IOR Level'].default_value=spec
    if textile:
        tex=nt.nodes.new('ShaderNodeTexImage'); tex.image=fiber_normal
        tex.interpolation='Linear'
        nm=nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value=.76
        nt.links.new(tex.outputs['Color'],nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'],p.inputs['Normal'])
    return m

skin=mat('Paul sprite | warm peach skin','eca971',.71,spec=.20)
pigment=skin.node_tree.nodes.new('ShaderNodeVertexColor')
pigment.layer_name='Pigment'
skin.node_tree.links.new(pigment.outputs['Color'],skin.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
skin_shadow=mat('Warm contact tone | ear and cheek','c97952',.77)
lip=mat('Soft clay | smile','873d2e',.74)
sclera=mat('Warm ivory | sclera','fff3e2',.35)
iris=mat('Chestnut brown | lower iris','86502d',.26)
dark=mat('Deep umber | brows, lashes and pupil','2a1717',.41)
light=mat('Eye catchlight','fffcf4',.2)
hair=mat('Dark cocoa | brushed waves','49302b',.74)
hair_lit=mat('Cocoa | chestnut tips','604037',.79)
hair_dark=mat('Cocoa | deep brown hair shadow','322021',.80)
linen=mat('Paul sprite | cream linen','efd29c',.89,True)
lining=mat('Rolled linen edge and leg wrap','d1a263',.90,True)
mantle=mat('Paul sprite | mulberry mantle','7c234b',.88,True)
binding=mat('Plum | raised rim','953354',.9,True)
mantle_dark=mat('Plum | deep fold','501934',.92,True)
leather=mat('Chestnut | cord and sandals','96512c',.87)
sole=mat('Walnut | sandal sole','4b271f',.93)
parchment=mat('Scroll | cream papyrus','ffdb94',.89)
paper_edge=mat('Scroll | rolled edge','bf8244',.86)

arm=bpy.data.armatures.new('Paul | skeletal rig')
rig=bpy.data.objects.new('PaulRig',arm)
bpy.context.collection.objects.link(rig)
rig['sourceSpriteSha256']=sha256(SPRITE.read_bytes()).hexdigest()
if TURNAROUND.is_file():
    rig['turnaroundSha256']=sha256(TURNAROUND.read_bytes()).hexdigest()
rig['designRevision']='jerusalem-paul-sprite-04'
rig['artDirection']='Paul, three-head sprite silhouette: receding waves, wide brown eyes, plum shawl and letter.'
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
spec={}
# Apply the same proportions to the rest mesh, bind joints and IK targets.
# Keep authored floor/seat heights stable when changing the torso-to-head ratio.
STATURE = 1.035
HEAD_BASE=1.067
def stature(p):
    return Vector((1.059*p[0],1.080*p[1],STATURE*p[2]))


def portrait(p):
    # The pivot at the base of the skull stays attached to the spine even
    # across sit/kneel blends and the external cross-carry adjustment.
    return Vector((1.050*p[0],1.105*p[1]-.023,HEAD_BASE+.799*(p[2]-.998)))


def bone(name, head, tail, parent=None):
    proportion=portrait if name in PORTRAIT_BONES else stature
    head,tail=proportion(head),proportion(tail)
    b=arm.edit_bones.new(name)
    b.head,b.tail=head,tail
    if parent: b.parent=arm.edit_bones[parent]
    spec[name]=(Vector(head),Vector(tail),parent)

PORTRAIT_BONES={'Head','Eyes','ClosedLid','Brows','Gaze'}
bone('Root',(0,0,0),(0,0,.18))
bone('Pelvis',(0,0,.635),(0,0,.790),'Root')
bone('Spine',(0,0,.717),(0,-.012,.947),'Pelvis')
bone('Head',(0,-.014,.998),(0,-.017,1.362),'Spine')
for name,height in (('Eyes',1.230), ('ClosedLid',1.212), ('Brows',1.328), ('Gaze',1.230)):
    bone(name,(0,-.160,height),(0,-.160,height+.015),'Head')
bone('Drape',(0,0,.635),(0,-.008,.20),'Pelvis')
bone('KneeFold',(0,-.095,.372),(0,-.110,.202),'Drape')
bone('DrapeBack',(0,0,.635),(0,.008,.200),'Pelvis')
bone('MantleTail',(0,.095,.800),(0,.10,.46),'Spine')
bone('Letter',(0,0,0),(0,0,.22),'Root')
for side,s in (('L',1),('R',-1)):
    bone('UpperArm.'+side,(s*.147,-.003,.931),(s*.221,-.004,.749),'Spine')
    bone('Forearm.'+side,(s*.221,-.004,.749),(s*.265,-.021,.584),'UpperArm.'+side)
    bone('Hand.'+side,(s*.265,-.021,.584),(s*.314,-.043,.465),'Forearm.'+side)
    bone('Knuckle.'+side,(s*.295,-.044,.516),(s*.305,-.053,.483),'Hand.'+side)
    bone('Fingertip.'+side,(s*.305,-.053,.483),(s*.305,-.066,.464),'Knuckle.'+side)
    bone('Thigh.'+side,(s*.085,0,.635),(s*.099,-.017,.343),'Pelvis')
    bone('Shin.'+side,(s*.099,-.017,.343),(s*.105,.011,.088),'Thigh.'+side)
    bone('Foot.'+side,(s*.105,.011,.088),(s*.105,-.142,.044),'Shin.'+side)
bpy.ops.object.mode_set(mode='OBJECT')
rig.select_set(False)
rest={b.name:b.matrix_local.copy() for b in arm.bones}

parts=[]
def mesh(name, verts, faces, material, weights, uv=None):
    me=bpy.data.meshes.new(name)
    me.from_pydata(verts,[],faces)
    me.update()
    o=bpy.data.objects.new(name,me)
    bpy.context.collection.objects.link(o)
    me.materials.append(material)
    if uv:
        layer=me.uv_layers.new(name='ArtUV')
        for f in me.polygons:
            pts=[uv[me.loops[i].vertex_index] for i in f.loop_indices]
            seam=max(p[0] for p in pts)-min(p[0] for p in pts)>.67
            for index,(u,v) in zip(f.loop_indices,pts):
                tiling=3 if material in (linen,mantle,binding,lining) else 1
                layer.data[index].uv=((u+(1 if seam and u<.5 else 0))*tiling,v*tiling)
    for f in me.polygons: f.use_smooth=True
    if isinstance(weights,str):
        o.vertex_groups.new(name=weights).add(list(range(len(verts))),1,'REPLACE')
    else:
        groups={}
        for index, weights_at_vertex in enumerate(weights):
            assert abs(sum(weights_at_vertex.values())-1)<1e-5, (name,weights_at_vertex)
            for key,val in weights_at_vertex.items():
                if val<=1e-6: continue
                if key not in groups: groups[key]=o.vertex_groups.new(name=key)
                groups[key].add([index],val,'REPLACE')
    parts.append(o)
    return o

def blend(a,b,q): return {a:1-q,b:q}

def between(t,seq):
    t=clamp(t)*(len(seq)-1)
    i=min(int(t),len(seq)-2)
    return seq[i]*(1-t+i)+seq[i+1]*(t-i)

def sections(name,rings,material,binding,n=32,profile=None,caps=True):
    """Circumferential sections. Each ring is (height, center_x, center_y, width, depth)."""
    n=max(10,round(n*.78))
    v,f,w,uv=[],[],[],[]
    lo,hi=rings[0][0],rings[-1][0]
    for j,(z,x,y,rx,ry) in enumerate(rings):
        t=(z-lo)/max(.00001,hi-lo)
        for i in range(n):
            a=tau*i/n
            dx,dy,dz=rx*sin(a),-ry*cos(a),0
            if profile: dx,dy,dz=profile(z,a,dx,dy)
            v.append((x+dx,y+dy,z+dz))
            w.append(binding(z,a) if callable(binding) else {binding:1})
            uv.append((i/n,t))
            if j: f.append(((j-1)*n+i,(j-1)*n+(i+1)%n,j*n+(i+1)%n,j*n+i))
    if caps:
        f.extend((tuple(range(n-1,-1,-1)),tuple((len(rings)-1)*n+i for i in range(n))))
    return mesh(name,v,f,material,w,uv)

def ellipse(name,x,y,z,rx,ry,rz,material,binding,n=20,levels=10,slant=0):
    levels=max(6,round(levels*.79))
    rows=[]
    for j in range(levels+1):
        a=-pi/2+pi*j/levels
        c=max(.001,cos(a))
        rows.append((z+rz*sin(a),x,y,rx*c,ry*c))
    return sections(name,rows,material,binding,n,
                    None if not slant else lambda z,a,dx,dy:(dx,dy+dx*slant,0))

def spline(p,sub=3):
    p=[Vector(x) for x in p]
    out=[]
    for i,(a,b) in enumerate(zip(p,p[1:])):
        c,d=p[max(0,i-1)],p[min(len(p)-1,i+2)]
        for j in range(sub):
            t=j/sub
            out.append(.5*((2*a)+(b-c)*t+(2*c-5*a+4*b-d)*t*t+(3*a-c-3*b+d)*t**3))
    return out+[p[-1]]

def tube(name,control,width,depth,material,bind,n=13,smooth=3,ripple=0,cap=True):
    n=max(7,round(n*.83))
    path=spline(control,min(smooth,2))
    vertices,faces,w,uv=[],[],[],[]
    previous=None
    for j,p in enumerate(path):
        t=j/(len(path)-1)
        tangent=(path[min(j+1,len(path)-1)]-path[max(j-1,0)]).normalized()
        basis=previous
        if basis is None or abs(tangent.dot(basis))>.95:
            basis=Vector((1,0,0)) if abs(tangent.x)<.86 else Vector((0,0,1))
        x=(basis-tangent*basis.dot(tangent)).normalized()
        previous=x
        y=tangent.cross(x)
        for i in range(n):
            a=tau*i/n
            variation=1+ripple*(.72*cos(a*5+3*t)+.37*sin(9*a-4*t))
            vertices.append(p+variation*(x*between(t,width)*cos(a)+y*between(t,depth)*sin(a)))
            w.append(bind(t) if callable(bind) else {bind:1})
            uv.append((i/n,t))
            if j: faces.append(((j-1)*n+i,(j-1)*n+(i+1)%n,j*n+(i+1)%n,j*n+i))
    if cap: faces.extend((tuple(range(n-1,-1,-1)),tuple((len(path)-1)*n+i for i in range(n))))
    return mesh(name,vertices,faces,material,w,uv)

# The torso/profile is distinct from Mary: straight broad shoulders, a slightly
# shorter tunic, a tied dark belt, and substantial weighted calf fabric.
tunic=[
 (.210,0,.012,.187,.133),(.225,0,.012,.193,.134),(.249,0,.011,.191,.131),
 (.300,0,.010,.187,.128),(.374,0,.006,.185,.118),(.449,0,.003,.179,.109),
 (.514,0,.005,.168,.093),(.568,0,.006,.151,.086),(.615,0,.005,.144,.088),
 (.668,0,.004,.150,.093),(.727,0,.001,.154,.105),(.779,0,-.002,.160,.108),
 (.836,0,-.006,.167,.103),(.886,0,-.001,.172,.092),(.925,0,-.002,.160,.074),
 (.949,0,-.002,.127,.068),(.967,0,-.006,.062,.052),(.975,0,-.006,.055,.048)
]

def tunic_weights(z,a):
    if z>=.635: return blend('Pelvis','Spine',clamp((z-.635)/.187))
    if z>.528: bottom=clamp((.635-z)/.107)*.7
    else: bottom=.7+clamp((.528-z)/.26)*.30
    front=clamp((cos(a)+.56)/1.12)
    # Near each knee, the material follows that side's thigh instead of
    # behaving like a static tube. Keeping the front center blended preserves
    # the fullness of the hem when the legs start a step, sit or kneel.
    lateral=sin(a)
    flex=clamp((.570-z)/.198)*clamp(.16+1.38*abs(lateral))*.115
    left=clamp((lateral+.36)/.72)
    knee_fold=clamp((.385-z)/.092)
    return {'Pelvis':1-bottom,'Drape':bottom*(1-flex)*front*(1-knee_fold),
            'KneeFold':bottom*(1-flex)*front*knee_fold,
            'DrapeBack':bottom*(1-flex)*(1-front),'Thigh.L':bottom*flex*left,
            'Thigh.R':bottom*flex*(1-left)}

def tunic_folds(z,a,dx,dy):
    lower=1-clamp((z-.215)/.44)
    # Six long guilloche-like folds soften and disappear at the cinched waist.
    amp=(.096*lower+.06+.057*max(0,1-abs(z-.585)/.17))*(1-.81*exp(-((z-.634)/.040)**2))
    phase=a+.04*sin(z*14+a*2)
    p=1+amp*(.67*sin(phase*7+z*4.7)+.51*cos(phase*11-z*4)+.36*cos(a*15+z*8))
    p-=.028*sin(a*4+z*45)*exp(-((z-.64)/.113)**2)
    fullness=1+.105*lower**2
    return dx*p*fullness,dy*p*fullness,lower**2*(.005*sin(a*8+.45)+.010*sin(a*2-.15))

sections('Full garment | freely draped cream tunic',tunic,linen,tunic_weights,76,tunic_folds)
sections('Tunic hem | rolled visible worn edge',
         [(z,0,.012,rx,ry) for z,rx,ry in ((.214,.189,.133),(.222,.195,.136),(.233,.196,.137),(.238,.191,.135))],
         lining,tunic_weights,76,tunic_folds,False)
sections('Neck | continuous taper from clavicle to jaw',[
    (.928,0,.002,.122,.077),(.961,0,.003,.095,.073),
    (.990,0,.003,.078,.067),(1.016,0,.002,.067,.059),
    (1.042,0,.002,.061,.054),(1.071,0,.003,.057,.051),
    (1.114,0,.002,.055,.053),(1.139,0,.002,.054,.052)],
    skin,lambda z,a:blend('Spine','Head',clamp((z-1.026)/.106)),32,
    lambda z,a,x,y:(x,y-.004*max(0,cos(a))**16*exp(-((z-1.047)/.022)**2),0))
tube('Folded binding against the mantle',[(-.064,-.032,.963),(-.042,-.057,.957),
     (0,-.074,.950),(.044,-.055,.957),(.064,-.030,.964)],
     [.004,.009,.009,.009,.004],[.003,.006,.006,.006,.003],mantle,'Spine',9)
# A double-twisted belt and two short tails, tied as in the home sprite.
for turn in (0,pi):
    cord=[]
    for i in range(73):
        a=tau*i/72
        rr=.004*cos(a*19+turn)
        cord.append(((.163+rr)*sin(a),-(.113+rr)*cos(a),.615+.005*sin(a*19+turn)+.009*sin(a)))
    tube('Waist | braided cord',cord,[.013],[.013],leather,'Pelvis',8,smooth=1,cap=False)
ellipse('Waist | round knot',.022,-.121,.612,.026,.021,.026,leather,'Pelvis',17,9)
for s in (-1,1):
    tube('Waist | loose cord end',[(.023,-.124,.613),(.022+s*.018,-.126,.573),
         (.017+s*.021,-.133,.521+.019*s),(.021+s*.017,-.144,.469+.023*s)],
         [.012,.014,.013,.010],[.011,.013,.012,.010],leather,lambda t:blend('Pelvis','Drape',.8*t),10)
    ellipse('Waist | rounded tassel knot',.021+s*.017,-.144,.469+.023*s,.012,.013,.016,
            leather,lambda z,a:blend('Pelvis','Drape',.8),12,7)
def mantle_profile(theta,v):
    c,s=cos(theta),sin(theta)
    front,back=max(0,c),max(0,-c)
    # The shoulders are actually covered: the cloth wraps outside the sleeve
    # at the first shoulder ring before stretching down to the long back fold.
    top=1.084+.003*s+.010*front
    bot=.833-.060*s-.145*front-.542*back**1.18-.065*s*back
    z=top+(bot-top)*v+.008*sin(7*theta+3*v)*v*v-.006*s*s*sin(v*pi)
    broad=sin(pi/2*min(1,v/.39))
    fold=(.010*sin(6*theta+2.8*v)+.007*cos(11*theta-4*v)+.003*sin(17*theta+v*11))*v
    x=s*(.077+.154*broad-.056*max(0,(v-.51)/.49)+fold+.072*back*v)
    y=-c*(.090+.067*broad+fold-.006*max(0,(v-.55)/.45)+.039*back*v)-.002
    # Three broad transverse cloth ridges fade at the side seams without
    # breaking the sillhouette into disconnected stacked pieces.
    y-=c*(.021*sin(v*6*pi+front*.64+2.4*s)+.004*sin(v*13*pi+s*4))*(front+back*.48)*sin(pi*v)
    # The folded top of the shawl stands away from the neck and rolls
    # over the clavicle, instead of the high taper of a cone-shaped cape.
    z+=.008*cos(v*9*pi+.3*s)*exp(-((v-.11)/.14)**2)
    y+=.009*back*cos(14*theta+v*3)*v
    return (x,y,z)

def mantle_mesh(name,v0,v1,material,raise_by=0, faces_out=True):
    N=60
    STEPS=34 if v1-v0>.5 else 3
    vv,ww,ff,uv=[],[],[],[]
    for j in range(STEPS+1):
        v=v0+(v1-v0)*j/STEPS
        for i in range(N):
            a=tau*i/N
            x,y,z=mantle_profile(a,v)
            x+=raise_by*sin(a); y-=raise_by*cos(a)
            front=clamp((cos(a)+.28)/.97)
            tail=clamp((v-.35)/.65)*max(0,-cos(a))
            vv.append((x,y,z))
            sleeve=clamp((abs(sin(a))-.76)/.24)*clamp((v-.25)*1.8)*.43
            ww.append({'Spine':1-tail-sleeve,'MantleTail':tail,
                       'UpperArm.L' if x>=0 else 'UpperArm.R':sleeve})
            uv.append((i/N,v*1.8))
            if j:
                f=((j-1)*N+i,(j-1)*N+(i+1)%N,j*N+(i+1)%N,j*N+i)
                ff.append(f if not faces_out else tuple(reversed(f)))
    return mesh(name,vv,ff,material,ww,uv)

mantle_mesh('Mantle | continuous scarf, asymmetric back and shoulders',0,1,mantle)
mantle_mesh('Mantle | narrow woven neck facing',.015,.048,binding,.002)
mantle_mesh('Mantle | edge of the folded scarf',.852,.876,binding,.0027)
mantle_mesh('Mantle | finished rolled hem',.962,1.002,mantle_dark,.0045)
# Front, profile and three-quarter views must share the same round outline.
# The crown-to-chin distance is about a third of the full standing height.
face_table=[
 (1.000,0,-.030,.043,.063),(1.015,0,-.029,.096,.110),(1.040,0,-.024,.139,.141),
 (1.074,0,-.017,.168,.159),(1.117,0,-.008,.194,.178),(1.155,0,-.004,.207,.187),
 (1.204,0,.001,.214,.191),(1.244,0,.003,.216,.191),(1.284,0,.003,.216,.191),
 (1.343,0,.005,.216,.194),(1.395,0,.008,.215,.195),(1.458,0,.012,.204,.192),
 (1.511,0,.015,.184,.178),(1.549,0,.018,.152,.151),(1.582,0,.018,.107,.109),
 (1.601,0,.018,.065,.065),(1.611,0,.018,.003,.003)]

def g(x,center,width): return exp(-((x-center)/width)**2)

def face_shape(z,a,x,y):
    # Only a hint of a button nose. Rounded cheeks stay clear of the huge
    # brown irises and leave the outline readable on a phone.
    f=max(0,cos(a))
    y-=f*(.013*g(abs(x),.125,.072)*g(z,1.181,.052)+.017*g(x,0,.022)*g(z,1.171,.023))
    return x,y,0

def face_point(z,a,expand=0):
    z=clamp(z,face_table[0][0],face_table[-1][0])
    for (z0,_,cy0,rx0,ry0),(z1,_,cy1,rx1,ry1) in zip(face_table,face_table[1:]):
        if z<=z1:
            t=(z-z0)/(z1-z0)
            x=(rx0+(rx1-rx0)*t+expand)*sin(a)
            y=cy0+(cy1-cy0)*t-(ry0+(ry1-ry0)*t+expand)*cos(a)
            x,y,_=face_shape(z,a,x,y)
            return Vector((x,y,z))
    raise AssertionError(z)

def skin_at(x,z):
    return face_point(z,asin(clamp(x/face_point(z,pi/2).x,-1,1))).y

def sculpt():
    n=64
    v,f=[],[]
    zs=sorted({z for z,*_ in face_table}|{round(1.114+.009*i,4) for i in range(14)})
    for j,z in enumerate(zs):
        for i in range(n):
            a=tau*(i/n-.5)
            v.append(face_point(z,a-.48*sin(a)))
            if j:
                k=(j-1)*n
                f.append((k+i,k+(i+1)%n,k+n+(i+1)%n,k+n+i))
    f.extend((tuple(range(n-1,-1,-1)),tuple(range(len(v)-n,len(v)))))
    mesh('Head | Paul sprite rounded jaw and broad forehead',v,f,skin,'Head')
sculpt()

def eye_point(s,u,v,depth=0):
    x=s*(.086+.061*u)
    z=1.232+.066*v+.004*u
    bulge=max(0,1-u*u-v*v)
    return x,skin_at(x,z)-.003-.019*bulge-depth,z

def eye_patch(s,name,cx,cy,rx,ry,depth,material,target='Gaze'):
    n=24
    v,f=[],[]
    for j in range(6):
        r=.003+.997*j/5
        for i in range(n):
            a=tau*i/n
            v.append(eye_point(s,cx+rx*r*cos(a),cy+ry*r*sin(a),depth))
            if j:
                k=(j-1)*n
                face=(k+i,k+n+i,k+n+(i+1)%n,k+(i+1)%n)
                f.append(face if s>0 else tuple(reversed(face)))
    f.append(tuple(range(n)) if s>0 else tuple(range(n-1,-1,-1)))
    mesh(name,v,f,material,target)

for s in (-1,1):
    ellipse('Ear | rounded outline',s*.215,-.008,1.183,.045,.040,.067,skin,'Head',22,12)
    ellipse('Ear | warm bowl',s*.230,-.037,1.187,.023,.013,.039,skin_shadow,'Head',17,10,s*.35)
    tube('Ear | ear fold',[(s*.218,-.048,1.196),(s*.234,-.047,1.202),
         (s*.236,-.048,1.184),(s*.226,-.047,1.174)],
         [.002,.006,.006,.002],[.002,.005,.005,.002],skin,'Head',9)
    eye_patch(s,'Eyes | ivory',0,0,1,.96,0,sclera,'Eyes')
    eye_patch(s,'Eyes | dark outer ring',-.085,.006,.672,.958,.0028,dark)
    eye_patch(s,'Eyes | chestnut iris',-.085,-.077,.567,.802,.0046,iris)
    eye_patch(s,'Eyes | glossy pupil',-.085,.14,.445,.677,.006,dark)
    eye_patch(s,'Eyes | primary catchlight',-.085-.235*s,.438,.155,.186,.008,light)
    eye_patch(s,'Eyes | reflected sun',-.085+.230*s,-.424,.070,.081,.008,light)
    tube('Eyes | upper lash line',[eye_point(s,cos(a*pi/10),.948*sin(a*pi/10),.004) for a in range(11)],
         [.002,.005,.007,.007,.005,.002],[.002,.005,.006,.006,.004,.002],dark,'Eyes',9)
    def face_arc(points,depth):
        return [(s*x,skin_at(s*x,z)-depth,z) for x,z in points]
    tube('Eyes | sleepy prayer lash',face_arc([(.034,1.234),(.055,1.218),(.082,1.213),
         (.109,1.217),(.137,1.235)],.006),[.001,.005,.006,.005,.001],[.001,.004,.004,.004,.001],
         dark,'ClosedLid',10)
    tube('Brow | short rounded arch',face_arc([(.034,1.322),(.055,1.340),(.093,1.347),
         (.125,1.343),(.151,1.325)],.005),
         [.004,.014,.016,.012,.001],[.003,.008,.009,.007,.001],hair_dark,'Brows',11)

# The exposed forehead and horizontal side waves distinguish Paul from the
# other avatars even at a distance. All locks grow out of the same hair cap.
def scalp(a,t):
    c=cos(a)
    edge=1.090+.485*max(0,c)**.58+.041*abs(sin(a))-.017*g(c,.965,.035)
    edge+=.010*sin(a*5+.7)
    z=1.611-(1.611-edge)*t**1.68
    theta=a+.13*sin(pi*t)+.022*sin(5*a+4*t)
    thick=(.031+.0065*sin(13*a+6*t)+.005*cos(a*4-t*15))*min(1,t*6)*min(1,1.80-1.6*t)
    p=face_point(z,theta,thick)
    p.z+=.038*(1-t)+.012*sin(pi*t)*cos(a*6+t*5)
    return p

def hair_cap():
    n=70
    vs,fs=[],[]
    for j in range(25):
        for i in range(n):
            vs.append(scalp(tau*i/n,.002+.998*j/24))
            if j:
                k=(j-1)*n
                fs.append((k+i,k+n+i,k+n+(i+1)%n,k+(i+1)%n))
    fs.append(tuple(range(n-1,-1,-1)))
    mesh('Hair | broad receding hairline',vs,fs,hair_dark,'Head')
hair_cap()

for i in range(17):
    a=tau*i/17
    path=[scalp(a+.11*sin(5*t+i*.6),.034+.924*t) for t in (0,.15,.31,.50,.70,.84,1)]
    tube('Hair | soft swept crown',path,[.001,.014,.025,.030,.025,.015,.002],
         [.001,.009,.012,.014,.008,.005,.001],hair if i%5!=2 else hair_lit,'Head',10,ripple=.034)
for s in (-1,1):
    for j in range(4):
        z=1.532-.083*j
        pts=[]
        for i in range(7):
            u=i/6
            a=1.05+.094*j+1.65*u
            h=z-.193*u+.018*sin(tau*u-.4)
            pts.append(face_point(h,s*a,.011+.018*sin(pi*u)))
        tube('Hair | ridged swept side curl',pts,[.001,.022,.031,.032,.027,.017,.001],
             [.001,.044,.054,.056,.054,.040,.001],hair_lit if j==1 else hair,'Head',13,ripple=.035)
    tube('Hair | sideburn',[(s*.178,-.078,1.495),(s*.203,-.079,1.414),
         (s*.209,-.088,1.342),(s*.201,-.099,1.235),(s*.193,-.084,1.142)],
         [.005,.019,.024,.018,.007],[.004,.024,.024,.018,.003],hair,'Head',12)

def beard_point(a,t):
    u=min(1,abs(a)/1.60)
    lo=1.004+.070*u*u
    hi=1.082+.140*u**2-.012*g(u,.52,.29)
    z=lo+t*(hi-lo)
    p=face_point(z,a,.014+.021*sin(pi*t)+.004*sin(12*a+4*t))
    p.z-=.015*(1-t)
    return p

def soft_beard():
    n=46
    vs,fs=[],[]
    for j in range(12):
        for i in range(n+1):
            a=-1.78+3.56*i/n
            vs.append(beard_point(a,j/11))
            k=j*(n+1)+i
            if i and j: fs.append((k,k-1,k-n-2,k-n-1))
    mesh('Beard | jaw and rounded chin',vs,fs,hair_dark,'Head')
soft_beard()
for i in range(17):
    a=-1.50+i*3/16
    pts=[beard_point(a+.035*sin(j+i*.62),.947-.178*j) for j in range(6)]
    width=.019+.004*sin(4.234*i)
    tube('Beard | short blended curl',pts,[.002,width*.7,width,width*.74,.002],
         [.002,.009,.012,.011,.001],hair if i not in (2,7,13) else hair_lit,'Head',10)
for s in (-1,1):
    pts=[(.000,1.129),(.016,1.129),(.031,1.124),(.050,1.113),(.066,1.086),(.079,1.070)]
    tube('Beard | small curved moustache',[(s*x,skin_at(s*x,z)-.005,z) for x,z in pts],
         [.005,.012,.014,.014,.010,.002],[.003,.010,.011,.013,.010,.003],hair_dark,'Head',11)
tube('Mouth | gentle smile',[(x,skin_at(x,z)-.005,z) for x,z in [
     (-.035,1.109),(-.021,1.099),(0,1.096),(.021,1.099),(.035,1.109)]],
     [.0004,.0025,.0035,.0025,.0004],[.0007,.0027,.003,.0027,.0007],lip,'Head',9)

# The parchment sits in its own local space. Its joint follows the palm
# during Idle only and collapses into the torso on every other clip.
sections('Letter | rolled parchment',[
    (-.128,0,0,.032,.032),(-.124,0,0,.036,.036),(-.117,0,0,.035,.035),
    (.090,0,0,.035,.035),(.114,0,0,.037,.037),(.119,0,0,.035,.035)],
    parchment,'Letter',26)
for sign in (-1,1):
    z=.120 if sign>0 else -.129
    paper=[]
    for i in range(31):
        t=i/30
        r=.003+.032*t
        paper.append((r*cos(t*4*pi),r*sin(t*4*pi),z))
    tube('Letter | spiral in cut end',paper,[.0028,.0036],[.0032,.0036],leather,'Letter',8,smooth=1)
    sections('Letter | rolled lip',[(z-.006,0,0,.035,.035),(z-.003,0,0,.040,.040),
             (z+.002,0,0,.041,.041),(z+.004,0,0,.034,.034)],paper_edge,'Letter',26,caps=False)
    tube('Letter | hollow rolled rim',[(.036*cos(i*pi/14),.036*sin(i*pi/14),z+.003*sign)
         for i in range(29)],[.004],[.004],parchment,'Letter',8,smooth=1,cap=False)
tube('Letter | folded side edge',[(.031,-.018,-.121),(.032,-.017,-.036),
     (.032,-.017,.054),(.031,-.018,.116)],[.002,.003,.003,.002],[.002,.003,.003,.002],paper_edge,'Letter',8)
# A closed grip is a different shape to the open prayer hands. These three
# soft folds wrap the paper itself, so no thumb floats free when it sways.
for k in range(3):
    z=-.043+.019*k
    tube('Letter | curled fingertips',[(.051,.002,z),(.042,-.021,z),(.021,-.034,z),
         (-.002,-.038,z+.001),(-.011-.003*k,-.035,z+.003)],
         [.016,.016,.013,.011,.004],[.011,.012,.011,.010,.005],skin,'Letter',10)

for side,s in (('L',1),('R',-1)):
    upper,fore,hand='UpperArm.'+side,'Forearm.'+side,'Hand.'+side
    thigh,shin,foot='Thigh.'+side,'Shin.'+side,'Foot.'+side
    tube('Mantle | tailored shoulder beneath outer fold',
         [(s*.083,.003,.922),(s*.134,.002,.906),(s*.158,.000,.881),(s*.175,-.004,.865)],
         [.030,.042,.052,.053],[.045,.052,.056,.062],mantle,
         lambda t:blend('Spine',upper,.10+.85*t),n=19,ripple=.028,cap=True)
    # One skinned surface across the cuff, one across the wrist. A separate
    # overlapping cuff or palm produces visible zig-zag seams when twisting.
    sleeve=tube('Short sleeve | rolled woven cuff',
         [(s*.120,.003,.908),(s*.156,.002,.898),(s*.181,.000,.870),(s*.205,-.003,.819),
          (s*.216,-.005,.784),(s*.218,-.005,.778),(s*.222,-.006,.770),
          (s*.224,-.006,.761),(s*.228,-.007,.750),(s*.230,-.008,.745)],
         [.022,.043,.066,.078,.079,.082,.086,.086,.079,.063],
         [.023,.040,.056,.070,.072,.076,.078,.078,.074,.060],linen,
         lambda t:blend('Spine',upper,clamp((t+.08)/.30)) if t<.50 else blend(upper,fore,clamp((t-.49)/.93)),
         n=21,ripple=.042)
    sleeve.data.materials.append(lining)
    # Select the complete cuff rings, avoiding a triangular material seam
    # where the bent sleeve crosses a fixed world-height threshold.
    segs=(len(sleeve.data.polygons)-2)//18
    for polygon in sleeve.data.polygons:
        if 10*segs<=polygon.index<18*segs or polygon.index==18*segs+1:
            polygon.material_index=1
    tube('Elbow to palm | blended knuckles, wrist and tendons',
         [(s*.217,-.003,.787),(s*.228,-.009,.749),(s*.244,-.015,.705),
          (s*.257,-.018,.655),(s*.265,-.021,.621),(s*.271,-.026,.606),
          (s*.278,-.029,.588),(s*.291,-.038,.560),(s*.298,-.043,.549)],
         [.046,.055,.053,.042,.036,.037,.042,.039,.019],
         [.043,.053,.049,.042,.035,.033,.029,.025,.016],skin,
         lambda t:blend(upper,fore,clamp((t+.03)/.25)) if t<.30 else blend(fore,hand,clamp((t-.32)/.37)),n=21)
    # The relaxed curl is animated, not baked into the prayer/grip hand.
    def small_joint(t):
        if t<.45: return blend(hand,'Knuckle.'+side,clamp(t/.36))
        return blend('Knuckle.'+side,'Fingertip.'+side,clamp((t-.45)/.39))
    for j in range(4):
        xx=s*(.270+.013*j)
        reach=[.035,.043,.041,.030][j]
        tube('Small hand | separately modeled finger',
             [(xx,-.040,.566),(xx+.009*s,-.045,.553),
              (xx+.016*s,-.050-.001*j,.562-reach*.70),(xx+.016*s,-.058-.002*j,.562-reach*.96),
              (xx+.015*s,-.060-.002*j,.562-reach)],
              [.0088,.008,.0068,.005,.002],[.007,.008,.006,.005,.002],skin,small_joint,n=9,smooth=2)
    tube('Small hand | angled thumb with visible knuckle',
         [(s*.268,-.035,.598),(s*.252,-.054,.582),(s*.253,-.058,.564),(s*.267,-.063,.553)],
         [.012,.011,.009,.002],[.009,.011,.009,.003],skin,hand,n=10)
    # The tunic folds over, and independently of, the underlying knees.
    tube('Leg | continuous thigh and rounded knee',
         [(s*.087,.000,.587),(s*.091,-.011,.468),(s*.098,-.017,.372),
          (s*.099,-.017,.343),(s*.100,-.010,.318),(s*.101,-.006,.278)],
         [.023,.031,.038,.041,.042,.042],[.022,.029,.038,.040,.039,.041],skin,
         lambda t:blend(thigh,shin,clamp((t-.38)/.36)),n=20,ripple=.033)
    tube('Calf | tapered muscle beneath tunic',
         [(s*.098,-.010,.343),(s*.100,-.007,.280),(s*.104,.003,.236),
          (s*.106,.010,.166),(s*.105,.010,.088)],
         [.028,.043,.051,.046,.041],[.028,.043,.047,.044,.039],skin,
         lambda t:blend(thigh,shin,clamp((t+.08)/.39)),n=20)
    tube('Foot | bridge and toes underneath straps',
         [(s*.106,.051,.052),(s*.106,.020,.054),(s*.106,-.030,.044),
          (s*.105,-.075,.039),(s*.099,-.111,.033),(s*.094,-.134,.032)],
         [.026,.037,.039,.047,.047,.025],[.017,.032,.030,.023,.018,.013],skin,foot,n=22)
    tube('Leather sandal | shaped footbed and thicker edge',
         [(s*.107,.052,.017),(s*.107,.035,.019),(s*.106,-.017,.017),
          (s*.104,-.073,.018),(s*.098,-.122,.018),(s*.094,-.145,.019)],
         [.005,.034,.039,.050,.048,.007],[.004,.014,.015,.014,.013,.004],sole,foot,n=22)
    for j in range(5):
        # Toe profiles are shallow, with natural-size spacing.
        x=s*(.068+.015*j)
        ellipse('Feet | shallow visible toe',x,-.130+.004*j,.032,.009,.015-.001*j,.010,skin,foot,10,7)
    for y,z,w in ((-.086,.041,.046),(-.030,.054,.039)):
        c=s*.103
        tube('Leather sandal | double cross straps',
             [(c-w,y+.010,z-.016),(c-w*.55,y+.005,z+.015),(c,y-.004,z+.024),
              (c+w*.55,y-.010,z+.011),(c+w,y-.013,z-.015)],
             [.004,.005,.006,.005,.004],[.006,.013,.015,.013,.005],leather,foot,n=10,smooth=2)
    tube('Leather sandal | loop behind ankle',
         [(s*.105-.031,.017,.039),(s*.105-.026,.040,.046),(s*.105,.052,.046),
          (s*.105+.027,.038,.045),(s*.105+.030,.017,.039)],
         [.004,.009,.011,.010,.004],[.004,.005,.007,.005,.003],leather,foot,n=10,smooth=2)

def skin_pigment(name,p):
    # Vary the complexion on the actual surface, with no baked-in light
    # direction; the same embedded vertex data is used by Blender and glTF.
    r,g0,b=skin.diffuse_color[:3]
    x,y,z=abs(p.x),p.y,p.z
    if name.startswith('Head |'):
        front=clamp(-y/.11)
        cheek=g(x,.135,.058)*g(z,1.172,.033)
        warmth=.45*cheek*front
        return (r*(1+.12*warmth),g0*(1-.56*warmth),b*(1-.22*warmth),1)
    if name.startswith('Neck'): return (.86*r,.81*g0,.80*b,1)
    if name.startswith('Ear'): return (.99*r,.82*g0,.76*b,1)
    if name.startswith('Eyes'): return (.80*r,.74*g0,.70*b,1)
    if name.startswith('Small hand'): return (r,.93*g0,.92*b,1)
    return (r,g0,b,1)

bpy.ops.object.select_all(action='DESELECT')
for o in parts:
    proportion=portrait if all(g.name in PORTRAIT_BONES for g in o.vertex_groups) else stature
    foot=next((group.name for group in o.vertex_groups if group.name.startswith('Foot.')),None)
    palm=o.name.startswith(('Elbow to palm','Small hand'))
    hues=(o.data.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
          if o.data.materials[0]==skin else None)
    for vertex in o.data.vertices:
        p=vertex.co.copy()
        if hues: hues.data[vertex.index].color=skin_pigment(o.name,p)
        if palm:
            w=clamp((.773-p.z)/.152)
            p.z-=.037*w+.095*max(0,.621-p.z)
            p.y=-.021+(p.y+.021)*(1+.12*w)
            p.x+=.27*w*(p.x-(.277 if p.x>0 else -.277))
        if foot:
            axle=.105 if foot.endswith('.L') else -.105
            p.x=axle+1.50*(p.x-axle)
            p.y*=1.13
            p.z*=1.07
        vertex.co=proportion(p)
    o.select_set(True)
bpy.context.view_layer.objects.active=parts[0]
bpy.ops.object.join()
body=bpy.context.object
body.name='Paul | detailed sculpt, mantle and articulated linen'
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')
mod=body.modifiers.new('Paul skeleton','ARMATURE')
mod.object=rig
body.parent=rig

def rx(r):
    return Matrix.Rotation(r,3,'X')

def length(name):
    return (spec[name][1]-spec[name][0]).length

def solve(start,target,pole,upper,lower):
    delta=target-start
    direction=delta.normalized()
    limit=clamp(delta.length,abs(upper-lower)+.0008,upper+lower-.0009)
    toward_pole=pole-start
    plane=toward_pole-direction*toward_pole.dot(direction)
    if plane.length<1e-5: plane=direction.cross(Vector((0,0,1)))
    distance=(upper*upper-lower*lower+limit*limit)/(2*limit)
    bend=start+direction*distance+plane.normalized()*sqrt(max(0,upper*upper-distance*distance))
    return bend,start+direction*limit

def transform(head,angle,name,twist=0):
    a=(spec[name][1]-spec[name][0]).normalized()
    b=angle.normalized()
    q=a.rotation_difference(b)@rest[name].to_quaternion()
    if twist: q=Quaternion(b,twist)@q
    return Matrix.Translation(head)@q.to_matrix().to_4x4()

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


def pose(mode,q):
    t=q*tau
    walking=mode in ('Walk','Run','CarryWalk')
    run=mode=='Run'
    carry=mode.startswith('Carry')
    hip=Vector((0,0,.635))
    lean,gaze,front_drop,back_drop=.011*sin(t),.011*sin(t),0,0
    if mode=='Idle':
        # The right leg bears most of the weight. Shoulders counter-rotate
        # above the hips, while both sandals stay planted in world space.
        hip+=Vector((-.027+.004*sin(t),-.003,-.008+.0015*cos(t)))
        lean=.026+.011*sin(t-.22)
        gaze=.018+.013*sin(t-.38)
        front_drop=.103+.005*sin(t-.3)
    if walking:
        hip+=Vector((.016*sin(t-.18),.005,.010*cos(2*t)-(.060 if run else .026)))
        lean=(.112 if run else .043)+.017*cos(t*2)
        gaze=-.011-.013*cos(t*2)
        swing=.5+.5*cos(2*t-.16)
        front_drop=(.355 if run else .206)+.075*swing
        back_drop=(.15 if run else .08)+.12*swing
    if mode=='Sit':
        hip=Vector((0,.010,.516+.002*sin(t)))
        lean,gaze,front_drop,back_drop=.041+.018*sin(t),.042,1.076,1.18
    elif mode=='Pray':
        hip=Vector((0,.105,.291+.003*sin(t)))
        lean,gaze,front_drop,back_drop=.16+.016*sin(t),.252+.022*sin(t),.726,.609
    elif carry:
        lean=.198+(.029 if walking else .011)*cos(2*t)
        gaze=.059+.020*sin(t)
        hip.z-=.035

    hip=stature(hip)
    if mode=='Sit': hip.z-=.018
    if mode=='Pray': hip.z-=.006
    sway=(.080 if run else .055 if walking else .010)*cos(t-.25) if not carry else 0
    if mode=='Idle': sway=-.12+.019*cos(t-.25)
    basis=Matrix.Rotation(sway,3,'Z')@rx(lean)
    pelvis=rx(lean*.31)
    if mode=='Idle':
        basis=Matrix.Rotation(.056+.010*sin(t-.48),3,'Y')@basis
        pelvis=Matrix.Rotation(-.045,3,'Y')@pelvis
    matrix={key:value.copy() for key,value in rest.items()}
    matrix['Pelvis']=transform(hip,pelvis@Vector((0,0,1)),'Pelvis')
    spine=hip+stature((0,0,.082))
    matrix['Spine']=transform(spine,basis@stature((0,-.012,.23)),'Spine',sway)
    head=spine+basis@(spec['Head'][0]-spec['Spine'][0])
    roll=-.012+.006*sin(t-.55) if mode=='Idle' else .18*sway
    matrix['Head']=transform(head,rx(lean*.34+gaze)@Vector((roll,-.003,.364)),'Head',
                             .117+.059*sin(t-.48) if mode=='Idle' else .16*sway)
    # Two micro-layers slide into the socket at opposite phases. All are bone
    # tracks on the same mesh; no per-frame material swaps or extra draw calls.
    blink=1 if mode=='Pray' else (max(0,1-abs(q-.625)*24) if mode in ('Idle','Sit') else 0)
    head_delta=matrix['Head']@rest['Head'].inverted_safe()
    for part,y,dz in [('Eyes',.070*blink,0),('ClosedLid',.040*(1-blink),0),
                      ('Brows',0,-.009*blink+.0018*sin(t-.4)),
                      ('Gaze',.070*blink,.00046*sin(t+.48))]:
        dx=.0013*sin(t+.42) if part=='Gaze' else 0
        matrix[part]=head_delta@Matrix.Translation((dx,y,dz))@rest[part]
    matrix['Drape']=transform(hip,Vector((0,-sin(front_drop),-cos(front_drop))),'Drape')
    matrix['DrapeBack']=transform(hip,Vector((0,sin(back_drop),-cos(back_drop))),'DrapeBack')
    if mode=='Sit':
        matrix['Drape']=matrix['Drape']@Matrix.Diagonal((.96,.96,.88,1))
        matrix['DrapeBack']=matrix['DrapeBack']@Matrix.Diagonal((.90,.35,.82,1))
        matrix['DrapeBack'].translation.z+=.024
    if mode=='Pray':
        for key in ('Drape','DrapeBack'):
            hem_length=.768 if key=='Drape' else .626
            matrix[key]=matrix[key]@Matrix.Diagonal((.94,hem_length,.85,1))
            matrix[key].translation.z-=.009
        matrix['DrapeBack'].translation.y-=.057
    matrix['KneeFold']=matrix['Drape']@rest['Drape'].inverted_safe()@rest['KneeFold']
    if mode=='Sit':
        pivot=matrix['KneeFold'].translation
        matrix['KneeFold']=(Matrix.Translation(pivot)@rx(.75).to_4x4()
                            @Matrix.Translation(-pivot)@matrix['KneeFold'])
    parent_inverse=rest['Spine'].inverted_safe()@rest['MantleTail']
    sweep=(.023 if walking else .010)*sin(t-.36)
    cape_angle=(.073 if mode=='Sit' else .35*front_drop)+sweep
    matrix['MantleTail']=matrix['Spine']@parent_inverse@Euler((cape_angle,.045*sin(t),0),'XYZ').to_matrix().to_4x4()
    if mode in ('Sit','Pray'):
        # Raise the hem clear of the seat and the upturned sandal soles.
        fall=.495 if mode=='Pray' else .633
        matrix['MantleTail']=matrix['MantleTail']@Matrix.Diagonal((1,fall,1,1))
    matrix['Letter']=Matrix.Translation(hip)@Matrix.Diagonal((.0001,.0001,.0001,1))@rest['Letter']
    for side,s in (('L',1),('R',-1)):
        step=t+(pi if s<0 else 0)
        shoulder=spine+basis@stature((s*.147,-.003,.214))
        femur=hip+stature((s*.085,0,0))
        wrist=Vector((s*(.211+.003*sin(t)),-.078+.004*cos(t),.603+hip.z/STATURE-.635))
        aim=Vector((-s*.016,-.005,-.110))
        arm_pole=Vector((s*.207,.050,.756))
        twist=-s*1.2
        ankle=Vector((s*.105,.011,.088))
        foot_dir=stature((0,-.153,-.044))
        leg_pole=Vector((s*.099,-.665,.302))
        if mode=='Idle':
            # One wrist hangs lightly beside the thigh; the other comes
            # forward, along the hip, with the thumb turned toward the sash.
            if s>0:
                wrist=Vector((.216+.004*sin(t),-.194+.004*cos(t),.736+.005*sin(t-.4)))
                aim=Vector((-.038,-.076,.059))
                arm_pole=Vector((.326,.052,.650))
                twist=1.32+.024*cos(t)
            else:
                wrist=Vector((-.268+.004*sin(t),-.103-.004*cos(t),.619+.003*cos(t)))
                aim=Vector((.008,-.021,-.110))
                arm_pole=Vector((-.286,.068,.733))
                twist=-.89+.042*sin(t)
            ankle.x+=.003*s
            ankle.y-=.019*s
        if walking:
            stride=(.21 if run else .128 if carry else .155)
            lift=max(0,sin(step))*(.12 if run else .053 if carry else .074)
            ankle+=Vector((0,stride*cos(step),lift))
            foot_dir=rx(-max(0,sin(step+.20))*(.51 if run else .32))@foot_dir
            wrist+=Vector((s*.007,-(.170 if run else .105)*cos(step-.13),.033*abs(cos(step))))
            aim=Vector((s*.002,-.015-.026*cos(step-.20),-.102))
            if run:
                wrist.z+=.126
                aim=Vector((s*.015,-.073,-.057))
        if mode=='Sit':
            ankle=Vector((s*.109,-.261,.088))
            leg_pole=Vector((s*.104,-.663,.422))
            wrist=Vector((s*.106,-.201,.607+.0016*sin(t)))
            aim=Vector((.012*s,-.112,-.027))
            arm_pole=Vector((s*.235,.042,.656))
            twist=s*1.58
        elif mode=='Pray':
            ankle=Vector((s*.082,.308,.173))
            foot_dir=Vector((0,.086,-.125))
            leg_pole=Vector((s*.103,-.156,.047))
            wrist=Vector((s*.022,-.220,.549+.003*sin(t)))
            aim=Vector((-s*.008,-.020,.110))
            arm_pole=Vector((s*.233,.014,.435))
            twist=-s*.66
        elif carry:
            if side=='L':
                wrist=shoulder+Vector((.089,-.206,.107+.008*sin(t)))
                aim=Vector((-.025,-.026,.104))
                arm_pole=shoulder+Vector((.251,-.096,-.133))
                twist=-.42
            else:
                wrist=shoulder+Vector((-.074,-.150-.035*cos(t),-.244))
                aim=Vector((-.009,-.061,-.089))
                arm_pole=shoulder+Vector((-.193,.042,-.098))
                twist=.21
        ankle,leg_pole=map(stature,(ankle,leg_pole))
        if not carry:
            wrist,arm_pole=map(stature,(wrist,arm_pole))
        if mode=='Sit':
            wrist.z-=.018
            arm_pole.z-=.018
            ankle.y-=.044
            wrist.z-=.088
            aim=Vector((.005*s,-.097,-.034))
        if mode=='Pray':
            wrist.z-=.006
            arm_pole.z-=.006
        elbow,wrist=solve(shoulder,wrist,arm_pole,length('UpperArm.'+side),length('Forearm.'+side))
        knee,ankle=solve(femur,ankle,leg_pole,length('Thigh.'+side),length('Shin.'+side))
        if mode=='Pray':
            knee_hint=Vector((s*.099,-.015,.079))
            knee=ankle-(ankle-knee_hint).normalized()*length('Shin.'+side)
        elif run:
            aim=(wrist-elbow).normalized()*.72+Vector((0,-.09,-.30))
        for key,start,direction,roll in (
            ('UpperArm.',shoulder,elbow-shoulder,0),('Forearm.',elbow,wrist-elbow,0),('Hand.',wrist,aim,twist),
            ('Thigh.',femur,knee-femur,0),('Shin.',knee,ankle-knee,0),('Foot.',ankle,foot_dir,0)):
            label=key+side
            matrix[label]=(praying_hand(label,start,direction,s) if mode=='Pray' and key=='Hand.'
                           else transform(start,direction,label,roll))
        if mode=='Idle':
            if s>0:
                scroll=wrist+Vector((-.047,-.045,.044))
                matrix['Letter']=Matrix.Translation(scroll)@Euler((.57,.241+.024*sin(t),.11),'XYZ').to_matrix().to_4x4()@rest['Letter']
            # Yaw around a vertical axis without tipping the sole onto its edge.
            foot_key='Foot.'+side
            matrix[foot_key]=(Matrix.Translation(ankle)@Matrix.Rotation(.21 if s>0 else -.094,4,'Z')
                              @Matrix.Translation(-spec[foot_key][0])@rest[foot_key])
        delta=matrix['Hand.'+side]@rest['Hand.'+side].inverted_safe()
        for part,angle in [('Knuckle.',.265),('Fingertip.',.16)]:
            key=part+side
            if mode=='Idle':
                pivot=spec[key][0]
                flex=angle*((2.9 if s>0 else 2.2)+.05*sin(t-.32))
                curl=rx(-flex).to_4x4()
                if part=='Knuckle.':
                    tuck=.54 if s>0 else .62
                    curl=curl@Matrix.Diagonal((tuck,tuck,tuck,1))
                delta=delta@Matrix.Translation(pivot)@curl@Matrix.Translation(-pivot)
            matrix[key]=delta@rest[key]
    if mode=='Pray':
        for name,m in matrix.items():
            if name!='Root': m.translation.z-=.016
    return matrix

def apply_pose(matrix):
    for key in spec:
        parent=spec[key][2]
        if parent:
            delta=(rest[parent].inverted_safe()@rest[key]).inverted_safe()@matrix[parent].inverted_safe()@matrix[key]
        else:
            delta=rest[key].inverted_safe()@matrix[key]
        target=rig.pose.bones[key]
        target.rotation_mode='QUATERNION'
        target.matrix_basis=delta

actions={}
rig.animation_data_create()
for key,frames in [('Idle',73),('Walk',31),('Run',25),('Sit',73),('Pray',73),('CarryIdle',61),('CarryWalk',37)]:
    action=bpy.data.actions.new(key)
    actions[key]=action
    action.use_fake_user=True
    rig.animation_data.action=action
    for frame in [*range(1,frames,3),frames]:
        apply_pose(pose(key,(frame-1)/(frames-1)))
        for b in rig.pose.bones:
            if b.name=='Root': continue
            for channel in ('location','rotation_quaternion'):
                b.keyframe_insert(data_path=channel,frame=frame,group=b.name)
            if b.name in ('Drape','DrapeBack','KneeFold','MantleTail','Knuckle.L','Knuckle.R','Letter'):
                b.keyframe_insert(data_path='scale',frame=frame,group=b.name)
    rig.animation_data.action=None

def validate(path):
    data=path.read_bytes()
    magic,version,size,jlen,jtype=struct.unpack_from('<4sIIII',data)
    assert magic==b'glTF' and version==2 and size==len(data) and jtype==0x4e4f534a
    g=json.loads(data[20:20+jlen])
    assert len(g['skins'])==1 and {a['name'] for a in g['animations']}==set(actions)
    assert all(len(a['channels'])>11 for a in g['animations'])
    assert all('uri' not in a for a in g['buffers']+g.get('images',[]))
    assert any('normalTexture' in mat for mat in g['materials'])
    assert any('COLOR_0' in p['attributes'] for m in g['meshes'] for p in m['primitives'])
    faces=sum(g['accessors'][p['indices']]['count']//3 for mesh in g['meshes'] for p in mesh['primitives'])
    print('Paul asset',len(data),'bytes;',faces,'triangles;',len(g['materials']),'materials;',sorted(actions),flush=True)

def export():
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active=rig
    for pb in rig.pose.bones: pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    path=ART/'paul-v1.glb'
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
        export_yup=True,export_skins=True,export_animations=True,export_animation_mode='ACTIONS',
        export_optimize_animation_size=True,export_anim_slide_to_zero=True,export_force_sampling=True,
        export_extras=True)
    validate(path)

def look_at(camera,xyz):
    camera.rotation_euler=(Vector(xyz)-camera.location).to_track_quat('-Z','Y').to_euler()

def studio():
    world=bpy.data.worlds.new('Studio warm neutral fill')
    world.use_nodes=True
    node=world.node_tree.nodes.get('Background')
    node.inputs['Strength'].default_value=.35
    node.inputs['Color'].default_value=(.49,.392,.31,1)
    scene.world=world
    def add(name,at,power,size,color):
        light=bpy.data.lights.new(name,'AREA')
        light.energy=power;light.shape='DISK';light.size=size;light.color=color
        o=bpy.data.objects.new(name,light)
        bpy.context.collection.objects.link(o); o.location=at; look_at(o,(0,0,.94))
    add('Softbox at left',(-2.9,-4,4.1),410,3.5,(1,.85,.73))
    add('Cool front bounce',(2.7,-2.2,2.4),160,3.0,(.82,.90,1))
    add('Separation rim',(-1.4,2.1,2.9),250,2.6,(1,.83,.66))
    data=bpy.data.cameras.new('Paul portrait lens')
    data.type='ORTHO'; data.ortho_scale=1.98
    cam=bpy.data.objects.new('Paul portrait lens',data)
    bpy.context.collection.objects.link(cam)
    scene.camera=cam
    scene.render.engine='CYCLES'
    scene.cycles.samples=18
    scene.cycles.use_denoising=True
    scene.render.resolution_x=384
    scene.render.resolution_y=480
    scene.render.resolution_percentage=100
    scene.render.film_transparent=True
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    return cam

def set_view(camera,view='picker'):
    pos,target,scale,state,frame={
        'picker':((-2.30,-5.25,1.30),(0,0,.796),1.88,'Idle',1),
        'front':((0,-5.7,.84),(0,0,.84),1.95,'Idle',1),
        'profile':((5.7,0,.84),(0,0,.84),1.95,'Idle',1),
        'back':((0,5.7,.84),(0,0,.84),1.95,'Idle',1),
        'sit':((1.8,-4.5,1.6),(0,-.1,.72),1.84,'Sit',17),
        'sit-side':((-4.5,-1.5,2.6),(0,-.1,.72),1.84,'Sit',17),
        'quarter':((-3.5,-4.3,2.05),(0,0,.82),1.92,'Idle',1),
        'pray-back':((-2.4,4.6,1.83),(0,-.03,.60),1.64,'Pray',16),
        'pray':((2.2,-4.5,1.65),(0,-.03,.60),1.64,'Pray',16),
        'carry':((2.8,4.4,1.83),(0,0,.82),1.96,'CarryWalk',14),
        'walk':((2.9,-4.7,1.08),(0,0,.82),1.98,'Walk',17),
        'portrait':((-2.30,-5.25,1.48),(0,-.06,1.31),.861,'Idle',1)
    }[view]
    camera.location=pos
    camera.data.ortho_scale=scale
    look_at(camera,target)
    rig.animation_data.action=actions[state]
    scene.frame_set(frame)

if not options.preview_only:
    export()
camera=studio()
set_view(camera)
if not options.preview_only:
    for path,label in ((SPRITE,'01 | Paul app pixel sprite'),(TURNAROUND,'02 | Paul concept turnaround')):
        if path.is_file():
            img=bpy.data.images.load(str(path),check_existing=True)
            img.name=label; img.use_fake_user=True; img.pack()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(PROOF/'paul-v1.blend'),compress=True)
scene.render.filepath=str(PROOF/'paul-v1-picker.png')
bpy.ops.render.render(write_still=True)

if options.render:
    scene.render.resolution_x=448; scene.render.resolution_y=560
    scene.cycles.samples=18
    for view in ('quarter','pray-back','sit-side','sit','front','profile','back','pray','carry','walk','portrait'):
        set_view(camera,view)
        scene.render.filepath=str(PROOF/('paul-v1-'+view+'.png'))
        bpy.ops.render.render(write_still=True)
