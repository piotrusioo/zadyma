import { useEffect, useRef } from "react";

// Symulacja płynu na karcie graficznej (metoda „stable fluids”). Mysz popycha dym, a dym sam się zawija.
const vertex = `#version 300 es
in vec2 p;out vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
const head = `#version 300 es
precision highp float;precision highp sampler2D;in vec2 uv;out vec4 o;uniform vec2 px;`;

const shaders = {
  /** Dolewa plamę: do prędkości albo do rzadkości dymu. */
  splat: `uniform sampler2D a;uniform vec2 at;uniform vec3 add;uniform float r,ratio;
void main(){vec2 d=uv-at;d.x*=ratio;o=vec4(texture(a,uv).xyz+exp(-dot(d,d)/r)*add,1.);}`,
  /** Przesuwa to, co niesie prąd, i powoli wygasza. */
  move: `uniform sampler2D a,v;uniform float dt,fade;
void main(){o=vec4(texture(a,uv-dt*texture(v,uv).xy*px).xyz/(1.+fade*dt),1.);}`,
  curl: `uniform sampler2D v;
void main(){float l=texture(v,uv-vec2(px.x,0)).y,r=texture(v,uv+vec2(px.x,0)).y,b=texture(v,uv-vec2(0,px.y)).x,t=texture(v,uv+vec2(0,px.y)).x;o=vec4(.5*(r-l-t+b));}`,
  swirl: `uniform sampler2D v,c;uniform float dt;
void main(){float l=texture(c,uv-vec2(px.x,0)).x,r=texture(c,uv+vec2(px.x,0)).x,b=texture(c,uv-vec2(0,px.y)).x,t=texture(c,uv+vec2(0,px.y)).x,m=texture(c,uv).x;
vec2 f=.5*vec2(abs(t)-abs(b),abs(r)-abs(l));f/=length(f)+1e-4;f*=24.*m*vec2(1,-1);o=vec4(clamp(texture(v,uv).xy+f*dt,-900.,900.),0.,1.);}`,
  div: `uniform sampler2D v;
void main(){float l=texture(v,uv-vec2(px.x,0)).x,r=texture(v,uv+vec2(px.x,0)).x,b=texture(v,uv-vec2(0,px.y)).y,t=texture(v,uv+vec2(0,px.y)).y;o=vec4(.5*(r-l+t-b));}`,
  press: `uniform sampler2D a,d;
void main(){float l=texture(a,uv-vec2(px.x,0)).x,r=texture(a,uv+vec2(px.x,0)).x,b=texture(a,uv-vec2(0,px.y)).x,t=texture(a,uv+vec2(0,px.y)).x;o=vec4((l+r+b+t-texture(d,uv).x)*.25);}`,
  settle: `uniform sampler2D v,a;
void main(){float l=texture(a,uv-vec2(px.x,0)).x,r=texture(a,uv+vec2(px.x,0)).x,b=texture(a,uv-vec2(0,px.y)).x,t=texture(a,uv+vec2(0,px.y)).x;o=vec4(texture(v,uv).xy-.5*vec2(r-l,t-b),0.,1.);}`,
  /** Obraz: dym oświetlony z prawej góry, za nim miasteczko. `inside` przechodzi od startu do wnętrza aplikacji. */
  show: `uniform sampler2D a,v,scene;uniform float time,inside,has,ratio,photo;uniform vec2 mouse;uniform vec3 tint;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,k=.5;for(int i=0;i<5;i++){s+=k*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;k*=.5;}return s;}
void main(){
 vec3 dye=texture(a,uv).xyz;vec2 vel=texture(v,uv).xy;
 vec2 q=vec2(uv.x*ratio,uv.y);float t=time*.045;
 vec2 bend=vel*.00022;
 vec2 w=vec2(fbm(q*2.+t-bend),fbm(q*2.-t+7.-bend));
 vec2 s=q*2.5+w*1.8+vec2(-t,t*.3)-bend;
 float n=fbm(s),lit=n-fbm(s+vec2(.11,.14));
 vec3 night=vec3(.043,.106,.125);
 vec2 cover=ratio>photo?vec2(1.,photo/ratio):vec2(ratio/photo,1.);
 vec2 look=(uv-.5)*cover*.95+.5+(mouse-.5)*vec2(-.018,.012)*(1.-inside);
 vec3 town=has>.5?texture(scene,vec2(look.x,1.-look.y)).rgb:mix(vec3(.62,.40,.22),vec3(.93,.72,.44),uv.y);
 // Kula dymu jak po granacie: stoi na placu, a po bokach widać mapę.
 vec2 ball=(uv-vec2(.5,.52))*vec2(ratio,1.18);
 float side=smoothstep(.74,.40,length(ball)+(n-.5)*.62);
 float open=clamp(dye.x*1.25,0.,1.);
 float body=side*smoothstep(.02,.40,n+.24)*(1.-open);
 vec3 smoke=mix(vec3(.47,.46,.44),vec3(.93,.90,.84),clamp(.46+lit*2.4+(uv.y-.4)*.55,0.,1.));
 vec3 start=mix(town,smoke,body*.97);
 start+=vec3(1.,.72,.36)*dye.y*.22*side;
 // Wnętrze: ten sam dym, ale nocą, żeby litery były czytelne.
 float glow=exp(-dot((uv-vec2(1.02,1.05))*vec2(ratio,1.),(uv-vec2(1.02,1.05))*vec2(ratio,1.))*1.5);
 float hand=exp(-dot((uv-mouse)*vec2(ratio,1.),(uv-mouse)*vec2(ratio,1.))*9.);
 float veil=smoothstep(.34,.78,n);
 vec3 room=night*(.72+.5*veil)+vec3(.035,.075,.08)*lit*2.2;
 room=mix(room,room*vec3(1.1,.72,.7),glow*.6*step(tint.b,tint.r));
 room+=tint*(glow*(.08+.20*veil+lit*.35)+hand*(.02+.07*veil));
 room+=mix(vec3(.20,.42,.44),tint,.55)*dye.y*(.12+.32*n);
 vec3 c=mix(start,room,smoothstep(0.,1.,inside));
 o=vec4(c+(hash(gl_FragCoord.xy)-.5)*.018,1.);
}`,
};
type Shader = keyof typeof shaders;
type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
type Pair = { read: Target; write: Target };

let puff: ((x: number, y: number, power: number) => void) | undefined;
/** Podmuch w miejscu na ekranie (w pikselach okna). Bez grafiki nic nie robi. */
export const blow = (x: number, y: number, power = 1) => puff?.(x, y, power);

/** Światło w kolorze, który na chwilę wygrywa z kolorem zakładki. Bez koloru wraca poprzednie. */
let spot: string | undefined;
export function shine(hex?: string) { spot = hex; stir?.(); }
let stir: (() => void) | undefined;

function setup(el: HTMLCanvasElement) {
  const gl = el.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl?.getExtension("EXT_color_buffer_float") && !gl?.getExtension("EXT_color_buffer_half_float")) return;
  gl.getExtension("OES_texture_float_linear");
  const g = gl;
  const compile = (type: number, source: string) => {
    const s = g.createShader(type)!;
    g.shaderSource(s, source);
    g.compileShader(s);
    return s;
  };
  const vs = compile(g.VERTEX_SHADER, vertex);
  const programs = {} as Record<Shader, { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> }>;
  for (const name of Object.keys(shaders) as Shader[]) {
    const program = g.createProgram()!;
    g.attachShader(program, vs);
    g.attachShader(program, compile(g.FRAGMENT_SHADER, head + shaders[name]));
    g.bindAttribLocation(program, 0, "p");
    g.linkProgram(program);
    if (!g.getProgramParameter(program, g.LINK_STATUS)) {
      if (!g.isContextLost()) console.error("Dym:", name, g.getProgramInfoLog(program));
      return;
    }
    const at: Record<string, WebGLUniformLocation | null> = {};
    for (let i = 0; i < g.getProgramParameter(program, g.ACTIVE_UNIFORMS); i++) {
      const u = g.getActiveUniform(program, i)!.name;
      at[u] = g.getUniformLocation(program, u);
    }
    programs[name] = { program, at };
  }
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);

  const target = (w: number, h: number): Target => {
    const tex = g.createTexture()!, fbo = g.createFramebuffer()!;
    g.bindTexture(g.TEXTURE_2D, tex);
    for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR);
    for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, w, h, 0, g.RGBA, g.HALF_FLOAT, null);
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
    g.viewport(0, 0, w, h);
    g.clearColor(0, 0, 0, 1);
    g.clear(g.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h };
  };
  const pair = (w: number, h: number): Pair => ({ read: target(w, h), write: target(w, h) });
  const flow = pair(192, 120), dye = pair(480, 300), pressure = pair(192, 120), curl = target(192, 120), div = target(192, 120);

  const scene = g.createTexture()!;
  g.bindTexture(g.TEXTURE_2D, scene);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([200, 150, 90, 255]));
  const photo = { has: 0, ratio: 16 / 9 };
  const picture = new Image();
  picture.onload = () => {
    g.bindTexture(g.TEXTURE_2D, scene);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, picture);
    for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    photo.has = 1;
    photo.ratio = picture.naturalWidth / picture.naturalHeight;
  };
  picture.src = "/start.webp";

  type Value = number | number[] | Target | WebGLTexture;
  const run = (name: Shader, out: Target | Pair | null, values: Record<string, Value>) => {
    const { program, at } = programs[name];
    const to = out && "write" in out ? out.write : (out as Target | null);
    g.useProgram(program);
    g.bindFramebuffer(g.FRAMEBUFFER, to?.fbo ?? null);
    g.viewport(0, 0, to?.w ?? el.width, to?.h ?? el.height);
    let unit = 0;
    for (const [k, v] of Object.entries(values)) {
      const loc = at[k];
      if (!loc) continue;
      if (typeof v === "number") g.uniform1f(loc, v);
      else if (Array.isArray(v)) v.length === 2 ? g.uniform2fv(loc, v) : g.uniform3fv(loc, v);
      else {
        g.activeTexture(g.TEXTURE0 + unit);
        g.bindTexture(g.TEXTURE_2D, "tex" in v ? v.tex : v);
        g.uniform1i(loc, unit++);
      }
    }
    g.drawArrays(g.TRIANGLES, 0, 3);
    if (out && "write" in out) [out.read, out.write] = [out.write, out.read];
  };
  const px = [1 / 192, 1 / 120], dyePx = [1 / 192, 1 / 120];

  return {
    gl: g,
    splat(x: number, y: number, dx: number, dy: number, size: number, clear: number, light: number) {
      const ratio = el.width / el.height;
      run("splat", flow, { a: flow.read, at: [x, y], add: [dx, dy, 0], r: size, ratio });
      run("splat", dye, { a: dye.read, at: [x, y], add: [clear, light, 0], r: size, ratio });
    },
    step(dt: number) {
      run("curl", curl, { v: flow.read, px });
      run("swirl", flow, { v: flow.read, c: curl, px, dt });
      run("div", div, { v: flow.read, px });
      for (let i = 0; i < 14; i++) run("press", pressure, { a: pressure.read, d: div, px });
      run("settle", flow, { v: flow.read, a: pressure.read, px });
      run("move", flow, { a: flow.read, v: flow.read, px, dt, fade: 0.55 });
      run("move", dye, { a: dye.read, v: flow.read, px: dyePx, dt, fade: 0.7 });
    },
    show(time: number, inside: number, mouse: number[], tint: number[]) {
      run("show", null, { a: dye.read, v: flow.read, scene, time, inside, mouse, tint, has: photo.has, photo: photo.ratio, ratio: el.width / el.height });
    },
  };
}

/** Żywy dym pod całą aplikacją. Stoi, gdy okno nie jest aktywne, żeby nie zabierać klatek w CS2. */
export default function Smoke({ inside, tint }: { inside: boolean; tint: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const want = useRef({ inside, tint });
  want.current = { inside, tint };
  const wake = useRef(() => {});
  useEffect(() => wake.current(), [inside, tint]);

  useEffect(() => {
    const el = canvas.current!;
    let sim = setup(el);
    if (!sim) return; // zostaje tło z CSS
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mouse = [0.7, 0.55], soft = [0.7, 0.55], tintNow = [0.94, 0.48, 0.27];
    let frame = 0, last = 0, time = 20, deep = want.current.inside ? 1 : 0, active = performance.now(), moved: { x: number; y: number } | undefined;

    const colour = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const draw = (now: number) => {
      frame = 0;
      const { inside: goal, tint: hex } = want.current;
      const changing = goal ? deep < 1 : deep > 0;
      // Po chwili bez ruchu dym zastyga, więc bezczynna aplikacja nic nie liczy.
      if (!changing && last && (!document.hasFocus() || document.hidden || now - active > (goal ? 9000 : 60000))) { last = 0; return; }
      frame = requestAnimationFrame(draw);
      // Do około 140 klatek: płynnie na szybkim monitorze, a karta się nie męczy.
      if (last && now - last < 6.5) return;
      const dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016);
      last = now;
      // Mapa na starcie musi być ostre, sam dym we wnętrzu już nie.
      const part = goal && deep >= 1 ? 2 : 1, w = Math.ceil(el.clientWidth / part), h = Math.ceil(el.clientHeight / part);
      if (!w || !h || !sim) return;
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      if (!still) time += dt;
      deep = goal ? Math.min(1, deep + (still ? 1 : dt / 1.3)) : Math.max(0, deep - dt / 1.3);
      const aim = colour(spot ?? hex);
      for (let i = 0; i < 3; i++) tintNow[i] += (aim[i] - tintNow[i]) * Math.min(1, dt * 3);
      for (let i = 0; i < 2; i++) soft[i] += (mouse[i] - soft[i]) * Math.min(1, dt * 6);
      if (!still) sim.step(dt);
      sim.show(time, deep, soft, tintNow);
    };
    const start = () => { active = performance.now(); if (!frame) { frame = requestAnimationFrame(draw); } };
    wake.current = start;
    stir = start;

    const move = (e: PointerEvent) => {
      const x = e.clientX / innerWidth, y = 1 - e.clientY / innerHeight;
      if (moved && !still && sim) {
        const dx = x - moved.x, dy = y - moved.y, far = Math.min(1, Math.hypot(dx, dy) * 9), start = want.current.inside ? 0 : 1;
        sim.splat(x, y, dx * 5200, dy * 5200, start ? 0.0075 : 0.0016, start * far * 0.8, far * (start ? 0.12 : 0.22));
      }
      moved = { x, y };
      mouse[0] = x; mouse[1] = y;
      start();
    };
    puff = (cx, cy, power) => {
      if (!sim || still) return;
      const x = cx / innerWidth, y = 1 - cy / innerHeight;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, r = 0.02;
        sim.splat(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.5, Math.cos(a) * 520 * power, Math.sin(a) * 520 * power, 0.0018 * power, want.current.inside ? 0 : 0.5, 0.16);
      }
      start();
    };
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(frame); frame = 0; sim = undefined; };
    const back = () => { sim = setup(el); start(); };
    addEventListener("pointermove", move);
    addEventListener("focus", start);
    addEventListener("resize", start);
    el.addEventListener("webglcontextlost", lost);
    el.addEventListener("webglcontextrestored", back);
    start();
    // Zdjęcie w tle doczytuje się chwilę później.
    const late = setTimeout(start, 700);
    return () => {
      clearTimeout(late);
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", move);
      removeEventListener("focus", start);
      removeEventListener("resize", start);
      el.removeEventListener("webglcontextlost", lost);
      el.removeEventListener("webglcontextrestored", back);
      puff = undefined;
      stir = undefined;
    };
  }, []);

  return <canvas ref={canvas} className="smoke-scene" aria-hidden="true" />;
}
