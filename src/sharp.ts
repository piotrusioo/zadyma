/** Powiększa mapkę z gry (1024 px) i wyostrza krawędzie, żeby po przybliżeniu nie była rozmazana. Liczy to karta, raz na mapę. */
const vertex = `#version 300 es
in vec2 p;out vec2 uv;void main(){uv=p*.5+.5;uv.y=1.-uv.y;gl_Position=vec4(p,0.,1.);}`;
const fragment = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a;uniform vec2 size;
// Gładkie powiększenie (Catmull-Rom).
vec4 at(vec2 p){
 vec2 c=floor(p-.5)+.5,f=p-c;
 vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);
 vec2 w=w1+w2,m=(c+w2/w)/size,l=(c-1.)/size,r=(c+2.)/size;
 vec4 s=texture(a,vec2(m.x,l.y))*w.x*w0.y+texture(a,vec2(l.x,m.y))*w0.x*w.y+texture(a,m)*w.x*w.y+texture(a,vec2(r.x,m.y))*w3.x*w.y+texture(a,vec2(m.x,r.y))*w.x*w3.y;
 return s/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y);}
float tone(vec2 p){vec4 c=texture(a,p/size);return dot(c.rgb,vec3(.6,.8,.6))+c.a*.8;}
float edge(vec2 p){const float e=.7;return length(vec2(tone(p+vec2(e,0))-tone(p-vec2(e,0)),tone(p+vec2(0,e))-tone(p-vec2(0,e))));}
void main(){
 vec2 p=uv*size;
 // Punkt przy krawędzi bierze kolor trochę dalej od niej, więc przejście robi się wąskie.
 for(int i=0;i<3;i++){const float e=.6;vec2 g=vec2(edge(p+vec2(e,0))-edge(p-vec2(e,0)),edge(p+vec2(0,e))-edge(p-vec2(0,e)));p-=g*min(1.6,.42/(length(g)+1e-4));}
 vec4 c=clamp(at(p),0.,1.);o=vec4(min(c.rgb,c.a),c.a);
}`;

let kit: { canvas: OffscreenCanvas; gl: WebGL2RenderingContext; size: WebGLUniformLocation | null } | undefined;
/** Jeden rysownik na całą aplikację, bo przeglądarka pozwala tylko na kilkanaście naraz. */
function setup() {
  if (kit && !kit.gl.isContextLost()) return kit;
  const canvas = new OffscreenCanvas(1, 1);
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error("Mapa:", gl.getProgramInfoLog(program)); return; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  return (kit = { canvas, gl, size: gl.getUniformLocation(program, "size") });
}

export function sharpen(image: ImageBitmap, by: number): ImageBitmap | undefined {
  const k = setup();
  if (!k) return;
  const { canvas, gl, size } = k;
  canvas.width = image.width * by;
  canvas.height = image.height * by;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.uniform2f(size, image.width, image.height);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas.transferToImageBitmap();
}
