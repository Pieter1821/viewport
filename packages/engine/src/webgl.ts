/// <reference lib="dom" />
/**
 * WebGL layers: a 3D model from a .glb file, or a moving backdrop.
 *
 * `sceneRuntime` is used as it is by the editor and the landing page, and written into published
 * pages with `toString()`. It must therefore not refer to anything outside its own body.
 */

import type { Asset, Scene, ViewportDocument } from "./model";
import type { Op } from "./ops";

/** The asset a new 3D model layer shows until the designer brings their own. */
export const SAMPLE_MODEL = "sample-model";

export const modelAsset = (id: string, name: string, data: string): Asset => ({ id, name, mime: "model/gltf-binary", width: 1, height: 1, data });

/** What has to be added to a document before a part that shows the sample model can be. */
export function sampleOps(doc: Readonly<ViewportDocument>, scene: Scene | undefined): Op[] {
  return scene?.assetId === SAMPLE_MODEL && !doc.assets[SAMPLE_MODEL] ? [{ op: "putAsset", asset: modelAsset(SAMPLE_MODEL, "gem.glb", sampleModel()) }] : [];
}

export interface SceneView {
  /** Draw one picture, `time` seconds after the start. */
  draw(time: number): void;
  turn(yaw: number, pitch: number): void;
  set(next: Scene): void;
  lose(): void;
}

export function sceneRuntime() {
  const BACKDROPS = ["aurora", "waves", "grid", "orbs"];

  const bytesOf = (base64: string) => {
    const s = atob(base64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  };

  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255 || 0) as [number, number, number];

  // ---------- 4x4 matrices, column by column
  const mul = (a: number[], b: number[]) => {
    const o = new Array<number>(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    return o;
  };
  const local = (n: any) => {
    if (n.matrix) return n.matrix as number[];
    const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
    const [sx, sy, sz] = n.scale || [1, 1, 1];
    const [tx, ty, tz] = n.translation || [0, 0, 0];
    return [
      (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
      2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
      2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
      tx, ty, tz, 1,
    ];
  };

  // ---------- .glb
  const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const readGlb = (bytes: Uint8Array<ArrayBuffer>) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error("This is not a .glb file.");
    let at = 12;
    let json: any = null;
    let bin: Uint8Array<ArrayBuffer> = new Uint8Array(0);
    while (at + 8 <= bytes.byteLength) {
      const length = view.getUint32(at, true);
      const type = view.getUint32(at + 4, true);
      const chunk = bytes.subarray(at + 8, at + 8 + length);
      if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
      else if (type === 0x004e4942) bin = chunk;
      at += 8 + length;
    }
    if (!json) throw new Error("This .glb file has nothing in it.");
    if ((json.extensionsRequired || []).some((e: string) => /draco|meshopt/i.test(e))) throw new Error("This model is compressed. Export it without compression.");
    return { json, bin };
  };

  /** The numbers an accessor points at, packed tightly, as floats or as whole numbers. */
  const read = (json: any, bin: Uint8Array<ArrayBuffer>, index: number, whole: boolean) => {
    const a = json.accessors[index];
    const b = json.bufferViews[a.bufferView];
    const parts = SIZES[a.type]!;
    const width = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 || a.componentType === 5122 ? 2 : 1;
    const stride = b.byteStride || parts * width;
    const view = new DataView(bin.buffer, bin.byteOffset + (b.byteOffset || 0) + (a.byteOffset || 0));
    const out = whole ? new Uint32Array(a.count * parts) : new Float32Array(a.count * parts);
    const scale = a.normalized ? (width === 1 ? 255 : 65535) : 1;
    for (let i = 0; i < a.count; i++)
      for (let p = 0; p < parts; p++) {
        const o = i * stride + p * width;
        out[i * parts + p] = (a.componentType === 5126 ? view.getFloat32(o, true) : a.componentType === 5125 ? view.getUint32(o, true) : width === 2 ? view.getUint16(o, true) : view.getUint8(o)) / scale;
      }
    return out;
  };

  const program = (gl: WebGL2RenderingContext, vertex: string, fragment: string) => {
    const p = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, "#version 300 es\nprecision highp float;\n" + source);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  };

  const BACKDROP_VS = "void main(){gl_Position=vec4(vec2((gl_VertexID<<1&2),(gl_VertexID&2))*2.0-1.0,0,1);}";
  const BACKDROP_FS = `uniform vec2 size;uniform float time;uniform int kind;uniform vec3 one;uniform vec3 two;out vec4 colour;
float wave(vec2 p,float t){return sin(p.x*3.0+t)+sin(p.y*2.0-t*0.7)+sin((p.x+p.y)*2.5+t*0.5);}
void main(){vec2 uv=gl_FragCoord.xy/size;vec2 p=(gl_FragCoord.xy-0.5*size)/size.y;float t=time*0.5;vec3 c=two*0.12;
if(kind==0){for(float i=0.0;i<3.0;i++){float y=0.18*sin(p.x*2.2+t+i*2.1)+0.1*sin(p.x*5.0-t*1.3+i)+(i-1.0)*0.2;c+=mix(one,two,i/2.0)*0.55*exp(-abs(p.y-y)*7.0);}}
else if(kind==1){float v=wave(p*1.6+vec2(wave(p,t*0.6)*0.25),t);c=mix(two,one,0.5+0.5*sin(v*1.8));c*=0.55+0.45*smoothstep(-0.9,0.9,v*0.4);}
else if(kind==2){float h=-0.08;if(p.y<h){float z=0.35/(h-p.y);vec2 g=vec2(p.x*z,z+t*1.6);vec2 l=abs(fract(g*2.0)-0.5);float line=1.0-smoothstep(0.0,0.06*z,0.5-max(l.x,l.y));c+=one*line*exp(-z*0.35);}
else{float d=length(p-vec2(0.0,0.12));c+=mix(one,two,clamp((p.y-0.02)*3.5,0.0,1.0))*smoothstep(0.245,0.24,d)*step(0.35,fract(p.y*28.0)+(p.y-h)*3.0);c+=two*0.35*exp(-(p.y-h)*6.0);}}
else{for(float i=0.0;i<5.0;i++){vec2 o=vec2(sin(t*0.7+i*1.9)*0.6,cos(t*0.9+i*2.7)*0.34);c+=mix(one,two,i/4.0)*0.05/(0.03+dot(p-o,p-o))*0.55;}}
colour=vec4(c+(fract(sin(dot(uv,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0,1);}`;

  const MODEL_VS = `layout(location=0) in vec3 position;layout(location=1) in vec3 normal;layout(location=2) in vec2 uv;layout(location=3) in vec4 tint;out vec4 own;
uniform mat4 world;uniform mat4 projection;out vec3 n;out vec2 t;out vec3 at;
void main(){vec4 w=world*vec4(position,1);at=w.xyz;n=mat3(world)*normal;t=uv;own=tint;gl_Position=projection*w;}`;
  const MODEL_FS = `in vec3 n;in vec2 t;in vec3 at;uniform vec4 base;uniform float metal;uniform float rough;uniform vec3 glow;uniform sampler2D map;uniform bool mapped;in vec4 own;out vec4 colour;
void main(){vec4 b=base*own;if(mapped){vec4 s=texture(map,t);b*=vec4(pow(s.rgb,vec3(2.2)),s.a);}
if(b.a<0.05)discard;vec3 N=normalize(n);if(!gl_FrontFacing)N=-N;vec3 V=normalize(-at);vec3 R=reflect(-V,N);
vec3 sky=mix(vec3(0.16,0.14,0.13),vec3(0.75,0.8,0.9),N.y*0.5+0.5);
vec3 light=sky*0.7;float spec=0.0;float shine=mix(120.0,6.0,rough);
vec3 L=normalize(vec3(0.6,0.8,0.7));light+=max(dot(N,L),0.0)*vec3(1.1);spec+=pow(max(dot(R,L),0.0),shine);
vec3 K=normalize(vec3(-0.8,0.2,0.3));light+=max(dot(N,K),0.0)*vec3(0.3,0.35,0.5);spec+=pow(max(dot(R,K),0.0),shine)*0.5;
vec3 env=mix(vec3(0.08),vec3(1.0),smoothstep(-0.4,0.9,R.y))+0.6*exp(-abs(R.y-0.25)*14.0);
vec3 diffuse=b.rgb*light*(1.0-metal);vec3 mirror=mix(vec3(0.04),b.rgb,metal);
vec3 c=diffuse+mirror*(env*mix(0.9,0.35,rough)*(metal*0.85+0.15)+spec*(1.0-rough*0.7))+glow;
float edge=pow(1.0-clamp(dot(N,V),0.0,1.0),4.0);c+=(1.0-rough)*(edge*mix(b.rgb,vec3(1.0),0.5)*1.1+vec3(0.35)*smoothstep(0.82,0.98,dot(R,normalize(vec3(-0.4,0.6,0.7)))));
colour=vec4(pow(c/(c*0.25+1.0)*1.2,vec3(1.0/2.2)),b.a);}`;

  /** Set up a canvas for one layer. `data` is the model file in base64. */
  async function create(canvas: HTMLCanvasElement, scene: Scene, data?: string): Promise<SceneView> {
    const gl = canvas.getContext("webgl2", { antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("This browser cannot draw 3D.");
    let config = scene;
    let yaw = 0;
    let pitch = 0;
    const lose = () => gl.getExtension("WEBGL_lose_context")?.loseContext();

    if (config.kind === "backdrop") {
      const p = program(gl, BACKDROP_VS, BACKDROP_FS);
      const u = (name: string) => gl.getUniformLocation(p, name);
      return {
        draw(time) {
          const colors = config.colors || ["#509DFC", "#B44CFF"];
          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.useProgram(p);
          gl.uniform2f(u("size"), canvas.width, canvas.height);
          gl.uniform1f(u("time"), time + 6);
          gl.uniform1i(u("kind"), Math.max(0, BACKDROPS.indexOf(config.preset || "aurora")));
          gl.uniform3fv(u("one"), rgb(colors[0]));
          gl.uniform3fv(u("two"), rgb(colors[1]));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        },
        turn() {},
        set(next) {
          config = next;
        },
        lose,
      };
    }

    if (!data) throw new Error("Choose a .glb file for this layer.");
    const { json, bin } = readGlb(bytesOf(data));

    const textures: (WebGLTexture | null)[] = await Promise.all(
      (json.textures || []).map(async (t: any) => {
        const image = json.images?.[t.source];
        if (image?.bufferView === undefined) return null;
        const v = json.bufferViews[image.bufferView];
        const picture = await createImageBitmap(new Blob([bin.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)], { type: image.mimeType }));
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
        gl.generateMipmap(gl.TEXTURE_2D);
        return texture;
      }),
    );

    const draws: { vao: WebGLVertexArrayObject; count: number; world: number[]; material: any }[] = [];
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    const visit = (index: number, parent: number[], depth: number) => {
      const node = json.nodes[index];
      if (!node || depth > 32) return;
      const world = mul(parent, local(node));
      for (const primitive of json.meshes?.[node.mesh]?.primitives || []) {
        if ((primitive.mode ?? 4) !== 4 || primitive.attributes.POSITION === undefined) continue;
        const position = read(json, bin, primitive.attributes.POSITION, false) as Float32Array;
        const indices = primitive.indices !== undefined ? (read(json, bin, primitive.indices, true) as Uint32Array) : Uint32Array.from({ length: position.length / 3 }, (_, i) => i);
        let normal: Float32Array;
        if (primitive.attributes.NORMAL !== undefined) normal = read(json, bin, primitive.attributes.NORMAL, false) as Float32Array;
        else {
          normal = new Float32Array(position.length);
          for (let i = 0; i < indices.length; i += 3) {
            const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
            const u = [0, 1, 2].map((k) => position[b + k]! - position[a + k]!);
            const v = [0, 1, 2].map((k) => position[c + k]! - position[a + k]!);
            const f = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
            for (const at of [a, b, c]) for (let k = 0; k < 3; k++) normal[at + k]! += f[k]!;
          }
        }
        for (let i = 0; i < position.length; i += 3)
          for (let k = 0; k < 3; k++) {
            const v = world[k]! * position[i]! + world[4 + k]! * position[i + 1]! + world[8 + k]! * position[i + 2]! + world[12 + k]!;
            low[k] = Math.min(low[k]!, v);
            high[k] = Math.max(high[k]!, v);
          }
        const tint = primitive.attributes.COLOR_0;
        const vao = gl.createVertexArray()!;
        gl.bindVertexArray(vao);
        const attribute = (location: number, size: number, values: Float32Array) => {
          gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
          gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
        };
        attribute(0, 3, position);
        attribute(1, 3, normal);
        if (primitive.attributes.TEXCOORD_0 !== undefined) attribute(2, 2, read(json, bin, primitive.attributes.TEXCOORD_0, false) as Float32Array);
        if (tint !== undefined) attribute(3, SIZES[json.accessors[tint].type]!, read(json, bin, tint, false) as Float32Array);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        draws.push({ vao, count: indices.length, world, material: json.materials?.[primitive.material] || {} });
      }
      for (const child of node.children || []) visit(child, world, depth + 1);
    };
    for (const root of json.scenes?.[json.scene || 0]?.nodes || []) visit(root, local({}), 0);
    if (!draws.length) throw new Error("This model has no shapes to show.");

    const p = program(gl, MODEL_VS, MODEL_FS);
    const u = (name: string) => gl.getUniformLocation(p, name);
    const centre = low.map((v, k) => (v + high[k]!) / 2);
    const radius = Math.hypot(...high.map((v, k) => v - low[k]!)) / 2 || 1;

    return {
      draw(time) {
        const a = (((config.yaw || 0) + yaw) * Math.PI) / 180 + (config.spin ? time * 0.5 : 0);
        const b = (Math.max(-80, Math.min(80, (config.pitch ?? 15) + pitch)) * Math.PI) / 180;
        const aspect = canvas.width / Math.max(1, canvas.height);
        const f = 1 / Math.tan(0.3);
        const distance = (radius / Math.sin(0.3)) * (aspect < 1 ? 1 / aspect : 1) * 0.95;
        const near = Math.max(distance - radius * 2, radius / 100);
        const far = distance + radius * 2;
        const projection = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
        const turnY = [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
        const turnX = [1, 0, 0, 0, 0, Math.cos(b), Math.sin(b), 0, 0, -Math.sin(b), Math.cos(b), 0, 0, 0, -distance, 1];
        const view = mul(turnX, mul(turnY, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -centre[0]!, -centre[1]!, -centre[2]!, 1]));
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.useProgram(p);
        gl.uniformMatrix4fv(u("projection"), false, projection);
        for (const d of draws) {
          const m = d.material.pbrMetallicRoughness || {};
          const map = m.baseColorTexture ? textures[m.baseColorTexture.index] : null;
          gl.uniformMatrix4fv(u("world"), false, mul(view, d.world));
          gl.uniform4fv(u("base"), m.baseColorFactor || [1, 1, 1, 1]);
          gl.uniform1f(u("metal"), m.metallicFactor ?? 1);
          gl.uniform1f(u("rough"), m.roughnessFactor ?? 1);
          gl.uniform3fv(u("glow"), d.material.emissiveFactor || [0, 0, 0]);
          gl.uniform1i(u("mapped"), map ? 1 : 0);
          if (map) gl.bindTexture(gl.TEXTURE_2D, map);
          // Where a shape has no colours of its own, its material's colour is used as it is.
          gl.vertexAttrib4f(3, 1, 1, 1, 1);
          gl.bindVertexArray(d.vao);
          gl.drawElements(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, 0);
        }
      },
      turn(dx, dy) {
        yaw += dx;
        pitch += dy;
      },
      set(next) {
        config = next;
      },
      lose,
    };
  }

  /** Run a layer on a page: draw it while it is in sight, and let a model be turned by dragging. */
  async function live(canvas: HTMLCanvasElement, scene: Scene, data?: string, moving?: () => boolean): Promise<SceneView> {
    const view = await create(canvas, scene, data);
    const less = matchMedia("(prefers-reduced-motion: reduce)");
    const runs = moving || (() => !less.matches);
    let seen = false;
    let frame = 0;
    let time = 0;
    let before = 0;
    const size = () => {
      const scale = Math.min(2, devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * scale);
      const h = Math.round(canvas.clientHeight * scale);
      if (w && h && (canvas.width !== w || canvas.height !== h)) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    const tick = (now: number) => {
      frame = 0;
      if (runs() && before) time += Math.min(0.1, (now - before) / 1000);
      before = now;
      size();
      view.draw(time);
      // Something that holds still is drawn once.
      if (seen && runs() && (scene.kind === "backdrop" || scene.spin)) frame = requestAnimationFrame(tick);
      else before = 0;
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    new IntersectionObserver(([entry]) => {
      seen = entry!.isIntersecting;
      if (seen) wake();
    }).observe(canvas);
    new ResizeObserver(wake).observe(canvas);

    if (scene.kind === "model") {
      // Sideways drags turn the model; up and down still scrolls the page on a phone.
      canvas.style.touchAction = "pan-y";
      canvas.style.cursor = "grab";
      canvas.tabIndex = 0;
      canvas.setAttribute("aria-label", "3D model. Drag or use the arrow keys to turn it.");
      const turn = (dx: number, dy: number) => {
        view.turn(dx, dy);
        wake();
      };
      canvas.addEventListener("pointerdown", (e) => {
        canvas.setPointerCapture(e.pointerId);
        let { clientX: x, clientY: y } = e;
        const move = (m: PointerEvent) => {
          turn((m.clientX - x) * 0.5, (m.clientY - y) * 0.3);
          x = m.clientX;
          y = m.clientY;
        };
        const stop = () => {
          canvas.removeEventListener("pointermove", move);
          canvas.removeEventListener("pointerup", stop);
          canvas.removeEventListener("pointercancel", stop);
        };
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", stop);
        canvas.addEventListener("pointercancel", stop);
      });
      canvas.addEventListener("keydown", (e) => {
        const step = ({ ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] } as Record<string, number[]>)[e.key];
        if (!step) return;
        e.preventDefault();
        turn(step[0]!, step[1]!);
      });
    }
    return {
      ...view,
      set(next) {
        scene = next;
        view.set(next);
        wake();
      },
    };
  }

  return { create, live, BACKDROPS };
}

/** Triangles with a colour at each corner, as sRGB from 0 to 1. */
export interface Mesh {
  position: number[];
  normal: number[];
  color: number[];
}

/** Meshes written as a .glb file in base64, all in one glossy material. */
export function toGlb(mesh: Mesh, metal = 0.35, rough = 0.18): string {
  const count = mesh.position.length / 3;
  const linear = mesh.color.map((c) => c ** 2.2);
  const parts = [mesh.position, mesh.normal, linear].map((v) => new Uint8Array(new Float32Array(v).buffer));
  const bin = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  const views = parts.map((p) => {
    bin.set(p, offset);
    const view = { buffer: 0, byteOffset: offset, byteLength: p.length };
    offset += p.length;
    return view;
  });
  const bound = (pick: (...v: number[]) => number) => [0, 1, 2].map((k) => Math.fround(pick(...mesh.position.filter((_, i) => i % 3 === k))));
  const json = {
    asset: { version: "2.0", generator: "Viewport" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: metal, roughnessFactor: rough } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: views,
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: "VEC3", min: bound(Math.min), max: bound(Math.max) },
      { bufferView: 1, componentType: 5126, count, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count, type: "VEC3" },
    ],
  };
  let text = JSON.stringify(json);
  while (text.length % 4) text += " ";
  const head = new TextEncoder().encode(text);
  const file = new Uint8Array(12 + 8 + head.length + 8 + bin.length);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, head.length, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  file.set(head, 20);
  view.setUint32(20 + head.length, bin.length, true);
  view.setUint32(24 + head.length, 0x004e4942, true);
  file.set(bin, 28 + head.length);
  let binary = "";
  for (let i = 0; i < file.length; i += 0x8000) binary += String.fromCharCode(...file.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** A cut gem, made here so that the sample needs no one's licence. */
export function sampleModel(): string {
  const sides = 10;
  const ring = (radius: number, y: number, turn = 0) => Array.from({ length: sides }, (_, i) => {
    const a = ((i + turn) / sides) * Math.PI * 2;
    return [radius * Math.cos(a), y, -radius * Math.sin(a)];
  });
  const table = ring(0.62, 0.62);
  const crown = ring(1, 0.3, 0.5);
  const girdle = ring(1, 0.16, 0.5);
  const faces: number[][][] = [];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    faces.push([[0, 0.62, 0], table[i]!, table[j]!]);
    faces.push([table[i]!, crown[i]!, table[j]!], [table[j]!, crown[i]!, crown[j]!]);
    faces.push([crown[i]!, girdle[i]!, crown[j]!], [crown[j]!, girdle[i]!, girdle[j]!]);
    faces.push([girdle[i]!, [0, -1, 0], girdle[j]!]);
  }
  const mesh: Mesh = { position: [], normal: [], color: [] };
  for (const [a, b, c] of faces as [number[], number[], number[]][]) {
    const u = b.map((v, k) => v - a[k]!);
    const v = c.map((w, k) => w - a[k]!);
    const f = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const length = Math.hypot(...f);
    for (const p of [a, b, c]) {
      // Violet at the top, through blue, to cyan at the point.
      const t = (p[1]! + 1) / 1.62;
      mesh.position.push(...p);
      mesh.normal.push(...f.map((x) => x / length));
      mesh.color.push(t < 0.5 ? 0.05 : 0.05 + (t - 0.5) * 1.3, t < 0.5 ? 0.8 - t * 0.9 : 0.35, 1);
    }
  }
  return toGlb(mesh, 0.55, 0.12);
}
