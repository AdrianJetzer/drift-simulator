import bpy, math, random, sys, os
from mathutils import Vector, Matrix, Euler, noise
A=sys.argv[sys.argv.index('--')+1:]; WAS=A[0]; W=int(A[1]); H=int(A[2]); SPP=int(A[3]); OUT=A[4]
V=Vector; R=random.Random(hash(WAS)%999 if False else ord(WAS)*7)
sc=bpy.context.scene; D=bpy.data
for n in list(D.objects):
    if n.name in('Karosserie','Rad','Nabe'): continue
    D.objects.remove(n,do_unlink=True)
col=sc.collection
def link(o): col.objects.link(o); return o
def empty(n): return link(D.objects.new(n,None))
def mat(n,c,rough=.6,metal=0,emit=None,es=0):
    m=D.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=es
    return m
def mesh(n,vs,fs,m,smooth=False):
    me=D.meshes.new(n); me.from_pydata([tuple(v) for v in vs],[],fs); me.update()
    if m: me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth=True
    return link(D.objects.new(n,me))
def lathe(n,prof,m,seg=24,smooth=True): # Profil (x,r), Achse x
    vs=[];fs=[]
    for x,r in prof:
        for k in range(seg): a=k/seg*math.tau; vs.append((x,r*math.cos(a),r*math.sin(a)))
    for i in range(len(prof)-1):
        for k in range(seg): j=(k+1)%seg; fs.append((i*seg+k,i*seg+j,(i+1)*seg+j,(i+1)*seg+k))
    return mesh(n,vs,fs,m,smooth)
# ---- Auto
car=empty('Auto'); body=D.objects['Karosserie']; rad=D.objects['Rad']; nabe=D.objects['Nabe']; body.parent=car
def wheels(steer=0,droop=.1):
    for x in(1.3,-1.3):
        for s in(-1,1):
            e=empty('w'); e.parent=car; e.location=(x,s*.86,.34-droop); e.rotation_euler=(0,0,(math.pi if s>0 else 0)+(steer if x>0 else 0))
            for src in(rad,nabe):
                o=link(D.objects.new('r',src.data)); o.parent=e
    rad.hide_render=nabe.hide_render=True
def lights(p,flare=1):   # Scheinwerfer
    for s in(-1,1):
        l=D.lights.new('sw','SPOT'); l.energy=p; l.spot_size=.7; l.spot_blend=.6; l.color=(1,.93,.8); l.shadow_soft_size=.05
        o=link(D.objects.new('sw',l)); o.parent=car; o.location=(2.35,s*.72,.78); o.rotation_euler=(0,math.radians(-86),0)
    for m in D.materials:
        if m.name in('Scheinwerfer','Ruecklicht'):
            for n in m.node_tree.nodes:
                if n.type=='BSDF_PRINCIPLED':
                    n.inputs['Emission Color'].default_value=(1,.92,.75,1) if m.name[0]=='S' else (1,.02,.01,1)
                    n.inputs['Emission Strength'].default_value=(30 if m.name[0]=='S' else 14)*flare
# ---- Volumen aus Punkten
def grp(material,voxel):
    g=D.node_groups.new('vol','GeometryNodeTree'); g.interface.new_socket('G',in_out='INPUT',socket_type='NodeSocketGeometry'); g.interface.new_socket('G',in_out='OUTPUT',socket_type='NodeSocketGeometry')
    N=g.nodes; i=N.new('NodeGroupInput'); o=N.new('NodeGroupOutput'); at=N.new('GeometryNodeInputNamedAttribute'); at.data_type='FLOAT'; at.inputs[0].default_value='rad'
    mp=N.new('GeometryNodeMeshToPoints'); pv=N.new('GeometryNodePointsToVolume'); sm=N.new('GeometryNodeSetMaterial'); sm.inputs['Material'].default_value=material
    fl=[s for s in at.outputs if s.enabled][0]
    try: pv.resolution_mode='VOXEL_SIZE'
    except Exception:
        for s in pv.inputs:
            if s.type=='MENU': s.default_value='Size'
    pv.inputs['Voxel Size'].default_value=voxel; pv.inputs['Density'].default_value=1
    L=g.links.new; L(i.outputs[0],mp.inputs['Mesh']); L(fl,mp.inputs['Radius']); L(mp.outputs[0],pv.inputs['Points']); L(fl,pv.inputs['Radius']); L(pv.outputs[0],sm.inputs[0]); L(sm.outputs[0],o.inputs[0]); return g
def volmat(n,colr,dens,scale,cut=.42,fire=0,firecol=((1,.05,.002),(1,.3,.02)),aniso=.3):
    m=D.materials.new(n); m.use_nodes=True; t=m.node_tree; N=t.nodes; L=t.links.new; N.clear()
    out=N.new('ShaderNodeOutputMaterial'); p=N.new('ShaderNodeVolumePrincipled'); L(p.outputs[0],out.inputs['Volume'])
    p.inputs['Color'].default_value=(*colr,1); p.inputs['Anisotropy'].default_value=aniso
    at=N.new('ShaderNodeAttribute'); at.attribute_name='density'
    g=N.new('ShaderNodeNewGeometry'); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=scale; no.inputs['Detail'].default_value=7; no.inputs['Roughness'].default_value=.62; no.inputs['Distortion'].default_value=.5
    L(g.outputs['Position'],no.inputs['Vector'])
    f=no.outputs[0]
    mr=N.new('ShaderNodeMapRange'); mr.inputs[1].default_value=cut; mr.inputs[2].default_value=cut+.16; L(f,mr.inputs[0])
    mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; L(at.outputs['Fac'],mu.inputs[0]); L(mr.outputs[0],mu.inputs[1])
    m2=N.new('ShaderNodeMath'); m2.operation='MULTIPLY'; m2.inputs[1].default_value=dens; L(mu.outputs[0],m2.inputs[0]); L(m2.outputs[0],p.inputs['Density'])
    if fire:
        n2=N.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=scale*.8; n2.inputs['Detail'].default_value=5; L(g.outputs['Position'],n2.inputs['Vector'])
        r=N.new('ShaderNodeMapRange'); r.inputs[1].default_value=.47; r.inputs[2].default_value=.72; L(n2.outputs[0],r.inputs[0])
        m3=N.new('ShaderNodeMath'); m3.operation='MULTIPLY'; L(r.outputs[0],m3.inputs[0]); L(mu.outputs[0],m3.inputs[1])
        m4=N.new('ShaderNodeMath'); m4.operation='MULTIPLY'; m4.inputs[1].default_value=fire; L(m3.outputs[0],m4.inputs[0]); L(m4.outputs[0],p.inputs['Emission Strength'])
        cr=N.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color=(*firecol[0],1); cr.color_ramp.elements[1].color=(*firecol[1],1); L(r.outputs[0],cr.inputs[0]); L(cr.outputs[0],p.inputs['Emission Color'])
    return m
def volume(n,pts,m,voxel):
    me=D.meshes.new(n); me.from_pydata([tuple(p[0]) for p in pts],[],[]); a=me.attributes.new('rad','FLOAT','POINT')
    for k,p in enumerate(pts): a.data[k].value=p[1]*(.8 if n=='Staub' else 1)
    o=link(D.objects.new(n,me)); mo=o.modifiers.new('v','NODES'); mo.node_group=grp(m,voxel); return o
def rv(s=1):
    while 1:
        v=V((R.uniform(-1,1),R.uniform(-1,1),R.uniform(-1,1)))
        if v.length<1: return v*s
# ---- Rakete
mw=mat('RaketeWeiss',(.82,.82,.8),.3,.2); mr_=mat('RaketeRot',(.75,.03,.02),.35); md=mat('RaketeDunkel',(.03,.03,.035),.4,.6)
flame=mat('Flamme',(1,.5,.1),1,0,(1,.42,.05),14); core=mat('Kern',(1,.9,.6),1,0,(1,.75,.3),40)
def path(p,d,c,t):      # rückwärts auf leichtem Bogen
    return p-d*t+c*(t*t)
GL=(2.2,5.2)
def missile(p,d,curve=V((0,0,0)),L=26,size=1,smoke=None,w=1.0,vox=.09,light=700):
    d=d.normalized(); e=empty('Rakete'); e.location=p; e.rotation_mode='QUATERNION'; e.rotation_quaternion=d.to_track_quat('X','Z'); e.scale=(size,)*3
    for prof,m in(([(-1,.13),(.55,.14),(.6,.14)],mw),([(.6,.141),(.8,.12),(1,.07),(1.1,0)],mr_),([(-1.12,.09),(-1,.131),(-.9,.134)],md),([(-.35,.137),(-.25,.139)],mr_)):
        o=lathe('r',prof,m); o.parent=e
    for k in range(4):
        a=k*math.pi/2+.78; c,s=math.cos(a),math.sin(a); f=lambda x,r,q:(x,r*c-q*s,r*s+q*c)
        o=mesh('f',[f(-1,.12,.012),f(-.55,.12,.012),f(-.85,.42,.012),f(-1.08,.42,.012),f(-1,.12,-.012),f(-.55,.12,-.012),f(-.85,.42,-.012),f(-1.08,.42,-.012)],[(0,1,2,3),(7,6,5,4),(1,5,6,2),(3,2,6,7),(0,3,7,4)],mr_); o.parent=e
    o=lathe('fl',[(-1.12,.08),(-1.5,.15),(-2.1,.1),(-3,0)],flame); o.parent=e
    o=lathe('ko',[(-1.12,.06),(-1.5,.09),(-2,0)],core); o.parent=e
    l=D.lights.new('fl','POINT'); l.energy=light*size; l.color=(1,.5,.18); l.shadow_soft_size=.3; q=link(D.objects.new('fl',l)); q.location=p-d*2.4*size
    pts=[];t=2.6*size
    while t<L:
        r=(.16+.034*t**1.12)*w*size; 
        for k in range(3): pts.append((path(p,d,curve,t)+rv(r*.75)+V((0,0,.004*t*t*.3)),r*R.uniform(.55,1)))
        t+=r*.42
    volume('Spur',pts,smoke,vox)
    fp=[]
    for k in range(26): t=R.uniform(*GL)*size; fp.append((p-d*t+rv(.16*size),.17*size*(1.3-t/7/size)))
    volume('Glut',fp,FIRE,.04)
    return e
def blast(p,r,n=70,vox=.12,m=None,light=9000,up=.5):
    pts=[]
    for k in range(n):
        v=rv(1); v.z=v.z*.8+up*.4; q=v.length; pts.append((p+v*r,r*R.uniform(.2,.42)*(1.15-.4*q)))
    volume('Explosion',pts,m,vox)
    if light:
        l=D.lights.new('ex','POINT'); l.energy=light; l.color=(1,.45,.14); l.shadow_soft_size=r*.6; o=link(D.objects.new('ex',l)); o.location=p+V((0,0,r*.2))
def shards(p,r,n,m,s=(.03,.16),d=None,stretch=1):
    vs=[];fs=[]
    for k in range(n):
        q=rv(1); c=p+q*r; a=R.uniform(*s)*R.random()**1.3+s[0]*.3; rot=Euler((R.random()*6,R.random()*6,R.random()*6)).to_matrix(); b=len(vs)
        for v in((1,0,-.5),(-.6,.8,-.4),(-.5,-.8,-.5),(0,.1,.9)): 
            w=rot@V(v)*a
            if d is not None: w+=d*(w.dot(d))*stretch
            vs.append(c+w)
        fs+=[(b,b+1,b+2),(b,b+1,b+3),(b+1,b+2,b+3),(b,b+2,b+3)]
    return mesh('Splitter',vs,fs,m)
# ---- Welt
def world(zen,hor,sun,sundir,sunpow,glow=6,strength=1,below=(.03,.025,.02)):
    w=D.worlds.new('W'); sc.world=w; w.use_nodes=True; t=w.node_tree; N=t.nodes; L=t.links.new; bg=next(n for n in N if n.type=='BACKGROUND'); bg.inputs[1].default_value=strength
    tc=N.new('ShaderNodeTexCoord'); sp=N.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'],sp.inputs[0]); cr=N.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements
    mr=N.new('ShaderNodeMapRange'); mr.inputs[1].default_value=-.1; mr.inputs[2].default_value=.7; L(sp.outputs[2],mr.inputs[0]); L(mr.outputs[0],cr.inputs[0])
    e[0].position=0; e[0].color=(*below,1); e[1].position=1; e[1].color=(*zen,1); q=e.new(.12); q.color=(*hor,1); q=e.new(.4); q.color=tuple(.55*a+.45*b for a,b in zip(hor,zen))+(1,)
    dn=N.new('ShaderNodeVectorMath'); dn.operation='DOT_PRODUCT'; dn.inputs[1].default_value=sundir.normalized(); L(tc.outputs['Generated'],dn.inputs[0])
    mx=N.new('ShaderNodeMath'); mx.operation='MAXIMUM'; mx.inputs[1].default_value=0; L(dn.outputs['Value'],mx.inputs[0]); last=cr.outputs[0]
    # Wolken
    no=N.new('ShaderNodeTexNoise'); no.inputs['Detail'].default_value=8; no.inputs['Scale'].default_value=2.2; mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,1,4.5); L(tc.outputs['Generated'],mp.inputs[0]); L(mp.outputs[0],no.inputs['Vector'])
    m0=N.new('ShaderNodeMapRange'); m0.inputs[1].default_value=.5; m0.inputs[2].default_value=.78; m0.inputs[4].default_value=.6; L(no.outputs[0],m0.inputs[0])
    mi=N.new('ShaderNodeMix'); mi.data_type='RGBA'; L(m0.outputs[0],mi.inputs[0]); cs=[s for s in mi.inputs if s.type=='RGBA']; L(last,cs[0]); cs[1].default_value=tuple(.75*a+.25*b for a,b in zip(sun,hor))+(1,); last=[s for s in mi.outputs if s.type=='RGBA'][0]
    for pw,k in((900,glow*6),(40,glow*.35),(5,glow*.09)):
        po=N.new('ShaderNodeMath'); po.operation='POWER'; po.inputs[1].default_value=pw; L(mx.outputs[0],po.inputs[0])
        ml=N.new('ShaderNodeVectorMath'); ml.operation='SCALE'; ml.inputs[0].default_value=sun; m5=N.new('ShaderNodeMath'); m5.operation='MULTIPLY'; m5.inputs[1].default_value=k; L(po.outputs[0],m5.inputs[0]); L(m5.outputs[0],ml.inputs['Scale'])
        ad=N.new('ShaderNodeVectorMath'); ad.operation='ADD'; L(last,ad.inputs[0]); L(ml.outputs[0],ad.inputs[1]); last=ad.outputs[0]
    L(last,bg.inputs[0])
    l=D.lights.new('So','SUN'); l.energy=sunpow; l.color=sun; l.angle=.02; o=link(D.objects.new('So',l)); o.rotation_mode='QUATERNION'; o.rotation_quaternion=sundir.to_track_quat('Z','Y')
def key(p,to,pw,c,size=4):
    l=D.lights.new('k','AREA'); l.energy=pw; l.color=c; l.size=size; o=link(D.objects.new('k',l)); o.location=p; o.rotation_mode='QUATERNION'; o.rotation_quaternion=(p-to).to_track_quat('Z','Y'); o.visible_camera=False
def ground(c1,c2,rough=.95,size=400,n=160,amp=.25,hole=None):
    m=D.materials.new('Boden'); m.use_nodes=True; t=m.node_tree; N=t.nodes; L=t.links.new; b=next(x for x in N if x.type=='BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value=rough
    g=N.new('ShaderNodeNewGeometry'); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=.6; no.inputs['Detail'].default_value=9; L(g.outputs['Position'],no.inputs['Vector'])
    cr=N.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position=.35; cr.color_ramp.elements[1].position=.68; cr.color_ramp.elements[0].color=(*c1,1); cr.color_ramp.elements[1].color=(*c2,1); L(no.outputs[0],cr.inputs[0]); L(cr.outputs[0],b.inputs['Base Color'])
    n2=N.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=5; n2.inputs['Detail'].default_value=9; L(g.outputs['Position'],n2.inputs['Vector']); bu=N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.7; bu.inputs['Distance'].default_value=.15; L(n2.outputs[0],bu.inputs['Height']); L(bu.outputs[0],b.inputs['Normal'])
    vs=[];fs=[]
    for i in range(n+1):
        for j in range(n+1):
            f=lambda q:(abs(q)**2.2)*(1 if q>0 else -1)*size/2
            x=f(i/n*2-1);y=f(j/n*2-1); z=amp*noise.noise(V((x*.12,y*.12,3)))*2+amp*.5*noise.noise(V((x*.5,y*.5,1)))
            if hole: z+=hole(x,y)
            vs.append((x,y,z))
    for i in range(n):
        for j in range(n): a=i*(n+1)+j; fs.append((a,a+n+1,a+n+2,a+1))
    return mesh('Boden',vs,fs,m,True)
def mountains(dist,h,m,a0,a1,seed,n=300,rows=40,depth=90):
    vs=[];fs=[]
    for i in range(n+1):
        a=a0+(a1-a0)*i/n
        for j in range(rows+1):
            q=j/rows; r=dist+depth*q; p=V((math.cos(a)*r*.014,math.sin(a)*r*.014,seed)); rd=1-abs(noise.fractal(p,1,2.0,4))*1.5
            vs.append((math.cos(a)*r,math.sin(a)*r,max(-2,h*(.35+.65*max(0,rd))*math.sin(min(1,q*1.25)*math.pi/2)**1.2-1)))
    for i in range(n):
        for j in range(rows): a=i*(rows+1)+j; fs.append((a,a+rows+1,a+rows+2,a+1))
    return mesh('Berge',vs,fs,m,True)
def ramp(x1,h,L,w,m,m2,rot=0):
    vs=[];fs=[];n=16
    for i in range(n+1):
        q=i/n; x=x1-L+L*q; z=h*q*q*(1.6-.6*q)
        for y in(-w/2,w/2): vs+= [(x,y,z),(x,y,-.5)]
    for i in range(n): a=i*4; fs+=[(a,a+4,a+6,a+2),(a+1,a+5,a+4,a),(a+2,a+6,a+7,a+3)]
    a=n*4; fs.append((a,a+1,a+3,a+2)); o=mesh('Rampe',vs,fs,m)
    for y in(-w/2,w/2):
        for i in range(n):
            q0,q1=i/n,(i+1)/n; z=lambda q:h*q*q*(1.6-.6*q); X=lambda q:x1-L+L*q; s=.12
            mesh('Rand',[(X(q0),y-s,z(q0)-.35),(X(q1),y-s,z(q1)-.35),(X(q1),y-s,z(q1)+.12),(X(q0),y-s,z(q0)+.12),(X(q0),y+s,z(q0)-.35),(X(q1),y+s,z(q1)-.35),(X(q1),y+s,z(q1)+.12),(X(q0),y+s,z(q0)+.12)],[(0,1,2,3),(7,6,5,4),(3,2,6,7),(1,0,4,5)],m2[i%2])
def camera(p,to,lens,roll=0,f=None,focus=None):
    c=D.cameras.new('K'); c.lens=lens; o=link(D.objects.new('K',c)); o.location=p; o.rotation_mode='QUATERNION'; q=(to-p).to_track_quat('-Z','Y'); o.rotation_quaternion=q@Euler((0,0,roll)).to_quaternion(); sc.camera=o; c.clip_end=3000
    if f: c.dof.use_dof=True; c.dof.aperture_fstop=f; c.dof.focus_distance=focus or (to-p).length
def pose(p,yaw,pitch,roll): car.location=p; car.rotation_mode='XYZ'; car.rotation_euler=(roll,-pitch,yaw)
def flames(n=1): # vier Endrohre
    for y in(-.27,-.09,.09,.27):
        for prof,m in(([(-2.2,.05),(-2.35,.085),(-2.6*n,.05),(-3.0*n,0)],BLUE),([(-2.2,.035),(-2.35,.045),(-2.6*n,0)],core)):
            o=lathe('au',prof,m); o.parent=car; o.location=(0,y,.33)
BLUE=mat('Blau',(.2,.4,1),1,0,(.06,.22,1),26)
FIRE=volmat('Feuer',(.9,.5,.2),5,2.2,.36,26,((1,.16,.01),(1,.5,.06)))
rot,weiss=mat('KerbRot',(.6,.02,.02),.6),mat('KerbWeiss',(.75,.75,.72),.6); teer=mat('Teer',(.035,.035,.038),.75); erde=mat('Brocken',(.09,.055,.03),.95); glut=mat('Funken',(1,.5,.1),1,0,(1,.42,.05),16)
rd=math.radians
def dust(c,ext,n,r,m,vox=.16):
    volume('Staub',[(c+V((R.gauss(0,.5)*ext.x,R.gauss(0,.5)*ext.y,abs(R.gauss(0,.5))*ext.z)),r*R.uniform(.45,1)) for k in range(n)],m,vox)
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'szenen.py')).read())
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'final.py')).read())
SZ[WAS]()
sc.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
for d in p.devices: d.use=True
cy=sc.cycles; cy.device='GPU'; cy.samples=SPP; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.05; cy.use_denoising=True; cy.max_bounces=6; cy.volume_bounces=1; cy.transparent_max_bounces=8; cy.sample_clamp_indirect=6
for a,v in(('volume_step_rate',2.0),('volume_max_steps',192)):
    try:setattr(cy,a,v)
    except Exception as e:print(e)
TAG=WAS in '123456'
sc.view_settings.view_transform='Khronos PBR Neutral' if TAG else 'AgX'; sc.view_settings.exposure=-.15 if TAG else 0
try: sc.view_settings.look='None' if TAG else 'AgX - Punchy'
except Exception as e: print(e)
sc.render.resolution_x=W; sc.render.resolution_y=H; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=OUT
bpy.ops.render.render(write_still=True)
