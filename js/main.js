import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createEnvironmentMap } from './textures.js';
import { buildGarageEnvironment } from './garage.js';
import { buildCadillacCTS, buildCorvetteZ06 } from './cars.js';
import { CarWashState, WashToolsVisuals } from './washSystem.js';
import { WashAudio } from './audio.js';

// =========================================================
// DOM REFERENCES
// =========================================================
const container = document.getElementById('canvas-container');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar-fill');
const topHud = document.getElementById('top-hud');
const progressPanel = document.getElementById('progress-panel');
const camPresetsEl = document.getElementById('cam-presets');
const toolDock = document.getElementById('tool-dock');
const reticle = document.getElementById('reticle');
const toastEl = document.getElementById('toast');

const hudLevel = document.getElementById('hud-level');
const hudCarName = document.getElementById('hud-car-name');
const pctOverallEl = document.getElementById('pct-overall');
const pctFoamEl = document.getElementById('pct-foam');
const pctRinseEl = document.getElementById('pct-rinse');
const pctDryEl = document.getElementById('pct-dry');
const pctCeramicEl = document.getElementById('pct-ceramic');
const progressFill = document.getElementById('progress-fill');
const stageHint = document.getElementById('stage-hint');
const stageSteps = document.querySelectorAll('.stage-step');

const btnGarage = document.getElementById('btn-garage');
const btnCloseGarage = document.getElementById('btn-close-garage');
const garageModal = document.getElementById('garage-modal');
const btnReapplyDirt = document.getElementById('btn-reapply-dirt');

const completeModal = document.getElementById('complete-modal');
const completeTitle = document.getElementById('complete-title');
const completeDesc = document.getElementById('complete-desc');
const statShine = document.getElementById('stat-shine');
const statMethod = document.getElementById('stat-method');
const statLevel = document.getElementById('stat-level');
const btnNextCar = document.getElementById('btn-next-car');
const btnAdmire = document.getElementById('btn-admire');

const btnMode = document.getElementById('btn-mode');
const iconModeWash = document.getElementById('icon-mode-wash');
const iconModeOrbit = document.getElementById('icon-mode-orbit');
const modeLabel = document.getElementById('mode-label');

const btnAudio = document.getElementById('btn-audio');
const iconSoundOn = document.getElementById('icon-sound-on');
const iconSoundOff = document.getElementById('icon-sound-off');

// =========================================================
// GAME STATE
// =========================================================
const DRIVEWAY_POS = new THREE.Vector3(0, 0, 2.35);
const Z06_GARAGE_PARK_POS = new THREE.Vector3(0, 0, -7.45); // Front nose overlaps upper half of floor emblem!
const CTS_GARAGE_PARK_POS = new THREE.Vector3(0, 0, -8.55); // Parked deeper so emblem is 100% uncovered when Z06 is in driveway!

const state = {
  level: 1,
  z06Unlocked: false,
  activeCarId: 'cts',
  activeTool: 'foam',
  orbitOnlyMode: false,
  isWashingPointer: false,
  activePointerId: null,
  pointerNDC: new THREE.Vector2(),
  pointerClient: { x: 0, y: 0 },
  foamNotified: false,
  rinseNotified: false,
  dryNotified: false,
  lastCeramicWarn: 0,
  isSwapping: false,
  swapTime: 0,
  swapFromId: null,
  swapToId: null
};

let toastTimer = null;
function showToast(msg, duration = 2800) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, duration);
}

// =========================================================
// THREE.JS SCENE, RENDERER & LIGHTING
// =========================================================
loadingBar.style.width = '30%';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec5eb);
scene.fog = new THREE.FogExp2(0xcde3f3, 0.011);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 140);
camera.position.set(4.4, 2.35, 6.8);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// Procedural HDR Environment Map for mirror-like black paint reflections
scene.environment = createEnvironmentMap(renderer);

// Bright Florida Daylight Lighting
const hemiLight = new THREE.HemisphereLight(0xdbf0ff, 0x736b59, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff6e5, 2.8);
sunLight.position.set(9.5, 15.0, 10.5);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 42;
const d = 11;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

// Soft rim fill light from opposite sky side so black contours pop cleanly
const fillLight = new THREE.DirectionalLight(0xb8dcff, 0.75);
fillLight.position.set(-8, 6, -4);
scene.add(fillLight);

// OrbitControls tuned for smooth mobile + desktop feel
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.target.set(0, 0.82, 2.2);
controls.minDistance = 2.6;
controls.maxDistance = 12.5;
controls.maxPolarAngle = Math.PI * 0.485;
controls.minPolarAngle = 0.14;
controls.enablePan = false;

loadingBar.style.width = '55%';

// =========================================================
// ENVIRONMENT & CARS
// =========================================================
const garage = buildGarageEnvironment(scene);

// Create wash states + 3D models for both cars
const ctsWash = new CarWashState(new THREE.Vector3(1.92, 1.44, 4.92), true);
const ctsCar = buildCadillacCTS(ctsWash.uniforms);
ctsCar.wash = ctsWash;
ctsCar.group.position.copy(DRIVEWAY_POS);
ctsCar.group.rotation.y = 0.06;
scene.add(ctsCar.group);

const z06Wash = new CarWashState(new THREE.Vector3(2.04, 1.24, 4.72), true);
const z06Car = buildCorvetteZ06(z06Wash.uniforms);
z06Car.wash = z06Wash;
z06Car.group.position.copy(Z06_GARAGE_PARK_POS);
z06Car.group.rotation.y = 0;
scene.add(z06Car.group);

const cars = { cts: ctsCar, z06: z06Car };
const toolsVisuals = new WashToolsVisuals(scene);
const audio = new WashAudio();

function getActiveCar() {
  return cars[state.activeCarId];
}

// =========================================================
// CAMERA PRESETS (Smooth Glide)
// =========================================================
const camPresets = {
  hero:   { pos: new THREE.Vector3(4.35, 2.25, 6.75), target: new THREE.Vector3(0, 0.8, 2.25) },
  front:  { pos: new THREE.Vector3(0.15, 1.35, 7.65), target: new THREE.Vector3(0, 0.72, 2.35) },
  side:   { pos: new THREE.Vector3(5.85, 1.55, 2.35), target: new THREE.Vector3(0, 0.78, 2.35) },
  rear:   { pos: new THREE.Vector3(-0.9, 1.75, -2.55), target: new THREE.Vector3(0, 0.78, 2.35) },
  top:    { pos: new THREE.Vector3(1.4, 6.2, 4.2), target: new THREE.Vector3(0, 0.7, 2.35) },
  garage: { pos: new THREE.Vector3(0.4, 1.65, -0.35), target: new THREE.Vector3(0, 0.85, -6.9) }
};

let camAnim = null;
function glideToPreset(name) {
  const p = camPresets[name];
  if (!p) return;
  camAnim = {
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    endPos: p.pos.clone(),
    endTarget: p.target.clone(),
    t: 0
  };
  document.querySelectorAll('.cam-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cam === name);
  });
}

// =========================================================
// RAYCASTING & POINTER / MOBILE TOUCH INPUT
// =========================================================
const raycaster = new THREE.Raycaster();
const invMatrix = new THREE.Matrix4();

function updatePointerNDC(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  state.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  state.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  state.pointerClient.x = clientX;
  state.pointerClient.y = clientY;
}

function raycastActiveCar() {
  const car = getActiveCar();
  raycaster.setFromCamera(state.pointerNDC, camera);
  const hits = raycaster.intersectObject(car.group, true);
  return hits.length > 0 ? hits[0] : null;
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (state.isSwapping) return;
  audio.unlock();
  camAnim = null;

  // If user is in Orbit-only mode or right-clicking, let OrbitControls handle it
  if (state.orbitOnlyMode || e.button === 2) {
    controls.enabled = true;
    return;
  }

  // Only start washing if single pointer hits the active car
  if (state.activePointerId !== null) {
    // Second finger touched! Switch immediately to pinch-zoom / 2-finger orbit
    stopWashing();
    controls.enabled = true;
    return;
  }

  updatePointerNDC(e.clientX, e.clientY);
  const hit = raycastActiveCar();
  if (hit) {
    state.isWashingPointer = true;
    state.activePointerId = e.pointerId;
    controls.enabled = false;
    reticle.classList.remove('hidden');
    reticle.style.left = `${e.clientX}px`;
    reticle.style.top = `${e.clientY}px`;
    audio.playTool(state.activeTool);
  } else {
    controls.enabled = true;
  }
});

window.addEventListener('pointermove', (e) => {
  if (!state.isWashingPointer || e.pointerId !== state.activePointerId) return;
  updatePointerNDC(e.clientX, e.clientY);
  reticle.style.left = `${e.clientX}px`;
  reticle.style.top = `${e.clientY}px`;
});

function stopWashing() {
  state.isWashingPointer = false;
  state.activePointerId = null;
  controls.enabled = true;
  reticle.classList.add('hidden');
  audio.stopTool();
}

window.addEventListener('pointerup', (e) => {
  if (e.pointerId === state.activePointerId) stopWashing();
});
window.addEventListener('pointercancel', stopWashing);

// =========================================================
// UI BINDINGS (TOOLS, CAMERA, GARAGE MODAL, AUDIO)
// =========================================================
function selectTool(toolName) {
  state.activeTool = toolName;
  toolsVisuals.setTool(toolName);
  document.querySelectorAll('.tool-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === toolName);
  });

  // Automatically switch back to Wash Mode when selecting a tool
  if (state.orbitOnlyMode) {
    setOrbitOnlyMode(false);
  }

  const hintMap = {
    foam: 'Step 1: Touch & drag on the car to spray thick snow foam',
    washer: 'Step 2: Blast away soap & dirt with the high-pressure washer',
    towel: 'Step 3: Glide the microfiber towel over wet paint to hand dry',
    air: 'Step 3: Blast water droplets off crevices with the air sprayer',
    ceramic: 'Step 4: Glide the SiO2 applicator over dry paint for liquid-glass shine'
  };
  stageHint.textContent = hintMap[toolName];
}

document.querySelectorAll('.tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    selectTool(btn.dataset.tool);
  });
});

document.querySelectorAll('.cam-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    glideToPreset(btn.dataset.cam);
  });
});

function setOrbitOnlyMode(isOrbit) {
  state.orbitOnlyMode = isOrbit;
  btnMode.classList.toggle('active-orbit', isOrbit);
  iconModeWash.classList.toggle('hidden', isOrbit);
  iconModeOrbit.classList.toggle('hidden', !isOrbit);
  modeLabel.textContent = isOrbit ? 'Orbit' : 'Wash';
  if (isOrbit) stopWashing();
}

btnMode.addEventListener('click', () => {
  setOrbitOnlyMode(!state.orbitOnlyMode);
});

let isMuted = false;
btnAudio.addEventListener('click', () => {
  isMuted = !isMuted;
  audio.setMuted(isMuted);
  iconSoundOn.classList.toggle('hidden', isMuted);
  iconSoundOff.classList.toggle('hidden', !isMuted);
});

function refreshGarageModalUI() {
  const cardCts = document.getElementById('card-cts');
  const cardZ06 = document.getElementById('card-z06');
  const statusCts = document.getElementById('status-cts');
  const statusZ06 = document.getElementById('status-z06');
  const metaCts = document.getElementById('meta-cts');
  const metaZ06 = document.getElementById('meta-z06');
  const btnCts = cardCts.querySelector('.select-car-btn');
  const btnZ06 = cardZ06.querySelector('.select-car-btn');

  cardCts.classList.toggle('selected', state.activeCarId === 'cts');
  cardZ06.classList.toggle('selected', state.activeCarId === 'z06');
  cardZ06.classList.toggle('locked', !state.z06Unlocked);

  statusCts.textContent = state.activeCarId === 'cts' ? 'ON DRIVEWAY' : 'IN GARAGE';
  metaCts.textContent = ctsCar.wash.completed ? 'Showroom Mirror Clean!' : 'Ready to Wash';
  btnCts.textContent = state.activeCarId === 'cts' ? 'Currently Washing' : 'Roll Out Cadillac CTS';

  if (state.z06Unlocked) {
    statusZ06.textContent = state.activeCarId === 'z06' ? 'ON DRIVEWAY' : 'UNLOCKED';
    statusZ06.className = 'car-status unlocked';
    metaZ06.textContent = z06Car.wash.completed
      ? 'Showroom Mirror Clean! Re-dirty anytime to wash again.'
      : 'Unlocked! Roll out from the garage to wash.';
    btnZ06.disabled = false;
    btnZ06.textContent = state.activeCarId === 'z06' ? 'Currently Washing' : 'Roll Out Corvette Z06';
  } else {
    statusZ06.textContent = 'LOCKED';
    statusZ06.className = 'car-status locked-badge';
    btnZ06.disabled = true;
    btnZ06.textContent = 'Locked (Wash Cadillac CTS First)';
  }
}

btnGarage.addEventListener('click', () => {
  refreshGarageModalUI();
  garageModal.classList.remove('hidden');
});

btnCloseGarage.addEventListener('click', () => {
  garageModal.classList.add('hidden');
});

garageModal.addEventListener('click', (e) => {
  if (e.target === garageModal) garageModal.classList.add('hidden');
});

document.querySelectorAll('.select-car-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetId = btn.dataset.selectCar;
    if (targetId === 'z06' && !state.z06Unlocked) return;
    garageModal.classList.add('hidden');
    if (targetId !== state.activeCarId) {
      startCarSwap(targetId);
    }
  });
});

btnReapplyDirt.addEventListener('click', () => {
  const car = getActiveCar();
  car.wash.resetDirty();
  garage.clearDrivewayRunoff();
  state.foamNotified = false;
  state.rinseNotified = false;
  state.dryNotified = false;
  selectTool('foam');
  updateProgressUI(true);
  garageModal.classList.add('hidden');
  showToast(`Fresh road grime applied to ${car.name}!`);
});

btnAdmire.addEventListener('click', () => {
  completeModal.classList.add('hidden');
  setOrbitOnlyMode(true);
});

btnNextCar.addEventListener('click', () => {
  completeModal.classList.add('hidden');
  if (state.activeCarId === 'cts' && state.z06Unlocked) {
    startCarSwap('z06');
  } else {
    // Re-wash current car
    const car = getActiveCar();
    car.wash.resetDirty();
    garage.clearDrivewayRunoff();
    state.foamNotified = false;
    state.rinseNotified = false;
    selectTool('foam');
    updateProgressUI(true);
  }
});

// =========================================================
// ANIMATED GARAGE DOOR & CAR SWAP SEQUENCE
// =========================================================
function startCarSwap(toId) {
  if (state.isSwapping || toId === state.activeCarId) return;
  stopWashing();
  state.isSwapping = true;
  state.swapTime = 0;
  state.swapFromId = state.activeCarId;
  state.swapToId = toId;

  // Roll garage door all the way open!
  garage.setDoorTarget(1.0);
  garage.clearDrivewayRunoff();
  glideToPreset('hero');
  showToast(`Rolling out the ${cars[toId].name}...`, 2600);
}

function updateCarSwap(dt) {
  if (!state.isSwapping) return;
  state.swapTime += dt;

  const fromCar = cars[state.swapFromId];
  const toCar = cars[state.swapToId];
  const fromParkPos = state.swapFromId === 'z06' ? Z06_GARAGE_PARK_POS : CTS_GARAGE_PARK_POS;
  const toParkPos = state.swapToId === 'z06' ? Z06_GARAGE_PARK_POS : CTS_GARAGE_PARK_POS;
  const duration = 2.4;
  const t = Math.min(1, state.swapTime / duration);

  // Smooth easeInOutCubic
  const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  // Outgoing car pulls right & arcs into garage; incoming car rolls straight out of garage
  if (t < 0.5) {
    const p = t / 0.5;
    fromCar.group.position.set(
      THREE.MathUtils.lerp(0, 3.6, p),
      0,
      THREE.MathUtils.lerp(DRIVEWAY_POS.z, DRIVEWAY_POS.z + 4.8, p)
    );
    fromCar.group.rotation.y = THREE.MathUtils.lerp(0.06, 0.55, p);
    fromCar.wheels.forEach((w) => (w.rotation.x += dt * 7));
  } else {
    fromCar.group.position.copy(fromParkPos);
    fromCar.group.rotation.y = 0;
  }

  toCar.group.position.lerpVectors(toParkPos, DRIVEWAY_POS, ease);
  toCar.group.rotation.y = THREE.MathUtils.lerp(0, 0.06, ease);
  toCar.wheels.forEach((w) => (w.rotation.x += dt * 8 * (1 - Math.abs(t - 0.5))));

  if (t >= 1) {
    state.isSwapping = false;
    state.activeCarId = state.swapToId;
    hudCarName.textContent = toCar.name;
    state.foamNotified = false;
    state.rinseNotified = false;
    if (!toCar.wash.completed) {
      selectTool('foam');
    }
    updateProgressUI(true);
    garage.setDoorTarget(0.55); // Keep garage open nicely to show the other car inside!
  }
}

// =========================================================
// PROGRESS TRACKING & LEVEL UP
// =========================================================
let lastProgressCheck = 0;

function updateProgressUI(force = false) {
  const now = performance.now();
  if (!force && now - lastProgressCheck < 160) return;
  lastProgressCheck = now;

  const car = getActiveCar();
  const { foamPct, rinsePct, dryPct, ceramicPct } = car.wash.computeProgress();

  pctFoamEl.textContent = `${foamPct}%`;
  pctRinseEl.textContent = `${rinsePct}%`;
  pctDryEl.textContent = `${dryPct}%`;
  pctCeramicEl.textContent = `${ceramicPct}%`;

  const overall = Math.round((foamPct + rinsePct + dryPct + ceramicPct) / 4);
  pctOverallEl.textContent = `${overall}% Complete`;
  progressFill.style.width = `${overall}%`;

  const stageFoamDone = foamPct >= 95;
  const stageRinseDone = rinsePct >= 95;
  const stageDryDone = dryPct >= 95;
  const stageCeramicDone = ceramicPct >= 95;

  stageSteps[0].className = `stage-step ${stageFoamDone ? 'done' : 'active'}`;
  stageSteps[1].className = `stage-step ${stageRinseDone ? 'done' : (stageFoamDone ? 'active' : '')}`;
  stageSteps[2].className = `stage-step ${stageDryDone ? 'done' : (stageRinseDone ? 'active' : '')}`;
  stageSteps[3].className = `stage-step ${stageCeramicDone ? 'done' : (stageDryDone ? 'active' : '')}`;

  if (stageFoamDone && !state.foamNotified && !stageRinseDone) {
    state.foamNotified = true;
    showToast('Step 1 done! Switch to Pressure Wash to rinse.');
  }
  if (stageRinseDone && !state.rinseNotified && !stageDryDone) {
    state.rinseNotified = true;
    showToast('Step 2 done! Dry with Hand Dry or Air Dry.');
  }
  if (stageDryDone && !state.dryNotified && !stageCeramicDone) {
    state.dryNotified = true;
    showToast('Step 3 done! Apply Ceramic Coating for liquid-glass shine!');
  }

  // Trigger Completion & Level Up!
  if (stageCeramicDone && !car.wash.completed) {
    car.wash.completed = true;
    // Polish any tiny remaining spots to 100% showroom ceramic mirror perfection
    car.wash.setShowroomClean();
    pctFoamEl.textContent = '100%';
    pctRinseEl.textContent = '100%';
    pctDryEl.textContent = '100%';
    pctCeramicEl.textContent = '100%';
    pctOverallEl.textContent = '100% Complete';
    progressFill.style.width = '100%';
    stopWashing();
    audio.playChime();

    let methodText = 'Hand Towel';
    if (car.wash.usedTowel && car.wash.usedAir) methodText = 'Hand & Air';
    else if (car.wash.usedAir) methodText = 'Air Sprayer';

    statShine.textContent = '100% SiO2';
    statMethod.textContent = methodText;

    if (car.id === 'cts' && !state.z06Unlocked) {
      state.level = 2;
      state.z06Unlocked = true;
      hudLevel.textContent = 'LVL 2';
      statLevel.textContent = 'LVL 2';
      garage.setDoorTarget(1.0); // Open the garage door to reveal the Z06!

      completeTitle.textContent = 'Level Up! Z06 Unlocked!';
      completeDesc.innerHTML =
        'Your <strong>2025 Black Cadillac CTS</strong> is ceramic coated to liquid-glass perfection! The garage door is opening — roll out the <strong>Black Corvette Z06</strong>!';
      btnNextCar.textContent = 'Roll Out Black Corvette Z06';
    } else {
      statLevel.textContent = `LVL ${state.level}`;
      completeTitle.textContent = 'Ceramic Showroom Perfection!';
      completeDesc.innerHTML =
        `Your <strong>${car.name}</strong> has a deep SiO2 ceramic mirror finish. Ready for another wash or switch cars anytime from the Garage menu!`;
      btnNextCar.textContent = `Wash ${car.name} Again`;
    }

    completeModal.classList.remove('hidden');
  }
}

// =========================================================
// RESIZE HANDLER
// =========================================================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// =========================================================
// MAIN RENDER LOOP
// =========================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // Update inverse matrix uniforms so wash shaders track each car accurately
  for (const car of Object.values(cars)) {
    car.group.updateMatrixWorld();
    car.wash.uniforms.uCarInvMatrix.value.copy(car.group.matrixWorld).invert();
    car.wash.uniforms.uTime.value = elapsed;
  }

  // Smooth camera preset glide
  if (camAnim) {
    camAnim.t += dt * 2.4;
    const k = Math.min(1, camAnim.t);
    const ease = 1 - Math.pow(1 - k, 3);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    if (k >= 1) camAnim = null;
  }

  controls.update();
  garage.update(dt, elapsed);
  updateCarSwap(dt);

  // Active Washing Raycast & Surface Painting
  let hitPoint = null;
  let hitNormal = null;
  if (state.isWashingPointer && !state.isSwapping) {
    const hit = raycastActiveCar();
    if (hit) {
      const car = getActiveCar();
      hitPoint = hit.point;
      hitNormal = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
        : new THREE.Vector3(0, 1, 0);

      invMatrix.copy(car.group.matrixWorld).invert();
      const localHit = hitPoint.clone().applyMatrix4(invMatrix);
      const res = car.wash.applyTool(state.activeTool, localHit, dt);

      if (res && res.blockedCeramic && performance.now() - state.lastCeramicWarn > 2200) {
        state.lastCeramicWarn = performance.now();
        showToast('Rinse & dry that spot first so the ceramic coating bonds!');
      }

      // Add wet/foamy runoff to concrete driveway below when using foam or pressure washer
      if (state.activeTool === 'foam' || state.activeTool === 'washer') {
        if (Math.random() < 0.35) {
          garage.addDrivewayRunoff(
            hitPoint.x + (Math.random() - 0.5) * 0.6,
            hitPoint.z + (Math.random() - 0.5) * 0.6,
            state.activeTool === 'foam'
          );
        }
      }

      updateProgressUI();
    }
  }

  toolsVisuals.updateToolPose(camera, hitPoint, hitNormal, Boolean(hitPoint), elapsed);
  toolsVisuals.updateParticles(dt);

  renderer.render(scene, camera);
}

// Finish loading & reveal HUD
loadingBar.style.width = '100%';
setTimeout(() => {
  loadingScreen.classList.add('fade-out');
  topHud.classList.remove('hidden');
  progressPanel.classList.remove('hidden');
  camPresetsEl.classList.remove('hidden');
  toolDock.classList.remove('hidden');
  updateProgressUI(true);
  setTimeout(() => loadingScreen.classList.add('hidden'), 480);
}, 320);

animate();
