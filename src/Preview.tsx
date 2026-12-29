import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Clip, EFFECTS, TextItem, clipAt } from './model';
import { getAsset, useAssets } from './media';
import {
  checkpoint, clock, getState, onTick, pause, preview, select, useStore,
} from './store';

const vertexShader = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Four procedural "shots", joined by an ordered-dither wipe.
const fragmentShader = `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime, uPrevTime, uMix;
  uniform int uScene, uPrev, uFx;
  uniform sampler2D uTex;
  uniform bool uMedia;
  uniform vec2 uFit;
  uniform float uLocal, uDur;

  float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
  float bayer8(vec2 a) { return bayer2(0.25 * a) * 0.0625 + bayer2(0.5 * a) * 0.25 + bayer2(a); }

  vec3 shot(int id, vec2 uv, float t) {
    vec2 p = (uv - 0.5) * vec2(16.0 / 9.0, 1.0);
    if (id == 0) {
      vec3 col = mix(vec3(1.0, 0.55, 0.3), vec3(0.16, 0.08, 0.25), uv.y);
      float sun = smoothstep(0.205, 0.2, length(p - vec2(0.0, 0.08 - t * 0.012)));
      col = mix(col, vec3(1.0, 0.88, 0.55), sun);
      float hill = 0.3 + 0.07 * sin(p.x * 3.0 + t * 0.15) + 0.03 * sin(p.x * 8.0 - t * 0.2);
      return mix(col, vec3(0.1, 0.04, 0.1), step(uv.y, hill));
    }
    if (id == 1) {
      vec3 col = mix(vec3(0.75, 0.93, 0.86), vec3(0.2, 0.55, 0.65), uv.y);
      for (int i = 0; i < 4; i++) {
        float f = float(i);
        float y = 0.6 - f * 0.14 + 0.035 * sin(p.x * (4.0 + f) + t * (1.0 + f * 0.4) + f * 2.0);
        col = mix(col, vec3(0.04, 0.38, 0.42) * (1.0 - f * 0.2), step(uv.y, y));
      }
      return col;
    }
    if (id == 2) {
      vec3 col = mix(vec3(0.2, 0.08, 0.36), vec3(0.02, 0.02, 0.08), uv.y);
      if (uv.y < 0.45) {
        float d = 0.45 - uv.y;
        vec2 g = vec2(p.x / (d + 0.03), 0.6 / (d + 0.03) + t * 1.5);
        vec2 l = smoothstep(0.42, 0.5, abs(fract(g) - 0.5));
        col += vec3(0.55, 0.4, 1.0) * max(l.x, l.y) * smoothstep(0.0, 0.25, d);
      } else {
        float x = floor(p.x * 14.0);
        float h = 0.45 + 0.28 * fract(sin(x * 91.7) * 437.5);
        float win = step(0.6, fract(uv.y * 30.0)) * step(0.55, fract(p.x * 56.0));
        float lit = step(0.6, fract(sin(x * 7.0 + floor(uv.y * 30.0) * 13.0 + floor(t)) * 991.0));
        if (uv.y < h) col = vec3(0.04, 0.03, 0.1) + vec3(1.0, 0.75, 0.4) * win * lit;
      }
      return col;
    }
    float r = length(p);
    float ring = smoothstep(0.35, 0.5, abs(fract(r * 6.0 - t * 0.7) - 0.5));
    float sweep = 0.5 + 0.5 * cos(atan(p.y, p.x) - t * 2.0);
    return mix(vec3(0.09, 0.08, 0.07), vec3(0.95, 0.78, 0.25), ring * sweep);
  }

  float hash(float n) { return fract(sin(n) * 43758.5453); }

  vec3 base(vec2 uv) {
    if (!uMedia) return shot(uScene, uv, uTime);
    vec2 m = (uv - 0.5) * uFit + 0.5;
    if (m.x < 0.0 || m.x > 1.0 || m.y < 0.0 || m.y > 1.0) return vec3(0.0);
    return texture2D(uTex, m).rgb;
  }

  // uFx follows the order of EFFECTS in model.ts.
  void main() {
    vec2 uv = vUv;
    if (uFx == 5) uv = (uv - 0.5) * (1.0 - 0.18 * uLocal / uDur) + 0.5;
    if (uFx == 4) {
      float row = floor(uv.y * 24.0);
      float kick = step(0.8, hash(row + floor(uTime * 12.0)));
      uv.x += kick * (hash(row * 3.1 + floor(uTime * 12.0)) - 0.5) * 0.12;
    }
    vec3 col = base(uv);
    if (uFx == 4) {
      col.r = base(uv + vec2(0.008, 0.0)).r;
      col.b = base(uv - vec2(0.008, 0.0)).b;
    }
    if (uMix < 1.0 && step(bayer8(gl_FragCoord.xy / 4.0), uMix) == 0.0) {
      col = shot(uPrev, vUv, uPrevTime);
    }
    float grey = dot(col, vec3(0.299, 0.587, 0.114));
    if (uFx == 1) col = vec3(grey);
    if (uFx == 2) col = col * vec3(1.12, 1.0, 0.82) + vec3(0.03, 0.0, 0.0);
    if (uFx == 3) col = floor(col * 3.0 + bayer8(gl_FragCoord.xy / 2.0)) / 3.0;
    if (uFx == 6) col *= smoothstep(0.0, 0.8, uLocal) * smoothstep(0.0, 0.8, uDur - uLocal);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const timecode = (t: number) => {
  const f = Math.floor(t * 30 + 1e-6);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(f / 1800))}:${pad(Math.floor(f / 30) % 60)}:${pad(f % 30)}`;
};

type Source = HTMLVideoElement | HTMLImageElement;
type Entry = { el: Source; texture: THREE.Texture };

/** Text is a DOM layer. Its animation is computed from the clock, so it scrubs. */
function paintText(el: HTMLElement, item: TextItem, time: number) {
  const local = time - item.start;
  const on = local >= 0 && local < item.dur;
  el.style.visibility = on ? 'visible' : 'hidden';
  if (!on) return;
  const p = Math.min(1, local / 0.45);
  const out = Math.min(1, (item.dur - local) / 0.25);
  const ease = 1 - (1 - p) ** 3;
  const scale = item.anim === 'pop' ? 1 + Math.sin(p * Math.PI) * 0.18 - (1 - ease) * 0.6 : 1;
  const rise = item.anim === 'rise' ? (1 - ease) * 40 : 0;
  el.style.opacity = String((item.anim === 'type' ? 1 : ease) * out);
  el.style.transform = `translate(-50%, calc(-50% + ${rise}px)) scale(${scale})`;
  const shown = item.anim === 'type' ? item.text.slice(0, Math.ceil(local * 18)) : item.text;
  if (el.textContent !== shown) el.textContent = shown;
}

export default function Preview() {
  const figure = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const code = useRef<HTMLSpanElement>(null);
  const failed = useRef<HTMLParagraphElement>(null);
  const redraw = useRef(() => {});
  const { clips, texts, selected, playing } = useStore();
  const assets = useAssets();

  useEffect(() => {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas.current! });
    } catch {
      failed.current!.textContent = 'Preview needs WebGL, which this browser has turned off.';
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const blank = new THREE.Texture();
    const uniforms = {
      uTime: { value: 0 }, uPrevTime: { value: 0 }, uMix: { value: 1 },
      uScene: { value: 0 }, uPrev: { value: 0 }, uFx: { value: 0 },
      uTex: { value: blank }, uMedia: { value: false }, uFit: { value: new THREE.Vector2(1, 1) },
      uLocal: { value: 0 }, uDur: { value: 1 },
    };
    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader });
    scene.add(new THREE.Mesh(geometry, material));
    const cache = new Map<string, Entry>();

    function source(id: string): Entry | null {
      const asset = getAsset(id);
      if (!asset) return null;
      let entry = cache.get(id);
      if (!entry) {
        const el = asset.kind === 'video' ? document.createElement('video') : new Image();
        if (el instanceof HTMLVideoElement) {
          el.playsInline = true;
          el.preload = 'auto';
          el.addEventListener('seeked', () => redraw.current());
          el.addEventListener('loadeddata', () => redraw.current());
        } else el.addEventListener('load', () => redraw.current());
        el.src = asset.url;
        // A video needs VideoTexture, which sizes itself from the decoded frame.
        const texture = el instanceof HTMLVideoElement ? new THREE.VideoTexture(el) : new THREE.Texture(el);
        entry = { el, texture };
        entry.texture.minFilter = THREE.LinearFilter;
        entry.texture.generateMipmaps = false;
        cache.set(id, entry);
      }
      return entry;
    }

    /** Keeps the current video element on the clock and silences the others. */
    function drive(clip: Clip, video: HTMLVideoElement | null, at: number) {
      cache.forEach(({ el }) => el !== video && el instanceof HTMLVideoElement && el.pause());
      if (!video) return;
      const running = getState().playing && clock.rate > 0;
      video.muted = clock.rate !== 1;
      video.playbackRate = running ? clock.rate : 1;
      const target = Math.min(clip.in + at, video.duration || 0);
      if (running) {
        if (Math.abs(video.currentTime - target) > 0.3) video.currentTime = target;
        if (video.paused) void video.play().catch(() => {});
      } else {
        video.pause();
        if (Math.abs(video.currentTime - target) > 0.03) video.currentTime = target;
      }
    }

    const draw = (time: number) => {
      const { clips, texts } = getState();
      code.current!.textContent = timecode(time);
      figure.current!.querySelectorAll<HTMLElement>('.title').forEach((el) => {
        const item = texts.find((t) => t.id === el.dataset.id);
        if (item) paintText(el, item, time);
      });
      const hit = clipAt(clips, time);
      if (!hit) return;
      const { clip } = hit;
      const local = time - hit.start;
      const prev = clips[hit.index - 1];
      const media = clip.media ? source(clip.media) : null;
      drive(clip, media && media.el instanceof HTMLVideoElement ? media.el : null, local);

      uniforms.uScene.value = clip.scene;
      uniforms.uTime.value = clip.in + local;
      uniforms.uLocal.value = local;
      uniforms.uDur.value = clip.dur;
      uniforms.uFx.value = EFFECTS.indexOf(clip.fx ?? 'none');
      uniforms.uMedia.value = Boolean(clip.media);
      const wipe = !clip.media && prev && !prev.media && prev.scene !== clip.scene;
      uniforms.uMix.value = wipe ? Math.min(1, local / 0.4) : 1;
      if (wipe) {
        uniforms.uPrev.value = prev.scene;
        uniforms.uPrevTime.value = prev.in + prev.dur + local;
      }
      uniforms.uTex.value = blank;
      if (media) {
        const el = media.el;
        const video = el instanceof HTMLVideoElement;
        const w = video ? el.videoWidth : el.naturalWidth;
        const h = video ? el.videoHeight : el.naturalHeight;
        if (w && h && (!video || el.readyState >= 2)) {
          if (video || media.texture.version === 0) media.texture.needsUpdate = true;
          const ratio = w / h / (16 / 9);
          uniforms.uFit.value.set(Math.max(1, 1 / ratio), Math.max(1, ratio));
          uniforms.uTex.value = media.texture;
        }
      }
      renderer.render(scene, camera);
    };

    redraw.current = () => draw(clock.time);
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      renderer.setSize(width, height, false);
      redraw.current();
    });
    resize.observe(canvas.current!);
    const off = onTick(draw);

    return () => {
      off();
      resize.disconnect();
      cache.forEach(({ el, texture }) => {
        if (el instanceof HTMLVideoElement) el.pause();
        texture.dispose();
      });
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => redraw.current(), [clips, texts, assets, playing]);

  function drag(e: React.PointerEvent, item: TextItem) {
    e.preventDefault();
    pause();
    select(item.id);
    const box = figure.current!.getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY };
    let moved = false;
    const clamp = (v: number) => Math.max(2, Math.min(98, v));
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - from.x;
      const dy = ev.clientY - from.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) checkpoint();
      moved = true;
      const x = clamp(item.x + (dx / box.width) * 100);
      const y = clamp(item.y + (dy / box.height) * 100);
      preview({ texts: getState().texts.map((t) => (t.id === item.id ? { ...t, x, y } : t)) });
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  return (
    <div className="viewport">
      <figure className="monitor" ref={figure}>
        <canvas ref={canvas} aria-label="Video preview" role="img" />
        {texts.map((t) => (
          <p
            key={t.id}
            data-id={t.id}
            className={`title${selected === t.id ? ' selected' : ''}`}
            style={{ left: `${t.x}%`, top: `${t.y}%`, fontSize: `${t.size}cqw`, color: t.color }}
            onPointerDown={(e) => drag(e, t)}
          />
        ))}
        <p ref={failed} className="failed" />
        <span ref={code} className="timecode" />
      </figure>
    </div>
  );
}
