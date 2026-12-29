/* Topographic background. Three.js draws a full-viewport relief in a fragment
   shader: the height field, the hillshade, and the contour lines are all
   computed per pixel, so the map has no mesh edges and the lines stay smooth.
   The drawing is one continuous neutral-grey map. A wide, faint vignette
   softens the corners without cutting the terrain into a column.
   If WebGL or the library is missing, the page stays the plain dark field. */
import * as THREE from './vendor/three.module.min.js';

const stillQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const VERT = `
void main(){
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform float uScale;

float hash(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p){
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for(int i = 0; i < 3; i++){
    v += a * noise(p);
    p = rot * p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float heightAt(vec2 p){
  vec2 warp = vec2(
    noise(p * 0.65 + vec2(uTime * 0.01, 0.0)),
    noise(p * 0.65 + vec2(4.2, 1.7) - uTime * 0.008)
  );
  vec2 q = p + (warp - 0.5) * 0.42;
  return fbm(q);
}

float contour(float h, float bands, float width){
  float scaled = h * bands;
  float fw = max(fwidth(scaled), 1e-4);
  float dist = abs(fract(scaled - 0.5) - 0.5) / fw;
  float line = 1.0 - smoothstep(0.0, width, dist);
  // On a steep face the isoline would otherwise flood into a blot.
  return line * (1.0 - smoothstep(0.55, 1.25, fw));
}

void main(){
  vec2 uv = gl_FragCoord.xy / uResolution;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5) * uScale;
  p += vec2(uTime * 0.024, uTime * 0.015);

  float h = heightAt(p);
  h = mix(h, smoothstep(0.16, 0.84, h), 0.45);
  vec3 normal = normalize(vec3(-dFdx(h) * 22.0, -dFdy(h) * 22.0, 0.85));
  float shade = clamp(dot(normal, normalize(vec3(-0.40, 0.55, 0.73))), 0.0, 1.0);

  float ground = mix(0.034, 0.102, h);
  ground *= mix(0.86, 1.10, shade);
  ground = clamp(ground, 0.031, 0.110);

  float line = contour(h, 15.0, 1.05);
  float index = contour(h, 3.0, 1.2);
  float ink = mix(ground, 0.212, line);
  ink = mix(ink, 0.333, index);

  vec2 corner = (uv - 0.5) * vec2(aspect > 1.0 ? 0.72 : 1.0, 1.0);
  float vignette = smoothstep(0.98, 0.28, length(corner));
  ink *= mix(0.94, 1.0, vignette);

  gl_FragColor = vec4(vec3(ink), 1.0);
}
`;

function start(){
  let renderer;
  try{
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'low-power',
    });
  }catch(err){
    return;
  }
  if(!renderer.getContext()) return;

  const canvas = renderer.domElement;
  canvas.className = 'contours';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    uResolution: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uScale: { value: 1.8 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));

  let renderScale = 1;
  let frameGap = 1000 / 30;
  let frozen = stillQuery.matches;
  let cssW = 1;
  let cssH = 1;

  function resize(){
    cssW = window.innerWidth;
    cssH = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1);
    const longEdge = Math.max(cssW, cssH);
    const cap = longEdge > 1400 ? 1400 / longEdge : 1;
    const scale = Math.min(dpr, cap) * renderScale;
    renderer.setPixelRatio(scale);
    renderer.setSize(cssW, cssH, false);
    uniforms.uResolution.value.set(cssW * scale, cssH * scale);
    // A narrow screen sees a smaller slice of the same map, so the terrain
    // is scaled up until several landforms fit across the phone.
    uniforms.uScale.value = cssW < 700 ? 2.7 : 1.85;
  }

  let frameId = 0;
  let running = false;
  let lastDraw = 0;
  let slowFrames = 0;
  const started = performance.now();

  function draw(now){
    uniforms.uTime.value = frozen ? 0 : (now - started) * 0.001;
    const t0 = performance.now();
    renderer.render(scene, camera);
    const cost = performance.now() - t0;
    lastDraw = now;
    if(frozen || cost <= 0) return;
    if(cost > 18) slowFrames += 1;
    else slowFrames = Math.max(0, slowFrames - 1);
    if(slowFrames < 8) return;
    slowFrames = 0;
    if(renderScale > 0.7){
      renderScale = 0.7;
      resize();
    }else if(frameGap < 1000 / 20){
      frameGap = 1000 / 20;
    }else{
      frozen = true;
      pause();
      draw(now);
    }
  }

  function loop(now){
    if(!running) return;
    frameId = requestAnimationFrame(loop);
    if(now - lastDraw < frameGap - 1) return;
    draw(now);
  }

  function play(){
    if(frozen || running || document.hidden) return;
    running = true;
    frameId = requestAnimationFrame(loop);
  }

  function pause(){
    running = false;
    if(frameId) cancelAnimationFrame(frameId);
    frameId = 0;
  }

  resize();
  draw(performance.now());
  window.addEventListener('resize', () => {
    resize();
    draw(performance.now());
  });
  document.addEventListener('visibilitychange', () => {
    if(document.hidden) pause();
    else if(frozen) draw(performance.now());
    else play();
  });
  stillQuery.addEventListener('change', () => {
    if(stillQuery.matches){
      frozen = true;
      pause();
      draw(performance.now());
    }
  });
  play();
}

try{
  start();
}catch(err){
  const canvas = document.querySelector('canvas.contours');
  if(canvas) canvas.remove();
}
