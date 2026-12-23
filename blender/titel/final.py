# ---- A4 fertig: feinere Bäume, Fels im Schnee, Raketen neben den Autos
def scatter(o,density,size,m,seed,flat=0,smin=.6):
    q=mesh('Blatt',[(-.5,0,0),(.5,0,0),(.42,.55,.12),(0,1,.2),(-.42,.55,.12)],[(0,1,2,3,4)],m); q.scale=(size,size,size*1.3); q.location=(0,0,-900); q.hide_render=True
    g=D.node_groups.new('Streu','GeometryNodeTree'); g.interface.new_socket('G',in_out='INPUT',socket_type='NodeSocketGeometry'); g.interface.new_socket('G',in_out='OUTPUT',socket_type='NodeSocketGeometry')
    N=g.nodes; L=g.links.new; i=N.new('NodeGroupInput'); out=N.new('NodeGroupOutput'); dp=N.new('GeometryNodeDistributePointsOnFaces'); L(i.outputs[0],dp.inputs['Mesh']); dp.inputs['Density'].default_value=density; dp.inputs['Seed'].default_value=seed
    ob=N.new('GeometryNodeObjectInfo'); ob.inputs['Object'].default_value=q
    ro=N.new('FunctionNodeRandomValue'); ro.data_type='FLOAT_VECTOR'; a=1.1 if not flat else .5; ro.inputs[0].default_value=(-a if flat else -math.pi,-a if flat else -math.pi,-math.pi); ro.inputs[1].default_value=(a if flat else math.pi,a if flat else math.pi,math.pi)
    if flat: ro.inputs[0].default_value=(1.1,-.3,-math.pi); ro.inputs[1].default_value=(1.9,.3,math.pi)
    rs=N.new('FunctionNodeRandomValue'); fl=[s for s in rs.inputs if s.enabled and s.type=='VALUE']; fl[0].default_value=smin*size; fl[1].default_value=1.3*size
    ip=N.new('GeometryNodeInstanceOnPoints'); L(dp.outputs[0],ip.inputs['Points']); L(ob.outputs['Geometry'],ip.inputs['Instance']); L([s for s in ro.outputs if s.enabled][0],ip.inputs['Rotation']); L([s for s in rs.outputs if s.enabled][0],ip.inputs['Scale'])
    j=N.new('GeometryNodeJoinGeometry'); L(ip.outputs[0],j.inputs[0]); L(i.outputs[0],j.inputs[0]); L(j.outputs[0],out.inputs[0]); mo=o.modifiers.new('s','NODES'); mo.node_group=g; q.scale=(1,1,1)
def laub(n,c1,c2):
    m=D.materials.new(n); m.use_nodes=True; t=m.node_tree; N=t.nodes; L=t.links.new; b=next(x for x in N if x.type=='BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value=.55
    oi=N.new('ShaderNodeObjectInfo'); g=N.new('ShaderNodeNewGeometry'); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=1.3; L(g.outputs['Position'],no.inputs['Vector']); ad=N.new('ShaderNodeMath'); ad.operation='MULTIPLY_ADD'; ad.inputs[1].default_value=.45; L(oi.outputs['Random'],ad.inputs[0]); L(no.outputs[0],ad.inputs[2]); cr=N.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=.35; e[1].position=.95; e[0].color=(*c1,1); e[1].color=(*c2,1); L(ad.outputs[0],cr.inputs[0]); L(cr.outputs[0],b.inputs['Base Color'])
    tr=N.new('ShaderNodeBsdfTranslucent'); L(cr.outputs[0],tr.inputs[0]); mx=N.new('ShaderNodeMixShader'); mx.inputs[0].default_value=.35; L(b.outputs[0],mx.inputs[1]); L(tr.outputs[0],mx.inputs[2]); out=next(x for x in N if x.type=='OUTPUT_MATERIAL'); L(mx.outputs[0],out.inputs[0]); return m
def trees(n,seed,x0,x1,ys):
    rr=random.Random(seed); st=mat('Stamm',(.09,.055,.03)); ml=[laub('Laub%d'%k,*c) for k,c in enumerate((((.02,.07,.01),(.14,.30,.04)),((.03,.09,.01),(.22,.36,.05))))]; mt=laub('Tanne',(.008,.035,.015),(.045,.13,.045))
    proto=[]
    def join(os_,nm):
        for o in D.objects: o.select_set(False)
        for o in os_: o.select_set(True)
        bpy.context.view_layer.objects.active=os_[0]; bpy.ops.object.join(); o=bpy.context.object; bpy.ops.object.transform_apply(location=False,rotation=True,scale=True); o.name=nm; return o
    for k in range(6):
        parts=[]
        if k<3:
            for j in range(9):
                z=.8+j*.72; r=2.1*(1-j/9.5)**.9; o=lathe('T',[(0,r*.96),(.12,r),(1.25,r*.18)],mt,26,True); o.rotation_euler=(0,-math.pi/2,0); o.location=(0,0,z)
                for v in o.data.vertices: v.co*=1; f=1+.16*noise.noise(V((v.co.y*2.3,v.co.z*2.3,j*3+k))); v.co.y*=f; v.co.z*=f
                parts.append(o)
            for o in parts: o.data.transform(o.rotation_euler.to_matrix().to_4x4()); o.rotation_euler=(0,0,0); o.data.transform(Matrix.Translation(o.location)); o.location=(0,0,0)
            o=join(parts,'P'); scatter(o,130,.26,mt,k)
        else:
            for j in range(9):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,radius=rr.uniform(.8,1.45)); o=bpy.context.object; o.data.materials.append(ml[k%2]); of=V((rr.uniform(-1.3,1.3),rr.uniform(-1.3,1.3),3.4+rr.uniform(-.9,1.5)))
                for v in o.data.vertices: v.co*=1+.3*noise.noise(v.co*1.7+V((j,k,0))); v.co+=of
                parts.append(o)
            o=join(parts,'P'); scatter(o,120,.2,ml[k%2],k)
        s=lathe('St',[(0,.24),(3.2,.14)],st,10); s.rotation_euler=(0,-math.pi/2,0); o.hide_render=False; o.location=(0,0,-500); proto.append((o,s)); s.location=(0,0,-500)
    for k in range(n):
        x=rr.uniform(x0,x1); y=rr.uniform(*ys[k%len(ys)]); s=rr.uniform(.8,1.5); c,sm=proto[rr.randrange(6)]
        for src in(c,sm):
            o=link(src.copy()); o.location=(x,y,0); o.scale=(s,)*3
            if src is c: o.rotation_euler=(0,0,rr.random()*6)
def snowmat():
    m=D.materials.new('Alpen'); m.use_nodes=True; t=m.node_tree; N=t.nodes; L=t.links.new; b=next(x for x in N if x.type=='BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value=.9
    g=N.new('ShaderNodeNewGeometry'); sp=N.new('ShaderNodeSeparateXYZ'); L(g.outputs['Position'],sp.inputs[0]); sn=N.new('ShaderNodeSeparateXYZ'); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=.07; no.inputs['Detail'].default_value=12; no.inputs['Roughness'].default_value=.68; L(g.outputs['Position'],no.inputs['Vector'])
    bu=N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=1; bu.inputs['Distance'].default_value=4.5; L(no.outputs[0],bu.inputs['Height']); L(bu.outputs[0],b.inputs['Normal']); L(bu.outputs[0],sn.inputs[0])
    def ma(op,a,b_,c=None):
        q=N.new('ShaderNodeMath'); q.operation=op
        for i,v in enumerate((a,b_,c)):
            if v is None: continue
            if isinstance(v,(int,float)): q.inputs[i].default_value=v
            else: L(v,q.inputs[i])
        return q.outputs[0]
    # Schnee: hoch oben und auf flachen Stellen, Fels an steilen
    s=ma('ADD',ma('MULTIPLY_ADD',sp.outputs[2],.017,-.93),ma('ADD',ma('MULTIPLY',sn.outputs[2],1.15),ma('MULTIPLY',no.outputs[0],.55)))
    cr=N.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=.0; e[0].color=(.05,.10,.05,1); e[1].position=.86; e[1].color=(.80,.86,.95,1)
    for p,c in((.32,(.09,.14,.08)),(.42,(.13,.14,.17)),(.66,(.24,.26,.31)),(.76,(.62,.68,.78))): q=e.new(p); q.color=(*c,1)
    L(s,cr.inputs[0]); L(cr.outputs[0],b.inputs['Base Color']); return m
def A4F():
    global FIRE,GL
    GL=(1.7,3.3)
    for m,c,e in((flame,(1,.25,.015),5),(core,(1,.7,.2),14)):
        b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(0,0,0,1); b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=e
    FIRE=volmat('FeuerK',(.9,.5,.2),4,3.2,.30,22,((1,.07,.002),(1,.44,.03)))
    base(cam=((5.9,-3.9,2.45),(-1.3,.2,4.05),22.5,-6),p=(0,0,3.7),r=(-2,9,13))
    S=volmat('Rauch',(.96,.96,.97),5.5,2.1,.40); _,n=jag((-7.4,-.7,5.35),-3,7,12,GELB,12)
    k=dict(S=S)
    a=n+V((0,.7,.1)); b=V((4.5,2.8,6.95)); d=b-a; pos=a+d*.52; missile(pos,d,V((0,.004,-.004)),max(3.2,d.length*.52-.2),1,S,.95,.05,120)
    volume('Mündung',[(n+V((.3,.3,0))+rv(.55),R.uniform(.2,.42)) for q in range(22)],S,.05)
    a=n+V((0,-.6,-.1)); b=V((2.6,-7.2,5.2)); d=b-a; pos=a+d*.40; missile(pos,d,V((0,0,.004)),max(3.2,d.length*.40-.2),1,S,.95,.05,120)
    missile(V((-9,7.5,9.4)),V((1,-.18,-.05)),V((0,.01,.004)),30,1,S,.8,.07,260)
    for o in list(D.objects):
        if o.name.startswith('Wasser'): o.scale=(1,1.0,1); o.location.z=.12
    mesh('Ufer',[(-3.6,-8,.05),(-3.6,-8,.33),(3.6,-8,.33),(3.6,-8,.05),(-3.6,8,.05),(-3.6,8,.33),(3.6,8,.33),(3.6,8,.05)],[(0,1,2,3),(4,5,6,7)],mat('UferB',(.35,.34,.32),.9))
    gr=mesh('Wiese',[(-26,9.0,.12),(22,9.0,.12),(22,34,.2),(-26,34,.2)],[(0,1,2,3)],None); scatter(gr,70,.16,laub('Gras',(.04,.11,.015),(.16,.27,.05)),3,1)
    b=D.materials['Beton']; t=b.node_tree; q=next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED'); g=t.nodes.new('ShaderNodeNewGeometry'); no=t.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=1.4; no.inputs['Detail'].default_value=10; no.inputs['Roughness'].default_value=.7; t.links.new(g.outputs['Position'],no.inputs['Vector']); cr=t.nodes.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=.3; e[1].position=.7; e[0].color=(.22,.21,.20,1); e[1].color=(.5,.49,.47,1); t.links.new(no.outputs[0],cr.inputs[0]); t.links.new(cr.outputs[0],q.inputs['Base Color'])
SZ['6']=A4F
