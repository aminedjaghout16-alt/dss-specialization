/* Decorative 3D scene: one pillar per specialization.
   Pillar height follows the latest weighted scores. Pauses off-screen, honours reduced motion,
   and falls back to a static panel when WebGL or Three.js is unavailable. */
(function () {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let host, renderer, scene, camera, group, pillars = [], running = false, visible = true, raf = 0, t0 = 0;
  let ready = false, items = [], ro = null, io = null;

  function fallback() { if (host) host.classList.add('no-3d'); }

  function init(el) {
    host = el;
    if (ready) {                       // page was re-opened: reuse the renderer in the new container
      host.appendChild(renderer.domElement);
      ro.disconnect(); io.disconnect();
      ro.observe(host); io.observe(host);
      resize(); loop();
      return;
    }
    if (!window.THREE) return fallback();
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) { return fallback(); }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    camera.position.set(8, 6.2, 12.5);
    camera.lookAt(0, 1.1, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xa5bfa9, 0.95));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9);
    sun.position.set(5, 9, 6);
    scene.add(sun);

    group = new THREE.Group();
    scene.add(group);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(5.4, 5.6, 0.22, 64),
      new THREE.MeshStandardMaterial({ color: 0xcfe0d2, roughness: 0.9 })
    );
    base.position.y = -0.11;
    group.add(base);

    ro = new ResizeObserver(resize); ro.observe(host);
    io = new IntersectionObserver(es => { visible = es[0].isIntersecting; loop(); }); io.observe(host);
    document.addEventListener('visibilitychange', loop);
    if (reduce.addEventListener) reduce.addEventListener('change', () => { loop(); paint(); });
    ready = true;
    build();
    resize();
    loop();
  }

  function build() {
    if (!ready) return;
    pillars.forEach(p => { group.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose(); });
    pillars = [];
    const n = items.length, gap = 2.0, w = 1.25;
    items.forEach((it, i) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, 1, w),
        new THREE.MeshStandardMaterial({ color: 0x1c7b36, roughness: 0.55, metalness: 0.05 })
      );
      mesh.position.x = (i - (n - 1) / 2) * gap;
      group.add(mesh);
      pillars.push({ mesh, h: 0.35, target: 0.35 });
    });
    paint();
  }

  function paint() {
    items.forEach((it, i) => {
      const p = pillars[i]; if (!p) return;
      p.target = it.value == null ? 0.35 : 0.5 + it.value * 3.2;
      p.mesh.material.color.setHex(it.top ? 0xa89c10 : 0x1c7b36);
      if (reduce.matches) p.h = p.target;
    });
    draw();
  }

  function resize() {
    if (!ready) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w < 420 ? 11.5 : 12.5;
    camera.updateProjectionMatrix();
    draw();
  }

  function draw() {
    if (!ready) return;
    pillars.forEach(p => { p.mesh.scale.y = p.h; p.mesh.position.y = p.h / 2; });
    renderer.render(scene, camera);
  }

  function frame(ts) {
    raf = 0;
    if (!running) return;
    if (!t0) t0 = ts;
    const t = (ts - t0) / 1000;
    group.rotation.y = Math.sin(t * 0.25) * 0.35;
    let moving = false;
    pillars.forEach(p => {
      const d = p.target - p.h;
      if (Math.abs(d) > 0.002) { p.h += d * 0.08; moving = true; }
    });
    draw();
    raf = requestAnimationFrame(frame);
  }

  function loop() {
    const should = ready && visible && !document.hidden && !reduce.matches;
    if (should && !running) { running = true; raf = requestAnimationFrame(frame); }
    if (!should) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; t0 = 0; draw(); }
  }

  window.DSSScene = {
    init,
    /** items: [{name, value 0..1 | null, top: boolean}] */
    set(list) { items = list; build(); }
  };
})();
