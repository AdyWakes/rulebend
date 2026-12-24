import bpy,math,sys,random
from mathutils import Vector
random.seed(4)
# Rulebend lab blockout. REFERENCE ONLY: run it headless, never in an open Blender
# window, because it starts by clearing the scene.
#   blender -b --python lab_blockout.py -- 1440 810 64 out.png wide
#   last value: wide or car. Also saves out.blend next to the picture.
A_=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
W,H,S,OUT,CAM=int(A_[0]),int(A_[1]),int(A_[2]),A_[3],A_[4]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; D=bpy.data
def link(o): sc.collection.objects.link(o); return o
def mat(n,c,r=.5,m=0,em=0,coat=0,noise=None,bump=0,scale=3):
    M=D.materials.new(n);M.use_nodes=True;t=M.node_tree;b=t.nodes['Principled BSDF'];I=b.inputs
    I['Base Color'].default_value=(*c,1);I['Roughness'].default_value=r;I['Metallic'].default_value=m
    I['Coat Weight'].default_value=coat;I['Coat Roughness'].default_value=.06
    if em: I['Emission Color'].default_value=(*c,1);I['Emission Strength'].default_value=em
    if noise or bump:
        tc=t.nodes.new('ShaderNodeTexCoord');nz=t.nodes.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=scale;nz.inputs['Detail'].default_value=9;nz.inputs['Roughness'].default_value=.62
        t.links.new(tc.outputs['Object'],nz.inputs['Vector'])
        f=nz.outputs[0]
        if noise:
            mr=t.nodes.new('ShaderNodeMapRange');mr.inputs[1].default_value=.32;mr.inputs[2].default_value=.7;mr.inputs[3].default_value=noise[0];mr.inputs[4].default_value=noise[1]
            t.links.new(f,mr.inputs[0]);t.links.new(mr.outputs[0],I['Roughness'])
            cr=t.nodes.new('ShaderNodeMapRange');cr.inputs[1].default_value=.3;cr.inputs[2].default_value=.72;cr.inputs[3].default_value=.78;cr.inputs[4].default_value=1.12
            vm=t.nodes.new('ShaderNodeVectorMath');vm.operation='SCALE';vm.inputs[0].default_value=c
            t.links.new(f,cr.inputs[0]);t.links.new(cr.outputs[0],vm.inputs['Scale']);t.links.new(vm.outputs[0],I['Base Color'])
        if bump:
            bp=t.nodes.new('ShaderNodeBump');bp.inputs['Strength'].default_value=bump;bp.inputs['Distance'].default_value=.01
            t.links.new(f,bp.inputs['Height']);t.links.new(bp.outputs[0],I['Normal'])
    return M
floor=mat('floor',(.30,.31,.32),.3,noise=(.16,.42),scale=.55)
wall=mat('wall',(.62,.64,.65),.55); band=mat('band',(.035,.10,.13),.45)
steel=mat('steel',(.33,.35,.37),.4,1); dark=mat('dark',(.025,.027,.03),.45); conc=mat('conc',(.45,.44,.42),.8,noise=(.7,.95),bump=.35,scale=5)
paintW=mat('pw',(.80,.80,.78),.42,noise=(.3,.6),scale=7); paintY=mat('py',(.86,.50,.03),.4,noise=(.28,.6),scale=6)
led=mat('led',(1,.97,.92),em=16); body=mat('body',(.62,.085,.018),.32,coat=1); trim=mat('trim',(.018,.018,.02),.55)
rubber=mat('rub',(.014,.014,.015),.75); alloy=mat('alloy',(.62,.63,.65),.25,1); glass=mat('gl',(.010,.014,.017),.04,coat=1)
lampM=mat('lamp',(.85,.9,.95),.05,coat=1,em=.08); tailM=mat('tail',(.5,.008,.008),.12,coat=1); hang=mat('hang',(.10,.105,.11),.6)
warm=mat('warm',(1,.72,.42),em=.75); red=mat('red',(.6,.03,.02),.4)
def box(c,s,m,bev=0,rot=None,seg=3):
    x,y,z=[v/2 for v in s];me=D.meshes.new('b')
    me.from_pydata([(a*x,b*y,d*z) for a in(-1,1) for b in(-1,1) for d in(-1,1)],[],[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
    o=link(D.objects.new('b',me));o.location=c;me.materials.append(m)
    if rot:o.rotation_euler=rot
    if bev:
        q=o.modifiers.new('v','BEVEL');q.width=bev;q.segments=seg
        for p in me.polygons:p.use_smooth=True
        o.modifiers.new('w','WEIGHTED_NORMAL')
    return o
def cyl(c,r,d,m,rot=(0,0,0),n=48,bev=0,r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=n,radius1=r,radius2=r if r2 is None else r2,depth=d,location=c,rotation=rot)
    o=bpy.context.object;o.data.materials.append(m)
    for p in o.data.polygons:p.use_smooth=len(p.vertices)==4
    if bev:q=o.modifiers.new('v','BEVEL');q.width=bev;q.segments=3
    return o
def tube(a,b,r,m):
    a,b=Vector(a),Vector(b);d=b-a;o=cyl((a+b)/2,r,d.length,m,n=10);o.rotation_euler=d.to_track_quat('Z','Y').to_euler();return o
fnt=None
for f in('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
    try:fnt=D.fonts.load(f);break
    except Exception:pass
def text(s,loc,size,m,rot=(0,0,0),al='CENTER'):
    c=D.curves.new('t','FONT');c.body=s;c.size=size;c.align_x=al;c.align_y='CENTER';c.extrude=.001
    if fnt:c.font=fnt
    c.materials.append(m);o=link(D.objects.new('t',c));o.location=loc;o.rotation_euler=rot;return o
# hall
box((8,0,-.05),(64,24,.1),floor)
for x in range(-20,41,6):box((x,0,.0006),(.012,24,.001),dark)
for y in(-6,6):box((8,y,.0006),(64,.012,.001),dark)
box((8,10.1,4.5),(64,.2,9),wall);box((8,9.98,.6),(64,.06,1.2),band)
box((40,0,4.5),(.2,24,9),wall);box((-24,0,4.5),(.2,24,9),wall);box((8,-14,4.5),(64,.2,9),wall)
for i in range(107):box((-24+i*.6,9.97,5.2),(.05,.05,7.7),wall,.012)
box((8,0,9.1),(64,28,.1),hang)
for x in range(-22,40,6):
    box((x,9.8,4.5),(.28,.42,9),steel,.01)
    for z in(7.7,8.6):box((x,-2,z),(.12,24,.12),steel)
    for k in range(-13,10,2):tube((x,k,7.7),(x,k+1,8.6),.03,steel);tube((x,k+1,8.6),(x,k+2,7.7),.03,steel)
for y in(-7,-2.2,2.6,7.2):
    for x in range(-19,38,6):box((x,y,7.55),(3.6,.22,.05),led);box((x,y,7.62),(3.8,.34,.09),dark,.01)
# markings
Y0=-1.7
for i in range(0,25):
    big=i%5==0
    box((i,Y0-(.35 if big else .18),.002),(.05,.7 if big else .36,.002),paintW)
    if i%2==0:text(str(i),(i,Y0-1.02,.003),.42,paintW)
box((12,Y0,.002),(24.1,.05,.002),paintW); box((12,1.7,.002),(24.1,.05,.002),paintW)
text('m',(24.8,Y0-1.02,.003),.42,paintW)
box((11,0,.003),(2,3.4,.002),paintY);box((10,0,.005),(.09,3.4,.003),paintW);box((12,0,.005),(.09,3.4,.003),paintW);box((11,0,.005),(.03,3.4,.003),dark)
# screen
sx,sz=9.0,4.35
box((sx,9.62,sz),(8.6,.22,3.5),dark,.04);scr=mat('scr',(.004,.012,.017),.15,coat=.6);box((sx,9.5,sz),(8.3,.03,3.2),scr)
ey=mat('ey',(1,.55,.06),em=3.2);ew=mat('ew',(.85,.95,1),em=2.3);eg=mat('eg',(.35,.55,.62),em=1.1);R=(math.pi/2,0,0)
text('ON THE LINE',(sx-3.85,9.47,sz+1.2),.36,eg,R,'LEFT')
for j,(a,b,m) in enumerate((('Speed','12 m/s',ew),('Gravity','9.8 m/s²',ew),('Target','10 to 12 m',ey))):
    z=sz+.45-j*.78;text(a,(sx-3.85,9.47,z),.46,eg,R,'LEFT');text(b,(sx+3.85,9.47,z),.58,m,R,'RIGHT')
    box((sx,9.48,z-.39),(7.7,.01,.012),eg)
# observation window
box((-6.5,9.85,3.5),(6.4,.3,2.1),dark,.03);box((-6.5,9.72,3.5),(6.0,.05,1.7),warm)
for x in(-8.5,-6.5,-4.5):box((x,9.67,3.5),(.08,.08,1.8),dark)
for x in(-8.0,-5.4):
    box((x,9.68,3.28),(.62,.02,.36),dark,.02);box((x,9.68,3.02),(.05,.02,.2),dark)
box((-6.5,9.68,2.86),(6,.03,.1),dark)
box((-6.5,9.2,2.3),(7,1.0,.08),steel)
for x in(-9.8,-3.2):box((x,8.8,1.15),(.1,.1,2.3),steel)
# fan at far end
fx=33;box((fx,3.5,3),(1.4,6,6),steel,.08);
o=cyl((fx-.72,3.5,3),2.6,.12,dark,(0,math.pi/2,0),96)
for r in(2.62,1.75,.9):
    bpy.ops.mesh.primitive_torus_add(location=(fx-.85,3.5,3),rotation=(0,math.pi/2,0),major_radius=r,minor_radius=.05,major_segments=96);bpy.context.object.data.materials.append(steel)
for k in range(12):
    a=k*math.pi/6;tube((fx-.86,3.5,3),(fx-.86,3.5+2.6*math.cos(a),3+2.6*math.sin(a)),.018,steel)
# barriers, cabinets, camera rigs
for i in range(6):
    x=15.5+i*2.1;box((x,6.6,.42),(2.0,.42,.84),conc,.06);box((x,6.6,.80),(2.0,.24,.3),conc,.05)
    box((x,6.37,.42),(1.2,.012,.16),paintY)
for x in(-3.2,-2.35,-1.5):
    box((x,8.6,.95),(.78,.6,1.9),band,.02);box((x,8.29,1.35),(.6,.02,.5),dark,.01);box((x-.2,8.27,1.0),(.05,.02,.05),ey);box((x,8.27,1.0),(.05,.02,.05),lampM)
def rig(x,y,yaw):
    for k in range(3):
        a=k*2.094+yaw;tube((x+.5*math.cos(a),y+.5*math.sin(a),0),(x,y,1.05),.02,dark)
    tube((x,y,1),(x,y,1.35),.025,steel);b=box((x,y,1.45),(.34,.2,.2),dark,.02,(0,0,yaw))
    cyl((x+.24*math.cos(yaw),y+.24*math.sin(yaw),1.45),.07,.16,trim,(0,math.pi/2,yaw),32);cyl((x+.325*math.cos(yaw),y+.325*math.sin(yaw),1.45),.055,.01,glass,(0,math.pi/2,yaw),32)
rig(8.3,3.6,-.9);rig(13.6,3.5,-2.3);rig(4.2,3.7,-1.9)
# launcher rail
for y in(-.45,.45):box((-9.2,y,.07),(9.5,.12,.14),steel,.01)
for i in range(10):box((-13.6+i,0,.03),(.14,1.2,.06),dark)
box((-4.55,0,.36),(.35,1.3,.42),paintY,.04);box((-4.3,0,.4),(.12,1.2,.22),rubber,.03);box((-13.2,0,.6),(1.6,1.8,1.2),band,.05)
for y in(-.3,.3):tube((-12.4,y,.4),(-4.7,y,.4),.05,alloy)
# car, nose at x=0
cx=-2.0
st=[(-1.99,.70,.40,.74),(-1.95,.76,.30,.86),(-1.75,.825,.24,.93),(-1.2,.85,.22,.955),(-.3,.855,.22,.95),(.6,.85,.22,.935),(1.0,.845,.22,.90),(1.55,.82,.23,.83),(1.88,.77,.27,.76),(1.98,.70,.34,.68)]
V=[];n=0
for x,w,zb,zt in st:
    half=[(0,zb),(w*.72,zb),(w*.95,zb+.05),(w,zb+(zt-zb)*.42),(w*.985,zb+(zt-zb)*.72),(w*.955,zt-.05),(w*.86,zt),(w*.45,zt+.022),(0,zt+.03)]
    ring=[(x,y,z) for y,z in half]+[(x,-y,z) for y,z in half[-2:0:-1]];n=len(ring);V+=ring
F=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(st)-1) for j in range(n)]
F+=[tuple(range(n))[::-1],tuple((len(st)-1)*n+j for j in range(n))]
me=D.meshes.new('car');me.from_pydata(V,[],F);me.materials.append(body);me.materials.append(trim)
car=link(D.objects.new('car',me));car.location=(cx,0,0)
import bmesh
b=bmesh.new();b.from_mesh(me);bmesh.ops.recalc_face_normals(b,faces=b.faces);b.to_mesh(me)
for p in me.polygons:p.use_smooth=True
q=car.modifiers.new('s','SUBSURF');q.levels=q.render_levels=3
cut=[]
def cutter(o):
    o.hide_render=True;o.display_type='WIRE';z=car.modifiers.new('c','BOOLEAN');z.object=o;z.solver='EXACT';z.operation='DIFFERENCE'
    o.data.materials.clear();o.data.materials.append(trim)
WX=(-1.22,1.28);R0=.32
for wx in WX:
    for s in(-1,1):cutter(cyl((cx+wx,s*.80,.34),.385,.56,trim,(math.pi/2,0,0),64))
for s in(-1,1):
    for x in(.72,-.32,-.98):cutter(box((cx+x,s*.86,.62),(.009,.07,.56),trim))
    cutter(box((cx-.13,s*.87,.335),(1.7,.06,.009),trim))
cutter(box((cx+1.30,0,.90),(1.12,1.30,.009),trim)) if False else None
# greenhouse
def gh(z0,z1,scale,m,name):
    b0=[(.86,.735),(-1.70,.735)];t0=[(.10,.585),(-1.28,.57)]
    v=[(b0[0][0],-b0[0][1],z0),(b0[0][0],b0[0][1],z0),(b0[1][0],b0[1][1],z0),(b0[1][0],-b0[1][1],z0),(t0[0][0],-t0[0][1],z1-.015),(t0[0][0],t0[0][1],z1-.015),(t0[1][0],t0[1][1],z1-.03),(t0[1][0],-t0[1][1],z1-.03)]
    return v
v=gh(.90,1.40,1,body,'g')
me=D.meshes.new('g');me.from_pydata(v,[],[(4,5,6,7),(0,1,5,4),(2,3,7,6),(1,2,6,5),(3,0,4,7),(3,2,1,0)]);
for m in(body,glass,trim):me.materials.append(m)
b=bmesh.new();b.from_mesh(me);b.faces.ensure_lookup_table()
f=b.faces
top=f[0]
r=bmesh.ops.poke(b,faces=[top]);r['verts'][0].co.z+=.028
b.normal_update()
b.to_mesh(me);
g=link(D.objects.new('g',me));g.location=(cx,0,0)
q=g.modifiers.new('v','BEVEL');q.width=.055;q.segments=6;q.limit_method='ANGLE';q.angle_limit=math.radians(25)
for p in me.polygons:p.use_smooth=True
g.modifiers.new('w','WEIGHTED_NORMAL')
vv=[Vector(p) for p in v]
def pane(q4,u0,u1,w0,w1,off=.006,m=glass,cut=0):
    a,b_,c,d=q4 # bottom a->b_, top d->c
    def P(u,w):return (a.lerp(b_,u)).lerp(d.lerp(c,u),w)
    N=(b_-a).cross(d-a).normalized();pts=[];
    corners=[(u0,w0),(u1,w0),(u1-cut,w1),(u0+0,w1)]
    pts=[P(*k)+N*off for k in corners]
    pts=[p for p in pts]
    me=D.meshes.new('p');me.from_pydata([*pts,*[p-N*.03 for p in pts]],[],[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]);me.materials.append(m)
    o=link(D.objects.new('p',me));o.location=(cx,0,0)
    q=o.modifiers.new('v','BEVEL');q.width=.022;q.segments=4;q.affect='EDGES';return o
A=vv
sides=([A[3],A[0],A[4],A[7]],[A[1],A[2],A[6],A[5]])
for k,sd in enumerate(sides):
    L=[(.075,.475),(.515,.90)] if k==0 else [(.10,.485),(.525,.925)]
    for u0,u1 in L:pane(sd,u0-.012,u1+.012,.12,.90,.004,trim);pane(sd,u0,u1,.145,.875,.008)
pane([A[0],A[1],A[5],A[4]],.05,.95,.10,.92,.004,trim);pane([A[0],A[1],A[5],A[4]],.065,.935,.125,.9,.008)
pane([A[2],A[3],A[7],A[6]],.08,.92,.25,.9,.008)
# car details
box((cx+1.955,0,.42),(.12,1.50,.17),trim,.05);box((cx-1.97,0,.46),(.12,1.52,.18),trim,.05)
box((cx+1.95,0,.625),(.07,.78,.10),trim,.02)
for s in(-1,1):
    box((cx+1.915,s*.545,.635),(.13,.27,.13),lampM,.035);box((cx-1.955,s*.61,.70),(.08,.24,.17),tailM,.03)
    box((cx+.62,s*.855,1.0),(.13,.17,.11),body,.04);box((cx-.17,s*.86,.80),(.17,.03,.028),trim,.01)
    box((cx-.0,s*.835,.29),(1.9,.05,.10),trim,.02)
    # test target markers
    for x,z in((-.62,.60),(.45,.60)):
        y=s*.858
        cyl((cx+x,y,z),.115,.012,paintW,(math.pi/2,0,0),48)
        for a in(0,math.pi):
            pts=[(0,0,0)]+[(.112*math.cos(a+t*math.pi/16),0,.112*math.sin(a+t*math.pi/16)) for t in range(9)]
            m2=D.meshes.new('q');m2.from_pydata(pts,[],[tuple(range(10))]);m2.materials.append(dark);o=link(D.objects.new('q',m2));o.location=(cx+x,y+s*.0075,z)
    for wx in WX:
        c=(cx+wx,s*.765,R0)
        bpy.ops.mesh.primitive_torus_add(location=c,rotation=(math.pi/2,0,0),major_radius=.252,minor_radius=.068,major_segments=72,minor_segments=20);t=bpy.context.object;t.scale=(1,1,1.32);t.data.materials.append(rubber)
        for p in t.data.polygons:p.use_smooth=True
        cyl((c[0],c[1]-s*.02,c[2]),.215,.12,dark,(math.pi/2,0,0),64)
        bpy.ops.mesh.primitive_torus_add(location=(c[0],c[1]+s*.055,c[2]),rotation=(math.pi/2,0,0),major_radius=.200,minor_radius=.016,major_segments=64);bpy.context.object.data.materials.append(alloy)
        for k in range(5):
            a=k*2*math.pi/5+.3
            box((c[0]+.105*math.cos(a),c[1]+s*.05,c[2]+.105*math.sin(a)),(.20,.03,.05),alloy,.012,(0,-a,0))
        cyl((c[0],c[1]+s*.06,c[2]),.045,.04,alloy,(math.pi/2,0,0),32,.006)
text('07',(cx-1.37,-.838,.80),.16,paintW,(math.pi/2,0,0))
# light + camera
w=D.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.6,.7,1);w.node_tree.nodes['Background'].inputs[1].default_value=.05
def area(l,t,sx_,sy_,e,c):
    L=D.lights.new('a','AREA');L.shape='RECTANGLE';L.size=sx_;L.size_y=sy_;L.energy=e;L.color=c;o=link(D.objects.new('a',L));o.location=l;o.rotation_euler=(Vector(t)-Vector(l)).to_track_quat('-Z','Y').to_euler();o.visible_camera=False
area((2,-9,7),(-1,0,.5),6,1.2,420,(1,.95,.88));area((11,-1,7.2),(11,0,0),2.4,2.4,300,(1,.9,.75))
cams={'wide':((2.5,-9.6,1.95),(3.35,1.2,1.3),20),'car':((3.4,-4.6,1.25),(-1.5,.1,.72),35)}
l,t,f=cams[CAM];C=D.cameras.new('c');C.lens=f;co=link(D.objects.new('c',C));co.location=l;co.rotation_euler=(Vector(t)-Vector(l)).to_track_quat('-Z','Y').to_euler();sc.camera=co
sc.render.engine='CYCLES';cy=sc.cycles;cy.device='CPU';cy.samples=S;cy.use_denoising=True;cy.denoiser='OPENIMAGEDENOISE';cy.max_bounces=5;cy.sample_clamp_indirect=4;cy.use_adaptive_sampling=True;cy.adaptive_threshold=.03
sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.view_settings.exposure=0
r=sc.render;r.resolution_x=W;r.resolution_y=H;r.image_settings.file_format='PNG';r.filepath=OUT;r.use_persistent_data=False
import os
bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(os.path.abspath(OUT))[0]+'.blend')
bpy.ops.render.render(write_still=True)
