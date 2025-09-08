import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';
import { OrbitControls } from 'https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'https://unpkg.com/three@0.160.0/examples/jsm/renderers/CSS2DRenderer.js';

// Minimal scaffolding: scene, camera, renderer with starfield background only.
const appEl = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
appEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 20000);
camera.position.set(0, 50, 160);

const controls = new OrbitControls(camera, renderer.domElement);
// Optional: label renderer for subtle pointers (arrow) like in reference mock
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.style.position = 'fixed';
labelRenderer.domElement.style.inset = '0';
labelRenderer.domElement.style.pointerEvents = 'none';
appEl.appendChild(labelRenderer.domElement);
controls.enableDamping = true;
controls.minDistance = 10;
controls.maxDistance = 2000;

// Starfield background (robust): try CubeTexture, fallback to procedural stars
const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');

function setCubeBackground() {
  return new Promise((resolve, reject) => {
    const cube = new THREE.CubeTextureLoader();
    cube.setCrossOrigin('anonymous');
    const base = 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/cube/MilkyWay/';
    const files = ['dark-s_px.jpg','dark-s_nx.jpg','dark-s_py.jpg','dark-s_ny.jpg','dark-s_pz.jpg','dark-s_nz.jpg'];
    cube.load(files.map(f => base + f), (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      scene.background = tex;
      resolve();
    }, undefined, (err) => reject(err));
  });
}

function setProceduralStars() {
  const stars = new THREE.BufferGeometry();
  const count = 4000;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 1200 * Math.cbrt(Math.random());
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i*3+0] = r * Math.sin(phi) * Math.cos(theta);
    positions[i*3+1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i*3+2] = r * Math.cos(phi);
  }
  stars.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0x9ec9ff, size: 1.2, sizeAttenuation: true });
  const pts = new THREE.Points(stars, mat);
  pts.renderOrder = -1;
  scene.add(pts);
}

setCubeBackground().catch(() => setProceduralStars());

// Interaction state and containers will be added in later steps.
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

// Info popup elements
const infoEl = document.getElementById('info');
const infoTitleEl = document.getElementById('info-title');
const infoBodyEl = document.getElementById('info-body');
const infoLinkEl = document.getElementById('info-link');
const infoCloseEl = document.getElementById('info-close');
infoCloseEl.addEventListener('click', () => infoEl.classList.add('hidden'));

// Resize handling
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
});

// Placeholder containers
const worldRoot = new THREE.Group();
scene.add(worldRoot);

// Click to reveal system will be implemented in next step
document.addEventListener('click', onFirstClick, { once: true });

// ---------- Solar System Implementation ----------
const objectsPickable = [];
const orbitPivots = [];
let systemCreated = false;
let lastClickTs = 0;

const textureUrls = {
  sun: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/sprites/sun.png',
  mercury: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/mercury.jpg',
  venus: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/venus.jpg',
  earth: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/earth_atmos_2048.jpg',
  moon: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/moon.jpg',
  mars: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/mars_1k_color.jpg',
  jupiter: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/jupiter.jpg',
  io: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/io.jpg',
  europa: 'https://raw.githubusercontent.com/pmndrs/drei-assets/master/textures/planets/europa.jpg'
};

function makeSphere(radius, textureUrl) {
  const geo = new THREE.SphereGeometry(radius, 48, 32);
  const mat = new THREE.MeshStandardMaterial({ map: textureUrl ? loader.load(textureUrl) : null });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

// Simple ambient and point light (sun as light)
const hemiLight = new THREE.HemisphereLight(0x9ec9ff, 0x0b1b2b, 0.5);
scene.add(hemiLight);
const sunLight = new THREE.PointLight(0xffffff, 1.6, 0, 2);

function createPlanetSystem() {
  if (systemCreated) return;
  systemCreated = true;

  // Sun
  const sun = makeSphere(12, textureUrls.sun);
  sun.userData = { kind: 'planet', name: 'Sun', details: 'The star at the centre of our Solar System.' };
  worldRoot.add(sun);
  scene.add(sunLight);
  sunLight.position.copy(sun.position);

  const planetDefs = [
    { key: 'mercury', name: 'Mercury', r: 2, dist: 22, speed: 0.017, tilt: 0.03 },
    { key: 'venus', name: 'Venus', r: 3.5, dist: 30, speed: 0.013, tilt: 0.02 },
    { key: 'earth', name: 'Earth', r: 3.6, dist: 40, speed: 0.010, tilt: 0.41, moons: [ { key: 'moon', name: 'Moon', r: 1, dist: 7, speed: 0.06 } ] },
    { key: 'mars', name: 'Mars', r: 3.0, dist: 50, speed: 0.008, tilt: 0.44 },
    { key: 'jupiter', name: 'Jupiter', r: 8, dist: 70, speed: 0.004, tilt: 0.05, moons: [
      { key: 'io', name: 'Io', r: 1.2, dist: 14, speed: 0.05 },
      { key: 'europa', name: 'Europa', r: 1.1, dist: 18, speed: 0.04 }
    ] }
  ];

  for (const def of planetDefs) {
    const pivot = new THREE.Group();
    pivot.rotation.x = def.tilt || 0;
    worldRoot.add(pivot);
    orbitPivots.push({ pivot, speed: def.speed });

    const planet = makeSphere(def.r, textureUrls[def.key]);
    planet.position.set(def.dist, 0, 0);
    planet.userData = {
      kind: 'planet',
      name: def.name,
      details: `${def.name}: approx orbit distance ${def.dist} AU units (scaled).`,
      moons: def.moons || null
    };
    pivot.add(planet);
    objectsPickable.push(planet);

    // Draw subtle orbit ring
    const ring = new THREE.RingGeometry(def.dist - 0.05, def.dist + 0.05, 128);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x406e9f, side: THREE.DoubleSide, transparent: true, opacity: 0.25 });
    const ringMesh = new THREE.Mesh(ring, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    worldRoot.add(ringMesh);
  }
}

function onFirstClick() {
  const hint = document.getElementById('hint');
  if (hint) hint.remove();
  createPlanetSystem();
}

// ---------- Interaction: single vs double click ----------
renderer.domElement.addEventListener('pointerdown', (e) => {
  const now = performance.now();
  const isDouble = now - lastClickTs < 280; // 280ms double-click window
  lastClickTs = now;
  pointer.x = (e.clientX / renderer.domElement.clientWidth) * 2 - 1;
  pointer.y = -(e.clientY / renderer.domElement.clientHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const intersects = raycaster.intersectObjects(objectsPickable, true);
  if (intersects.length === 0) return;
  const target = intersects[0].object;
  if (isDouble) {
    onDoubleClickObject(target);
  } else {
    onSingleClickObject(target, e.clientX, e.clientY);
  }
});

function onSingleClickObject(object, x, y) {
  const data = object.userData || {};
  if (!data) return;
  // Position popup near cursor
  infoEl.style.left = `${x}px`;
  infoEl.style.top = `${y}px`;
  infoTitleEl.textContent = data.name || 'Object';
  infoBodyEl.textContent = data.details || '';
  infoLinkEl.classList.add('hidden');
  infoEl.classList.remove('hidden');
}

function onDoubleClickObject(object) {
  // Smooth zoom to object and, if planet with moons, spawn its moons.
  const worldPos = new THREE.Vector3();
  object.getWorldPosition(worldPos);
  const targetDistance = Math.max(20, object.geometry.boundingSphere ? object.geometry.boundingSphere.radius * 6 : 20);
  smoothZoomTo(worldPos, targetDistance);

  const data = object.userData || {};
  if (data.kind === 'planet' && data.moons && Array.isArray(data.moons)) {
    if (!object.userData.moonsCreated) {
      const moonPivot = new THREE.Group();
      object.add(moonPivot);
      object.userData.moonPivot = moonPivot;
      object.userData.moonsCreated = true;
      for (const m of data.moons) {
        const pvt = new THREE.Group();
        moonPivot.add(pvt);
        orbitPivots.push({ pivot: pvt, speed: m.speed });
        const moon = makeSphere(m.r, textureUrls[m.key] || textureUrls.moon);
        moon.position.set(m.dist, 0, 0);
        moon.userData = { kind: 'moon', name: m.name, details: `${m.name}: orbits ${data.name}.` };
        pvt.add(moon);
        objectsPickable.push(moon);
      }
    }
  }
}

function smoothZoomTo(targetPos, distance) {
  // Move camera to look at target with smooth lerp
  const startPos = camera.position.clone();
  const startTarget = controls.target.clone();
  const dir = new THREE.Vector3().subVectors(startPos, startTarget).normalize();
  const endPos = new THREE.Vector3().copy(targetPos).addScaledVector(dir, distance);
  const endTarget = targetPos.clone();
  const duration = 900; // ms
  const t0 = performance.now();
  function step() {
    const t = Math.min(1, (performance.now() - t0) / duration);
    const ease = t < 0.5 ? 2*t*t : -1 + (4 - 2*t) * t; // easeInOutQuad
    camera.position.lerpVectors(startPos, endPos, ease);
    controls.target.lerpVectors(startTarget, endTarget, ease);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// Render loop
function animate() {
  requestAnimationFrame(animate);
  // Rotate orbit pivots to simulate revolution
  for (const o of orbitPivots) {
    o.pivot.rotation.y += o.speed * 0.8; // scaled for visibility
  }
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}
animate();

