# Offline only. python tools/render-logo.py model.glb (numpy, moderngl, Pillow)
# Buffer layout of the original Lyra logo. Keep in sync with the atlas reader.
import numpy as np,sys,struct,json
from pathlib import Path
f=open(sys.argv[1],'rb')
f.seek(12)
n=struct.unpack('<I',f.read(4))[0]
f.read(4)
d=json.loads(f.read(n))
f.read(8)
b=f.read()
def data(i,t):
 v=d['bufferViews'][i]
 return np.frombuffer(b,t,v['byteLength']//4,v['byteOffset']).reshape(-1,3)
p=data(3,'f')
p=(p-p.max(0)*.5)/8192
norm=data(4,'f')
idx=data(2,'I')
import moderngl as gl
from PIL import Image
ctx=gl.create_standalone_context()
ctx.enable(gl.DEPTH_TEST)
program=ctx.program(vertex_shader="""#version 330
in vec3 pos,normal;
out vec3 N,P,local;
uniform float angle;
void main(){
 float c=cos(angle),s=sin(angle);
 mat3 r=mat3(c,0,-s,0,1,0,s,0,c);
 N=r*normal;
 local=pos;
 P=r*pos;
 gl_Position=vec4(P.xy*.94,-P.z*.8,1.);
}
""",fragment_shader="""#version 330
in vec3 N,P,local;
out vec4 color;
float strip(float d,float w){return exp(-d*d/(w*w));}
void main(){
 vec3 n=normalize(N);
 vec3 r=reflect(normalize(vec3(P.xy*.44,-1.)),n);
 float x=r.x+.38*r.y;
 float grain=fract(sin(dot(floor(local*280.),vec3(12.9898,78.233,37.719)))*43758.5453)-.5;
 float edge=pow(1.-abs(n.z),3.);
 float v=.31+.17*r.y+.45*strip(x+.27,.39)+.33*strip(x-.45,.17)
 +.46*strip(x-.87,.085)+.57*strip(x+.82,.095)+.25*strip(r.y+.74,.16)
 +.22*edge+.18*grain;
 color=vec4(vec3(.95,.975,1.)*v+vec3(.015,.017,.021),1.);
}
""")
mesh=ctx.vertex_array(program,[(ctx.buffer(p.tobytes()),'3f','pos'),(ctx.buffer(norm.tobytes()),'3f','normal')],ctx.buffer(idx.tobytes()))
size=192
fb=ctx.simple_framebuffer((size*3,)*2,components=4)
fb.use()
out=Path(__file__).resolve().parents[1]/'public'
out.mkdir(exist_ok=True)
atlas=Image.new('RGBA',(size*12,size*10))
for i in range(120):
 fb.clear()
 program['angle'].value=float(i*np.pi/60-.11)
 mesh.render()
 im=Image.frombytes('RGBA',fb.size,fb.read(components=4)).transpose(Image.Transpose.FLIP_TOP_BOTTOM).resize((size,size),Image.Resampling.LANCZOS)
 assert im.getbbox() and im.getbbox()[0]>0
 if not i: im.save(out/'lyra-satin.webp',quality=94)
 atlas.paste(im,(size*(i%12),size*(i//12)))
atlas.save(out/'lyra-turn.webp',quality=86,method=5)

