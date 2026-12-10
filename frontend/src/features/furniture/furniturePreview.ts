import * as THREE from 'three';
import { buildFurniture, disposeGroup } from './furnitureModels';

const cache = new Map<string, string>();
let shared: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null | undefined;

function setup() {
  if (shared !== undefined) return shared;
  try {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 160;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(160, 160, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(2, 4, 3); scene.add(sun);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
    shared = { renderer, scene, camera };
  } catch { shared = null; }
  return shared;
}

/** A small picture of an item as a data URL, drawn once from the same code-built model. null where WebGL is missing (callers show a glyph). */
export function previewFor(key: string, size: { width: number; depth: number }): string | null {
  const hit = cache.get(key); if (hit) return hit;
  const s = setup(); if (!s) return null;
  try {
    const g = buildFurniture(key, size); s.scene.add(g);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length();
    s.camera.position.set(c.x + r * 0.9, c.y + r * 0.8, c.z + r * 1.1); s.camera.lookAt(c);
    s.renderer.render(s.scene, s.camera);
    const url = s.renderer.domElement.toDataURL('image/png');
    s.scene.remove(g); disposeGroup(g);
    cache.set(key, url); return url;
  } catch { return null; }
}
