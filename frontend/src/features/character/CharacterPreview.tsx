import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createPlayer } from '../room/player';
import type { Look } from './look';

/** A small turntable that shows the character while it is being made. It has its own tiny 3D scene. */
export default function CharacterPreview({ look, reducedMotion }: { look: Look; reducedMotion: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ReturnType<typeof createPlayer> | null>(null);
  const first = useRef(look);

  useEffect(() => {
    const c = canvas.current; if (!c) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true }); } catch { return; }   // no WebGL: the editor still works without the picture
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(c.clientWidth, c.clientHeight, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, c.clientWidth / c.clientHeight, 0.1, 50);
    camera.position.set(0, 1.25, 4.6); camera.lookAt(0, 0.95, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8a58c, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2, 4, 3); scene.add(sun);
    const p = createPlayer(first.current); player.current = p;
    p.group.rotation.y = 0.5; scene.add(p.group);
    const clock = new THREE.Clock(); let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
      if (!reducedMotion) p.group.rotation.y += dt * 0.6;
      p.setPose('idle', reducedMotion ? 0 : t, dt);
      renderer.render(scene, camera);
    };
    loop();
    return () => { cancelAnimationFrame(raf); p.dispose(); player.current = null; renderer.dispose(); };
  }, [reducedMotion]);

  useEffect(() => { player.current?.setLook(look); }, [look]);

  return <canvas ref={canvas} className="character-preview" aria-label="Preview of your character" />;
}
