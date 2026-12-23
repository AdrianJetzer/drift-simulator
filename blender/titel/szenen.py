def A():  # Kicker im Abendrot, Auto kommt auf die Kamera zu
    sd=V((-.86,.42,.16)); world((.05,.09,.24),(1,.27,.05),(1,.45,.13),sd,5,4)
    ground((.05,.032,.02),(.13,.08,.045)); mountains(170,40,mat('Berg',(.07,.05,.09),.9),rd(105),rd(255),2)
    ramp(-5.5,3.1,13,8,teer,(rot,weiss)); pose(V((0,0,4.0)),rd(-4),rd(11),rd(11)); wheels(rd(-16)); lights(1500)
    S=volmat('Rauch',(.62,.55,.52),4.5,1.1,.4); ST=volmat('Staub',(.52,.36,.22),2.5,.95,.47)
    dust(V((-5.5,0,2.4)),V((5,6,2.6)),110,1.0,ST); dust(V((-1.5,0,.2)),V((9,9,1)),80,.9,ST)
    missile(V((1.6,3.6,6.0)),V((1,.02,.05)),V((0,.012,-.002)),30,.95,S); missile(V((-.6,-2.9,2.6)),V((1,-.1,.06)),V((0,-.016,.004)),30,.95,S); missile(V((-6,1.6,7.4)),V((1,-.08,-.16)),V((0,.01,.012)),26,.8,S)
    shards(V((-2.2,0,2.9)),3.2,170,erde); shards(V((-3,0,3.4)),4.5,150,glut,(.012,.04),V((1,0,.2)),4)
    key(V((9,-8,6.5)),V((0,0,4)),4500,(.55,.7,1),5)
    camera(V((7.7,-5.7,3.3)),V((-.2,.45,4.35)),38,rd(5),2.8,10.2)
def B():  # Explosion im Rücken, Seitenansicht im Gegenlicht
    sd=V((-.2,1,.1)); world((.02,.03,.08),(.4,.075,.02),(1,.35,.1),sd,1.5,1.5,.7)
    ground((.02,.018,.018),(.06,.045,.035)); mountains(150,34,mat('Berg',(.02,.02,.03),.9),rd(20),rd(160),7)
    pose(V((0,0,3.5)),rd(-14),rd(12),rd(10)); wheels(rd(12)); lights(2500)
    EX=volmat('Ex',(.2,.15,.13),7,.85,.45,15); S=volmat('Rauch',(.5,.45,.43),4.5,1.1,.4)
    blast(V((-6.0,7.5,4.6)),4.6,95,.17,EX,26000,.6); blast(V((-13,9,2.6)),3.2,55,.17,EX,9000); blast(V((8,16,2.6)),3.4,55,.18,EX,9000)
    missile(V((4.6,2.2,5.6)),V((1,-.12,.03)),V((0,.008,.006)),24,1,S); missile(V((-5.4,-2.0,2.2)),V((1,.03,.13)),V((0,-.006,-.006)),20,1,S)
    shards(V((-3,3,3.8)),5.5,240,erde,(.03,.2)); shards(V((-3,2.5,4)),7,420,glut,(.012,.045),V((1,-.4,.2)).normalized(),4)
    dust(V((0,3,.2)),V((16,8,1.4)),90,1,volmat('St',(.3,.2,.14),2.1,.95,.47))
    key(V((6,-10,7)),V((0,0,3.5)),4000,(.45,.62,1),5)
    camera(V((3.1,-9.4,2.0)),V((.1,0,3.75)),42,rd(-5),3.2)
def C():  # Froschperspektive, blauer Himmel, Raketen kreisen
    sd=V((.62,-.55,.5)); world((.03,.17,.62),(.4,.62,.92),(1,.92,.78),sd,8,2,1.35)
    ground((.05,.09,.025),(.09,.14,.04)); mountains(190,42,mat('Berg',(.2,.25,.3),.9),rd(60),rd(300),4)
    ramp(-6.5,3.4,13,8,teer,(rot,weiss)); pose(V((0,0,5.2)),rd(2),rd(14),rd(17)); wheels(rd(-20),.13); lights(300,.7)
    S=volmat('Rauch',(.95,.95,.96),4.5,1.0,.4); ST=volmat('Staub',(.62,.5,.36),2.7,.95,.47)
    missile(V((1.8,3.0,7.6)),V((1,-.12,.2)),V((0,.03,-.012)),30,1,S); missile(V((-1.8,-2.7,3.7)),V((1,-.02,.1)),V((0,-.022,.012)),30,1,S); missile(V((-1.5,5.5,4.3)),V((1,.2,.02)),V((0,-.01,.014)),30,.9,S)
    dust(V((-6,0,3)),V((5,6,3)),120,1.05,ST); shards(V((-1.8,0,4.0)),3.0,190,erde)
    key(V((8,-7,4)),V((0,0,5)),2500,(1,.93,.8),5)
    camera(V((7.2,-5.4,3.2)),V((-.3,.5,5.6)),30,rd(-9),4)
def city(n,a0,a1,r0,r1,h):
    m=D.materials.new('Haus'); m.use_nodes=True; t=m.node_tree; N=t.nodes; L=t.links.new; b=next(x for x in N if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(.012,.014,.025,1); b.inputs['Roughness'].default_value=.4
    g=N.new('ShaderNodeNewGeometry'); s=N.new('ShaderNodeVectorMath'); s.operation='SCALE'; s.inputs['Scale'].default_value=.75; L(g.outputs['Position'],s.inputs[0]); fl=N.new('ShaderNodeVectorMath'); fl.operation='FLOOR'; L(s.outputs[0],fl.inputs[0]); wn=N.new('ShaderNodeTexWhiteNoise'); L(fl.outputs[0],wn.inputs[0])
    fr=N.new('ShaderNodeVectorMath'); fr.operation='FRACTION'; L(s.outputs[0],fr.inputs[0]); sp=N.new('ShaderNodeSeparateXYZ'); L(fr.outputs[0],sp.inputs[0])
    c=N.new('ShaderNodeMath'); c.operation='GREATER_THAN'; c.inputs[1].default_value=.84; L(wn.outputs[0],c.inputs[0]); c2=N.new('ShaderNodeMath'); c2.operation='GREATER_THAN'; c2.inputs[1].default_value=.45; L(sp.outputs[2],c2.inputs[0]); mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; L(c.outputs[0],mu.inputs[0]); L(c2.outputs[0],mu.inputs[1]); m6=N.new('ShaderNodeMath'); m6.operation='MULTIPLY'; m6.inputs[1].default_value=2.2; L(mu.outputs[0],m6.inputs[0]); L(m6.outputs[0],b.inputs['Emission Strength'])
    cr=N.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].color=(1,.5,.18,1); e[1].color=(.25,.6,1,1); q=e.new(.55); q.color=(1,.75,.45,1); L(wn.outputs[1],cr.inputs[0]); L(cr.outputs[0],b.inputs['Emission Color'])
    for k in range(n):
        a=R.uniform(a0,a1); r=R.uniform(r0,r1); x,y=math.cos(a)*r,math.sin(a)*r; w=R.uniform(4,9); z=h*R.uniform(.25,1)**1.5; d=R.uniform(4,9)
        mesh('H',[(x-w,y-d,0),(x+w,y-d,0),(x+w,y+d,0),(x-w,y+d,0),(x-w,y-d,z),(x+w,y-d,z),(x+w,y+d,z),(x-w,y+d,z)],[(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)],m)
def E():  # Nacht, Stadt, Turboflammen, von hinten
    sd=V((1,.3,.12)); world((.008,.012,.05),(.22,.05,.3),(.7,.25,.9),sd,.25,.5,.7)
    ground((.012,.012,.016),(.03,.03,.036),.3,amp=.04); city(230,rd(-50),rd(70),230,430,95)
    ramp(-7.0,3.0,13,9,teer,(rot,weiss)); pose(V((0,0,3.9)),rd(5),rd(11),rd(12)); wheels(rd(-14)); lights(5000); flames(1.15)
    l=D.lights.new('b','POINT'); l.energy=500; l.color=(.3,.5,1); o=link(D.objects.new('b',l)); o.parent=car; o.location=(-3.2,0,.4)
    S=volmat('Rauch',(.6,.55,.68),4.5,1.1,.4); EX=volmat('Ex',(.2,.14,.16),7,.9,.45,15)
    missile(V((5.5,3.4,6.6)),V((1,.03,.05)),V((0,.03,.002)),15,1.1,S); missile(V((4.6,-2.5,5.0)),V((1,-.03,.07)),V((0,-.01,-.002)),6.5,1.1,S)
    blast(V((27,8,4)),5.2,75,.2,EX,30000,.5); shards(V((8,2,5)),8,260,glut,(.012,.045),V((1,0,.1)).normalized(),4)
    dust(V((-1,2,.3)),V((6,7,1.2)),70,.9,volmat('St',(.35,.3,.45),2.0,.95,.47))
    key(V((-9,-6,7)),V((0,0,4)),3500,(1,.35,.75),4); key(V((-6,8,4)),V((0,0,4)),3000,(.2,.6,1),4)
    camera(V((-8.4,-4.6,4.7)),V((1.6,.3,4.35)),34,rd(5),3.5,9)
def F():  # frontal, Raketen verfolgen das Auto, Feuerwand
    sd=V((-1,-.1,.07)); world((.03,.04,.1),(.5,.1,.02),(1,.36,.1),sd,2.2,2.2,.8)
    ground((.03,.022,.016),(.09,.055,.03)); 
    pose(V((0,0,2.7)),rd(6),rd(5),rd(15)); wheels(rd(20),.12); lights(1200,1.3)
    EX=volmat('Ex',(.18,.13,.11),7,.75,.45,15); S=volmat('Rauch',(.55,.48,.45),4.5,1.1,.4)
    for y,z,r in((-9,4,4.4),(0,5.5,5.2),(9,4,4.4)): blast(V((-15,y,z)),r,80,.2,EX,14000,.5)
    missile(V((.3,3.2,4.7)),V((1,.17,.03)),V((.0,-.006,.012)),15,1,S); missile(V((-1.6,-3.2,3.9)),V((1,-.12,.05)),V((0,.006,.006)),15,1,S); missile(V((-5,-1.0,6.3)),V((1,-.02,-.13)),V((0,0,.01)),12,.9,S)
    shards(V((-3,0,3)),6,260,erde,(.03,.18)); shards(V((-1,0,3.4)),6,380,glut,(.01,.035),V((1,0,.1)).normalized(),5)
    dust(V((-3,0,.1)),V((9,12,1.2)),100,1,volmat('St',(.4,.27,.17),2.2,.95,.47))
    key(V((10,5,6)),V((0,0,3)),3800,(.5,.68,1),5)
    camera(V((7.6,-2.5,2.7)),V((-.4,.05,3.1)),34,rd(-6),2.8)
SZ=dict(A=A,B=B,C=C,D=F,E=E)
# ---------------------------------------------------------------- Varianten von A bei Tag
def snowmat():
    m=D.materials.new('Alpen'); m.use_nodes=True; t=m.node_tree; N=t.nodes; L=t.links.new; b=next(x for x in N if x.type=='BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value=.9
    g=N.new('ShaderNodeNewGeometry'); sp=N.new('ShaderNodeSeparateXYZ'); L(g.outputs['Position'],sp.inputs[0]); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=.09; no.inputs['Detail'].default_value=8; L(g.outputs['Position'],no.inputs['Vector'])
    m1=N.new('ShaderNodeMath'); m1.operation='MULTIPLY_ADD'; m1.inputs[1].default_value=46; L(no.outputs[0],m1.inputs[0]); L(sp.outputs[2],m1.inputs[2])
    r=N.new('ShaderNodeMapRange'); r.inputs[1].default_value=36; r.inputs[2].default_value=54; L(m1.outputs[0],r.inputs[0]); cr=N.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].color=(.10,.17,.12,1); e[1].color=(.86,.9,.97,1); q=e.new(.35); q.color=(.2,.24,.3,1); q=e.new(.6); q.color=(.36,.4,.48,1); L(r.outputs[0],cr.inputs[0]); L(cr.outputs[0],b.inputs['Base Color']); return m
def trees(n,seed,x0,x1,ys):
    rr=random.Random(seed); st=mat('Stamm',(.09,.055,.03)); ms=[mat('Laub%d'%k,c,.8) for k,c in enumerate(((.05,.16,.03),(.09,.22,.04),(.03,.11,.035)))]
    for k in range(n):
        x=rr.uniform(x0,x1); y=rr.uniform(*ys[k%len(ys)]); s=rr.uniform(.8,1.5); vs=[];fs=[]
        kind=rr.random()<.45
        if kind:
            for j in range(4): o=lathe('T',[(0,1.9-.4*j),(2.6,0)],ms[2],22,False); o.rotation_euler=(0,-math.pi/2,0); o.location=(x,y,(1.0+j*1.25)*s); [setattr(v,'co',v.co*(1+.12*noise.noise(v.co*4+V((x,y,j))))) for v in o.data.vertices]; o.scale=(s,)*3
        else:
            for j in range(5):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,radius=1.5*s,location=(x+rr.uniform(-1,1)*s,y+rr.uniform(-1,1)*s,(3.4+rr.uniform(-.7,1.2))*s)); o=bpy.context.object; o.data.materials.append(ms[j%2])
                for v in o.data.vertices: v.co*=1+.22*noise.noise(v.co*1.6+V((x,y,j)))+.14*noise.noise(v.co*5+V((x,y,j)))
        o=lathe('St',[(0,.22),(3,.16)],st,8); o.rotation_euler=(0,-math.pi/2,0); o.location=(x,y,0); o.scale=(s,)*3
def day(sd,warm=0,x1=-5.5):
    sun=(1,.86,.62) if warm else (1,.95,.86)
    world((.05,.2,.66),(.62,.78,.98) if not warm else (1,.87,.66),sun,sd,8.5 if not warm else 8,1.6,1.25,(.12,.16,.06))
    ground((.05,.12,.02),(.12,.2,.045),amp=.12); mountains(190,62,snowmat(),rd(60),rd(300),4)
    mesh('Strasse',[(-160,-8,.32),(x1+2,-8,.32),(x1+2,8,.32),(-160,8,.32),(9+x1,-8,.32),(160,-8,.32),(160,8,.32),(9+x1,8,.32)],[(0,1,2,3),(4,5,6,7)],teer)
    mesh('Wasser',[(x1+2,-8,.1),(9+x1,-8,.1),(9+x1,8,.1),(x1+2,8,.1)],[(0,1,2,3)],mat('See',(.02,.09,.14),.06))
    for y in(-8,8):
        for k in range(60): x=-120+k*2.2; mesh('Rand',[(x,y-.25,.45),(x+2.2,y-.25,.45),(x+2.2,y+.25,.45),(x,y+.25,.45)],[(0,1,2,3)],(rot,weiss)[k%2]) if x<x1 or x>9+x1 else None
    trees(90,5,-120,-8,((13,60),(-60,-14),(14,34)))
def rival(p,yaw,pitch,roll,c,steer=0,droop=.1):
    e=empty('Gegner'); e.location=p; e.rotation_euler=(roll,-pitch,yaw); me=body.data.copy(); o=link(D.objects.new('K',me)); o.parent=e
    for k,m in enumerate(me.materials):
        if m and m.name=='Lack':
            n=m.copy(); n.name='LackG'; me.materials[k]=n
            for x in n.node_tree.nodes:
                if x.type=='BSDF_PRINCIPLED': x.inputs['Base Color'].default_value=(*c,1)
    for x in(1.3,-1.3):
        for s in(-1,1):
            w=empty('w'); w.parent=e; w.location=(x,s*.86,.34-droop); w.rotation_euler=(0,0,(math.pi if s>0 else 0)+(steer if x>0 else 0))
            for src in(rad,nabe): q=link(D.objects.new('r',src.data)); q.parent=w
    return e
def SM(): return volmat('Rauch',(.94,.94,.95),4.2,1.0,.42)
def ST_(): return volmat('Staub',(.72,.56,.38),2.6,.95,.47)
def fired(p,to,at,S,w=.85,size=1):   # Rakete aus der Nase des Verfolgers p in Richtung to, jetzt bei Anteil at
    d=(to-p); n=d.normalized(); pos=p+d*at; missile(pos,n,V((0,0,0)),max(3.2,(pos-p).length-.2),size,S,w); volume('Mündung',[(p+n*.4+rv(.5),R.uniform(.25,.5)) for k in range(14)],S,.1)
BLAU=(.02,.2,.75); GRUEN=(.05,.5,.08); ORANGE=(.95,.28,.02); LILA=(.3,.06,.62); GELB=(.95,.62,.03)
def wand(x1,h,L,w):   # Seite der Rampe
    b=mat('Beton',(.62,.62,.6),.85); z=lambda q:h*q*q*(1.6-.6*q)-.36; X=lambda q:x1-L+L*q; n=26
    for i in range(n):
        a,c=i/n,(i+1)/n
        if z(c)<.05: continue
        y=-w/2-.02; mesh('Wand',[(X(a),y,0),(X(c),y,0),(X(c),y,z(c)),(X(a),y,max(0,z(a)))],[(0,1,2,3)],b)
    for k in range(9): # Schrägstreifen auf der Stirnseite unten
        x=x1-.55-k*.9; y=-w/2-.05; mesh('Str',[(x,y,.35),(x+.45,y,.35),(x+.05,y,1.15),(x-.4,y,1.15)],[(0,1,2,3)],rot)
def stirn(x,h,w):   # Stirnseite der Rampe: Beton mit rot-weissen Warnstreifen oben
    b=D.materials['Beton']; mesh('S',[(x+.03,-w/2,0),(x+.03,w/2,0),(x+.03,w/2,h-.02),(x+.03,-w/2,h-.02)],[(0,1,2,3)],b); n=int(w/.7)
    for k in range(n):
        y=-w/2+k*w/n; q=w/n; mesh('SS',[(x+.07,y,h-.75),(x+.07,y+q,h-.75),(x+.07,y+q,h),(x+.07,y,h)],[(0,1,2,3)],(rot,weiss)[k%2])
def base(cam=((7.7,-5.7,3.3),(-.2,.45,4.35),38,5),p=(0,0,4),r=(-4,11,11),steer=-16,hx=-5.5,sd=V((.35,-.75,.62)),warm=0,ds=1):
    day(sd,warm); ramp(hx,3.1,13,7,teer,(rot,weiss)); wand(hx,3.1,13,7); stirn(hx,3.1,7); pose(V(p),*(rd(a) for a in r)); wheels(rd(steer),.12); lights(200,.5)
    if ds: dust(V((hx+1.2,0,2.0)),V((2.6,5,1.7)),70,.8,ST_()); 
    shards(V((-2.4,0,3.0)),3.0,120,erde); key(V((9,-8,6)),V(p),1300,(1,.95,.88),5); key(V((3,-6,-.0)),V(p),500,(.75,.85,1),4)
    camera(V(cam[0]),V(cam[1]),cam[2],rd(cam[3]),3.2,(V(cam[0])-V(p)).length)
def nase(p,yaw): return V(p)+V((2.5*math.cos(rd(yaw)),2.5*math.sin(rd(yaw)),1.0))
def jag(p,yaw,pitch,roll,c,steer=0): return rival(V(p),rd(yaw),rd(pitch),rd(roll),c,rd(steer)),nase(p,yaw)
def A1():  # allein, Raketen fliegen vorbei
    base(); S=SM(); missile(V((1.6,3.6,6.0)),V((1,.02,.05)),V((0,.012,-.002)),30,.95,S); missile(V((-.6,-2.9,2.9)),V((1,-.1,.06)),V((0,-.016,.004)),30,.95,S); missile(V((-6,1.6,7.4)),V((1,-.08,-.16)),V((0,.01,.012)),26,.8,S)
def A2():  # ein Verfolger im Sprung dahinter, zwei Raketen
    base(cam=((7.4,-5.4,3.6),(-1.7,.5,4.45),33,4)); S=SM(); _,n=jag((-8.2,.1,4.9),-4,9,9,ORANGE,10)
    fired(n+V((0,-.7,-.2)),V((4.2,-4.2,3.5)),.50,S); fired(n+V((0,.5,.1)),V((4,3.4,7.0)),.72,S)
def A3():  # zwei Verfolger links und rechts, Kreuzfeuer
    base(cam=((7.6,-5.3,3.2),(-1.5,.9,4.5),31,-4),r=(-6,11,12)); S=SM(); _,n=jag((-7.8,-.9,4.8),1,9,9,GRUEN,-8); _,q=jag((-4.6,8.6,4.6),-14,8,-5,ORANGE,12)
    fired(n+V((0,-.4,-.2)),V((4.2,-4.0,3.4)),.46,S); fired(q,V((6,4.4,6.6)),.42,S); fired(n+V((0,.6,.3)),V((3,2.2,7.6)),.60,S,.8,.9)
def A4():  # tief und nah, Weitwinkel, Verfolger springt höher
    base(cam=((5.9,-3.9,2.5),(-1.0,.35,4.25),25,-7),p=(0,0,3.7),r=(-2,9,13)); S=SM(); _,n=jag((-7.2,-.9,5.3),-2,6,12,GELB,12); fired(n+V((0,.7,.1)),V((4.5,2.8,6.9)),.52,S); fired(n+V((0,-.5,-.2)),V((3.8,-3.2,2.9)),.42,S)
def A5():  # zwei Verfolger, Explosion dahinter, warmes Licht
    base(cam=((7.9,-5.2,3.1),(-1.3,.8,4.5),31,5),r=(-5,12,10),sd=V((.2,-.8,.42)),warm=1); S=SM(); EX=volmat('Ex',(.3,.24,.2),6,.8,.44,17); _,n=jag((-8.0,-.5,5.0),1,10,8,GELB,-8); _,q=jag((-4.6,8.8,4.4),-13,8,-6,GRUEN,12)
    fired(n+V((0,-.4,-.2)),V((4.2,-4.0,3.5)),.46,S); fired(q,V((6,4.2,6.6)),.40,S)
    blast(V((-17,6.5,5)),5,85,.2,EX,14000,.6); shards(V((-6,2,5)),5,160,glut,(.012,.04),V((1,-.3,.3)).normalized(),3)
SZ.update({'1':A1,'2':A2,'3':A3,'4':A4,'5':A5})
