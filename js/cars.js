import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();

/**
 * Loads a Blender-exported .glb car model and binds our real-time
 * Dirt / Foam / Water / SiO2 Ceramic Coating shader to its body, glass, and trim meshes.
 */
export async function loadBlenderCarModel(url, washUniforms, dims, name, id, fallbackBuilder) {
  try {
    const gltf = await gltfLoader.loadAsync(url);
    const root = gltf.scene;
    const wheels = [];
    const processedMats = new Set();

    root.traverse((node) => {
      if (/^Wheel_(FL|FR|RL|RR)$/.test(node.name)) {
        wheels.push(node);
      }
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;

      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((origMat, idx) => {
        if (!origMat) return;
        const mName = origMat.name || '';
        const isWashable =
          mName.startsWith('CarPaint_') ||
          mName.startsWith('CarGlass_Tint') ||
          mName.startsWith('CarTrim_');

        if (isWashable) {
          if (!processedMats.has(origMat)) {
            // Convert or tune as high-gloss MeshPhysicalMaterial for showroom black reflections
            const phys = new THREE.MeshPhysicalMaterial({
              color: mName.startsWith('CarPaint_') ? 0x050608 : (mName.startsWith('CarGlass_') ? 0x070c12 : 0x090b0f),
              metalness: mName.startsWith('CarPaint_') ? 0.85 : (mName.startsWith('CarGlass_') ? 0.16 : 0.52),
              roughness: mName.startsWith('CarPaint_') ? 0.05 : (mName.startsWith('CarGlass_') ? 0.035 : 0.14),
              clearcoat: 1.0,
              clearcoatRoughness: mName.startsWith('CarTrim_') ? 0.07 : 0.02,
              reflectivity: 1.0,
              envMapIntensity: mName.startsWith('CarGlass_') ? 1.85 : 1.65,
              transparent: mName.startsWith('CarGlass_'),
              opacity: mName.startsWith('CarGlass_') ? 0.82 : 1.0
            });
            attachWashShader(phys, washUniforms);
            origMat._washReplacement = phys;
            processedMats.add(origMat);
          }
          if (Array.isArray(node.material)) node.material[idx] = origMat._washReplacement;
          else node.material = origMat._washReplacement;
        } else if (mName.startsWith('CarGlass_Engine')) {
          origMat.transparent = true;
          origMat.opacity = 0.4;
          origMat.roughness = 0.04;
        }
      });
    });

    const carGroup = new THREE.Group();
    carGroup.add(root);
    return { group: carGroup, dims: dims.clone(), wheels, name, id, fromBlender: true };
  } catch (err) {
    console.warn(`Could not load Blender GLB (${url}), falling back to procedural model:`, err);
    return fallbackBuilder(washUniforms);
  }
}

/**
 * Attaches the custom real-time Dirt / Soap Foam / Water Beads / SiO2 Ceramic Coating
 * wash shader to any MeshPhysicalMaterial so every car panel responds physically to washing.
 */
export function attachWashShader(material, washUniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWashMap = washUniforms.uWashMap;
    shader.uniforms.uCarInvMatrix = washUniforms.uCarInvMatrix;
    shader.uniforms.uCarDim = washUniforms.uCarDim;
    shader.uniforms.uTime = washUniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform mat4 uCarInvMatrix;
        varying vec3 vWashLocalPos;
        varying vec3 vWashWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 washWorldPos = modelMatrix * vec4(transformed, 1.0);
        vWashLocalPos = (uCarInvMatrix * washWorldPos).xyz;
        vWashWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uWashMap;
        uniform vec3 uCarDim;
        uniform float uTime;
        varying vec3 vWashLocalPos;
        varying vec3 vWashWorldNormal;

        float washHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float washNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = washHash(i);
          float b = washHash(i + vec2(1.0, 0.0));
          float c = washHash(i + vec2(0.0, 1.0));
          float d = washHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        vec2 computeCarWashUV(vec3 p, vec3 dim) {
          float vx = p.x / (dim.x * 0.52);
          float vy = max(0.02, (p.y - 0.08)) / (dim.y * 0.92);
          float vz = p.z / (dim.z * 0.52);
          float r = length(vec2(vx, vz));
          float phi = atan(vz, vx);
          float theta = atan(r, vy);
          float rad = clamp((theta / 1.62) * 0.475, 0.0, 0.485);
          return vec2(0.5 + cos(phi) * rad, 0.5 + sin(phi) * rad);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wUV = computeCarWashUV(vWashLocalPos, uCarDim);
        vec4 wState = texture2D(uWashMap, wUV);
        float wDirt = wState.r;
        float wFoam = wState.g;
        float wWet  = wState.b;
        float wCeramic = wState.a;

        // Procedural fine noise for realistic mud, foam bubbles, and water beads
        float n1 = washNoise(vWashLocalPos.xz * 26.0 + vWashLocalPos.y * 14.0);
        float n2 = washNoise(vWashLocalPos.xz * 72.0 + vWashLocalPos.y * 38.0);
        float foamBubbles = smoothstep(0.28, 0.78, n2 * 0.65 + n1 * 0.35);

        // 1. Realistic road dust & lower-body grime while preserving sleek BLACK paint identity
        float lowerBias = smoothstep(0.95, 0.15, vWashLocalPos.y);
        vec3 dustCol = mix(vec3(0.16, 0.14, 0.12), vec3(0.32, 0.27, 0.21), n1);
        float splatter = smoothstep(0.22, 0.82, n1 * 0.65 + n2 * 0.35);
        float dirtMask = smoothstep(0.08, 0.92, wDirt * (0.45 + 0.55 * splatter));
        float dirtStrength = mix(0.32, 0.60, lowerBias);
        diffuseColor.rgb = mix(diffuseColor.rgb, dustCol, dirtMask * dirtStrength);

        // 2. Apply thick clinging snow-foam layer
        float foamMask = smoothstep(0.08, 0.68, wFoam * (0.85 + 0.3 * n1));
        vec3 foamCol = mix(vec3(0.86, 0.92, 0.97), vec3(0.99, 1.0, 1.0), foamBubbles);
        diffuseColor.rgb = mix(diffuseColor.rgb, foamCol, foamMask * 0.96);

        // 3. Apply glistening water droplets / wet beads
        float beadCell = washNoise(vWashLocalPos.xz * 52.0 + vec2(0.0, vWashLocalPos.y * 28.0 - uTime * 0.12));
        float waterBead = smoothstep(0.68, 0.86, beadCell) * wWet * (1.0 - foamMask);
        diffuseColor.rgb += vec3(0.16, 0.22, 0.28) * waterBead * 0.55;

        // 4. Apply SiO2 Ceramic Coating (deep candy-black richness + subtle iridescent liquid-glass Fresnel sheen)
        float cleanDryMask = (1.0 - smoothstep(0.05, 0.45, wDirt)) * (1.0 - foamMask) * (1.0 - smoothstep(0.05, 0.45, wWet));
        float ceramicMask = smoothstep(0.12, 0.85, wCeramic) * cleanDryMask;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, ceramicMask * 0.75);
        float shimmerWave = 0.5 + 0.5 * sin(vWashLocalPos.z * 5.0 + vWashLocalPos.x * 4.0 + uTime * 1.6);
        vec3 ceramicSheen = mix(vec3(0.06, 0.22, 0.36), vec3(0.22, 0.12, 0.34), shimmerWave);
        diffuseColor.rgb += ceramicSheen * ceramicMask * 0.22;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float dirtyRough = mix(roughnessFactor, 0.86, smoothstep(0.05, 0.8, wDirt));
        float wetRough = mix(dirtyRough, 0.16, wWet * (1.0 - smoothstep(0.08, 0.6, wFoam)));
        float baseRough = mix(wetRough, 0.62, smoothstep(0.08, 0.65, wFoam));
        float ceramicSmooth = smoothstep(0.12, 0.85, wCeramic) * (1.0 - smoothstep(0.05, 0.45, wDirt)) * (1.0 - smoothstep(0.08, 0.6, wFoam));
        roughnessFactor = mix(baseRough, 0.014, ceramicSmooth);`
      )
      .replace(
        '#include <clearcoat_roughness_fragment>',
        `#include <clearcoat_roughness_fragment>
        float ccSuppress = max(smoothstep(0.05, 0.75, wDirt), smoothstep(0.08, 0.6, wFoam));
        clearcoatFactor *= (1.0 - ccSuppress * 0.92);
        float ccRough = mix(clearcoatRoughnessFactor, 0.22, wWet * (1.0 - ccSuppress) * 0.75);
        float ccCeramic = smoothstep(0.12, 0.85, wCeramic) * (1.0 - ccSuppress);
        clearcoatRoughnessFactor = mix(ccRough, 0.006, ccCeramic);`
      );
  };
  material.needsUpdate = true;
}

/**
 * Smooth multi-station lofted car body builder!
 * Creates an organically tapered, curved automotive shell from longitudinal stations:
 * Each station: { z, halfW, botY, midY, topY, crownY, tuckX }
 *   - halfW: half-width at the beltline/fender peak
 *   - botY: rocker/bumper bottom height
 *   - midY: beltline / fender shoulder height
 *   - topY: deck/hood edge height
 *   - crownY: center-line crown height (gives realistic curved hood & roof dome!)
 *   - tuckX: inward tumblehome taper at top edge (0..0.45)
 */
function buildLoftedShell(stations, material, closeEnds = true) {
  // Each station generates a closed 16-point smooth cross-section ring
  const ringPts = (s) => {
    const hw = s.halfW;
    const bot = s.botY;
    const mid = s.midY;
    const top = s.topY;
    const crown = s.crownY;
    const tuck = s.tuckX ?? 0.08;
    const topW = hw * (1 - tuck);
    const botW = hw * 0.91;
    const shoulderW = hw * 0.98;
    const lowerMidY = bot + (mid - bot) * 0.45;
    const upperMidY = mid + (top - mid) * 0.58;

    return [
      [0, bot],
      [botW * 0.55, bot],
      [botW, bot + 0.03],
      [hw, lowerMidY],
      [shoulderW, mid],
      [THREE.MathUtils.lerp(shoulderW, topW, 0.55), upperMidY],
      [topW, top],
      [topW * 0.48, THREE.MathUtils.lerp(top, crown, 0.68)],
      [0, crown],
      [-topW * 0.48, THREE.MathUtils.lerp(top, crown, 0.68)],
      [-topW, top],
      [-THREE.MathUtils.lerp(shoulderW, topW, 0.55), upperMidY],
      [-shoulderW, mid],
      [-hw, lowerMidY],
      [-botW, bot + 0.03],
      [-botW * 0.55, bot]
    ];
  };

  const rings = stations.map((s) => ringPts(s).map(([x, y]) => [x, y, s.z]));
  const N = rings[0].length;
  const positions = [];
  const indices = [];

  for (let i = 0; i < rings.length; i++) {
    for (let j = 0; j < N; j++) {
      const p = rings[i][j];
      positions.push(p[0], p[1], p[2]);
    }
  }

  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < N; j++) {
      const jNext = (j + 1) % N;
      const a = i * N + j;
      const b = i * N + jNext;
      const c = (i + 1) * N + jNext;
      const d = (i + 1) * N + j;
      indices.push(a, c, d, a, b, c);
    }
  }

  if (closeEnds) {
    // Rear cap (station 0, normal pointing -Z)
    const rearCenterIdx = positions.length / 3;
    const s0 = stations[0];
    positions.push(0, (s0.botY + s0.crownY) * 0.5, s0.z);
    for (let j = 0; j < N; j++) {
      const jNext = (j + 1) % N;
      indices.push(rearCenterIdx, jNext, j);
    }

    // Front cap (last station, normal pointing +Z)
    const frontCenterIdx = positions.length / 3;
    const sLast = stations[stations.length - 1];
    const base = (rings.length - 1) * N;
    positions.push(0, (sLast.botY + sLast.crownY) * 0.5, sLast.z);
    for (let j = 0; j < N; j++) {
      const jNext = (j + 1) % N;
      indices.push(frontCenterIdx, base + j, base + jNext);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Helper to create a sculpted multi-spoke alloy wheel with open barrel, brake rotor & caliper
 */
function createWheel({ radius = 0.36, width = 0.25, spokeCount = 10, splitSpokes = false, caliperColor = 0xdc2626, rimColor = 0x22262e }) {
  const wheel = new THREE.Group();

  const tireMat = new THREE.MeshPhysicalMaterial({
    color: 0x111317,
    roughness: 0.78,
    metalness: 0.05,
    clearcoat: 0.12,
    clearcoatRoughness: 0.6
  });

  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 32, 1, true),
    tireMat
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  const torusGeo = new THREE.TorusGeometry(radius * 0.84, radius * 0.16, 12, 32);
  const torusOut = new THREE.Mesh(torusGeo, tireMat);
  torusOut.rotation.y = Math.PI / 2;
  torusOut.position.x = width * 0.34;
  wheel.add(torusOut);

  const torusIn = torusOut.clone();
  torusIn.position.x = -width * 0.34;
  wheel.add(torusIn);

  const rimRadius = radius * 0.72;
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: rimColor,
    roughness: 0.16,
    metalness: 0.94,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08
  });

  const rimBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.88, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x0d0f13, roughness: 0.45, metalness: 0.8, side: THREE.DoubleSide })
  );
  rimBarrel.rotation.z = Math.PI / 2;
  wheel.add(rimBarrel);

  const backPlate = new THREE.Mesh(
    new THREE.CircleGeometry(rimRadius * 0.96, 20),
    new THREE.MeshStandardMaterial({ color: 0x090a0d, roughness: 0.8, side: THREE.DoubleSide })
  );
  backPlate.rotation.y = Math.PI / 2;
  backPlate.position.x = -width * 0.18;
  wheel.add(backPlate);

  const lipRing = new THREE.Mesh(
    new THREE.TorusGeometry(rimRadius, 0.018, 8, 32),
    rimMat
  );
  lipRing.rotation.y = Math.PI / 2;
  lipRing.position.x = width * 0.42;
  wheel.add(lipRing);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.05, 16), rimMat);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = width * 0.39;
  wheel.add(hub);

  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const angles = splitSpokes ? [a - 0.11, a + 0.11] : [a];
    for (const ang of angles) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, rimRadius * 0.92, splitSpokes ? 0.018 : 0.022),
        rimMat
      );
      spoke.position.set(
        width * 0.37,
        Math.cos(ang) * rimRadius * 0.48,
        Math.sin(ang) * rimRadius * 0.48
      );
      spoke.rotation.x = ang;
      wheel.add(spoke);
    }
  }

  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimRadius * 0.78, rimRadius * 0.78, 0.024, 24),
    new THREE.MeshStandardMaterial({ color: 0xb8c2ce, roughness: 0.25, metalness: 0.9 })
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = width * 0.16;
  wheel.add(rotor);

  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, rimRadius * 0.56, 0.105),
    new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.22, metalness: 0.55 })
  );
  caliper.position.set(width * 0.22, 0.04, -rimRadius * 0.54);
  wheel.add(caliper);

  return wheel;
}

function createSharedCarMaterials(washUniforms, paintTint = 0x050608) {
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintTint,
    metalness: 0.84,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
    envMapIntensity: 1.65
  });
  attachWashShader(paintMat, washUniforms);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x070c12,
    metalness: 0.18,
    roughness: 0.035,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.84,
    envMapIntensity: 1.85
  });
  attachWashShader(glassMat, washUniforms);

  const glossBlackTrim = new THREE.MeshPhysicalMaterial({
    color: 0x090b0f,
    metalness: 0.52,
    roughness: 0.14,
    clearcoat: 0.92,
    clearcoatRoughness: 0.07
  });
  attachWashShader(glossBlackTrim, washUniforms);

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf2,
    metalness: 0.96,
    roughness: 0.07
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe8f4ff,
    emissiveIntensity: 2.3,
    roughness: 0.1
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.9,
    roughness: 0.14
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.85
  });

  return { paintMat, glassMat, glossBlackTrim, chromeMat, headlightMat, taillightMat, interiorMat };
}

/**
 * =========================================================================
 * CAR 1: 2025 BLACK CADILLAC CTS (Curved Lofted Luxury Sport Sedan)
 * =========================================================================
 */
export function buildCadillacCTS(washUniforms) {
  const car = new THREE.Group();
  const dims = new THREE.Vector3(1.94, 1.44, 4.92);
  const mats = createSharedCarMaterials(washUniforms, 0x050608);

  // Smoothly tapered curved lower body shell (Z: -2.44 rear to +2.46 front)
  const lowerStations = [
    { z: -2.44, halfW: 0.72, botY: 0.28, midY: 0.62, topY: 0.90, crownY: 0.95, tuckX: 0.14 },
    { z: -2.22, halfW: 0.88, botY: 0.23, midY: 0.66, topY: 0.96, crownY: 1.01, tuckX: 0.12 },
    { z: -1.45, halfW: 0.96, botY: 0.20, midY: 0.68, topY: 0.99, crownY: 1.03, tuckX: 0.11 }, // Rear haunch flare
    { z: -0.20, halfW: 0.93, botY: 0.20, midY: 0.67, topY: 0.98, crownY: 1.02, tuckX: 0.10 }, // Sculpted waist
    { z:  1.15, halfW: 0.95, botY: 0.20, midY: 0.65, topY: 0.94, crownY: 1.00, tuckX: 0.10 }, // Front fender flare
    { z:  1.88, halfW: 0.90, botY: 0.21, midY: 0.60, topY: 0.84, crownY: 0.91, tuckX: 0.12 },
    { z:  2.32, halfW: 0.78, botY: 0.22, midY: 0.54, topY: 0.73, crownY: 0.78, tuckX: 0.16 },
    { z:  2.46, halfW: 0.62, botY: 0.25, midY: 0.48, topY: 0.65, crownY: 0.69, tuckX: 0.20 }
  ];
  car.add(buildLoftedShell(lowerStations, mats.paintMat, true));

  // Smoothly tapered fastback sedan greenhouse cabin (glass + painted roof cap)
  const cabinGlassStations = [
    { z: -1.68, halfW: 0.74, botY: 0.96, midY: 1.04, topY: 1.08, crownY: 1.11, tuckX: 0.15 },
    { z: -1.16, halfW: 0.74, botY: 0.97, midY: 1.19, topY: 1.32, crownY: 1.38, tuckX: 0.22 },
    { z: -0.35, halfW: 0.75, botY: 0.97, midY: 1.22, topY: 1.37, crownY: 1.44, tuckX: 0.24 },
    { z:  0.42, halfW: 0.74, botY: 0.96, midY: 1.19, topY: 1.33, crownY: 1.39, tuckX: 0.24 },
    { z:  1.12, halfW: 0.73, botY: 0.93, midY: 0.97, topY: 1.00, crownY: 1.03, tuckX: 0.16 }
  ];
  car.add(buildLoftedShell(cabinGlassStations, mats.glassMat, true));

  // Sleek painted roof panel arching over the glass greenhouse
  const roofCapStations = [
    { z: -1.24, halfW: 0.59, botY: 1.28, midY: 1.32, topY: 1.35, crownY: 1.39, tuckX: 0.10 },
    { z: -0.35, halfW: 0.61, botY: 1.35, midY: 1.39, topY: 1.42, crownY: 1.46, tuckX: 0.10 },
    { z:  0.44, halfW: 0.59, botY: 1.31, midY: 1.34, topY: 1.37, crownY: 1.41, tuckX: 0.10 }
  ];
  car.add(buildLoftedShell(roofCapStations, mats.paintMat, true));

  // Interior seats & dashboard silhouette
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.22, 0.46), mats.interiorMat);
  dash.position.set(0, 1.0, 0.55);
  car.add(dash);
  [-0.34, 0.34].forEach((sx) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.32), mats.interiorMat);
    seat.position.set(sx, 1.06, -0.15);
    seat.rotation.x = -0.18;
    car.add(seat);
  });

  // Chrome beltline window trim along both sides
  [-0.76, 0.76].forEach((x) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.026, 2.15), mats.chromeMat);
    trim.position.set(x, 0.98, -0.22);
    car.add(trim);
  });

  // Signature Cadillac Shield Front Mesh Grille
  const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.31, 0.08), mats.chromeMat);
  grilleFrame.position.set(0, 0.50, 2.45);
  car.add(grilleFrame);
  const grilleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.25, 0.09), mats.glossBlackTrim);
  grilleMesh.position.set(0, 0.50, 2.455);
  car.add(grilleMesh);

  // Cadillac Crest Emblem
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.03), mats.chromeMat);
  crest.position.set(0, 0.53, 2.50);
  car.add(crest);

  // Lower front splitter intake
  const lowerIntake = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.11, 0.08), mats.glossBlackTrim);
  lowerIntake.position.set(0, 0.28, 2.43);
  car.add(lowerIntake);

  // Signature Cadillac VERTICAL LED DRL blades + slim horizontal LED headlights
  [-0.64, 0.64].forEach((x) => {
    const vBlade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.07), mats.headlightMat);
    vBlade.position.set(x, 0.52, 2.41);
    vBlade.rotation.y = x > 0 ? -0.22 : 0.22;
    car.add(vBlade);
    const hBeam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.12), mats.headlightMat);
    hBeam.position.set(x * 0.96, 0.67, 2.34);
    hBeam.rotation.y = x > 0 ? -0.28 : 0.28;
    car.add(hBeam);
  });

  // Signature Cadillac VERTICAL L-shaped LED Taillights
  [-0.72, 0.72].forEach((x) => {
    const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.36, 0.07), mats.taillightMat);
    tailV.position.set(x, 0.72, -2.42);
    tailV.rotation.y = x > 0 ? 0.18 : -0.18;
    car.add(tailV);
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.07), mats.taillightMat);
    tailH.position.set(x * 0.84, 0.87, -2.43);
    car.add(tailH);
  });

  // Subtle rear decklid lip spoiler
  const lipSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 0.12), mats.paintMat);
  lipSpoiler.position.set(0, 0.97, -2.36);
  car.add(lipSpoiler);

  // Rear diffuser + dual trapezoidal chrome exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.14, 0.1), mats.glossBlackTrim);
  diffuser.position.set(0, 0.29, -2.43);
  car.add(diffuser);
  [-0.50, 0.50].forEach((x) => {
    const exhaust = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.09), mats.chromeMat);
    exhaust.position.set(x, 0.29, -2.46);
    car.add(exhaust);
  });

  // Sculpted side mirrors
  [-0.96, 0.96].forEach((x) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), mats.paintMat);
    mirror.position.set(x, 1.0, 0.56);
    car.add(mirror);
  });

  // Wheel arches + 19" 10-spoke luxury sport wheels
  const wheelCoords = [
    [-0.86, 0.36, 1.46], [0.86, 0.36, 1.46],
    [-0.86, 0.36, -1.44], [0.86, 0.36, -1.44]
  ];
  const wheels = [];
  wheelCoords.forEach(([wx, wy, wz]) => {
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.41, 0.41, 0.32, 24),
      new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.95 })
    );
    arch.rotation.z = Math.PI / 2;
    arch.position.set(wx * 0.88, wy, wz);
    car.add(arch);

    const w = createWheel({
      radius: 0.36,
      width: 0.24,
      spokeCount: 10,
      caliperColor: 0x94a3b8,
      rimColor: 0x3b4252
    });
    w.position.set(wx, wy, wz);
    if (wx < 0) w.rotation.y = Math.PI;
    car.add(w);
    wheels.push(w);
  });

  return { group: car, dims, wheels, name: '2025 Cadillac CTS', id: 'cts' };
}

/**
 * =========================================================================
 * CAR 2: 2020 BLACK CORVETTE STINGRAY (C8 Mid-Engine Curved Lofted Supercar)
 * =========================================================================
 */
export function buildCorvetteStingray(washUniforms) {
  const car = new THREE.Group();
  const dims = new THREE.Vector3(1.98, 1.24, 4.66);
  const mats = createSharedCarMaterials(washUniforms, 0x040507);

  // Low, sculpted, tapered mid-engine C8 Stingray wedge body (Z: -2.33 rear to +2.33 front)
  const stingrayBodyStations = [
    { z: -2.33, halfW: 0.82, botY: 0.22, midY: 0.58, topY: 0.86, crownY: 0.90, tuckX: 0.14 },
    { z: -2.05, halfW: 0.94, botY: 0.18, midY: 0.62, topY: 0.91, crownY: 0.95, tuckX: 0.12 },
    { z: -1.35, halfW: 0.99, botY: 0.16, midY: 0.64, topY: 0.93, crownY: 0.96, tuckX: 0.14 }, // Wide rear haunches
    { z: -0.35, halfW: 0.94, botY: 0.16, midY: 0.58, topY: 0.86, crownY: 0.90, tuckX: 0.14 }, // Boomerang waist
    { z:  0.75, halfW: 0.92, botY: 0.16, midY: 0.56, topY: 0.81, crownY: 0.85, tuckX: 0.13 },
    { z:  1.42, halfW: 0.94, botY: 0.16, midY: 0.54, topY: 0.76, crownY: 0.79, tuckX: 0.15 }, // Front fender peak
    { z:  1.96, halfW: 0.83, botY: 0.17, midY: 0.44, topY: 0.60, crownY: 0.64, tuckX: 0.18 },
    { z:  2.24, halfW: 0.68, botY: 0.18, midY: 0.36, topY: 0.47, crownY: 0.50, tuckX: 0.22 },
    { z:  2.35, halfW: 0.48, botY: 0.20, midY: 0.31, topY: 0.39, crownY: 0.41, tuckX: 0.24 }  // Sharp C8 nose tip!
  ];
  car.add(buildLoftedShell(stingrayBodyStations, mats.paintMat, true));

  // Forward-shifted fighter-jet C8 teardrop glass canopy
  const stingrayCanopyStations = [
    { z: -0.58, halfW: 0.68, botY: 0.88, midY: 1.04, topY: 1.14, crownY: 1.19, tuckX: 0.24 },
    { z:  0.08, halfW: 0.70, botY: 0.86, midY: 1.07, topY: 1.18, crownY: 1.24, tuckX: 0.26 },
    { z:  0.65, halfW: 0.66, botY: 0.82, midY: 0.98, topY: 1.07, crownY: 1.12, tuckX: 0.26 },
    { z:  1.22, halfW: 0.60, botY: 0.78, midY: 0.81, topY: 0.84, crownY: 0.86, tuckX: 0.18 }
  ];
  car.add(buildLoftedShell(stingrayCanopyStations, mats.glassMat, true));

  // Painted C8 Targa roof panel + rear flying buttresses flanking the engine glass
  const targaRoofStations = [
    { z: -0.46, halfW: 0.53, botY: 1.15, midY: 1.18, topY: 1.20, crownY: 1.24, tuckX: 0.12 },
    { z:  0.08, halfW: 0.55, botY: 1.17, midY: 1.20, topY: 1.23, crownY: 1.26, tuckX: 0.12 },
    { z:  0.54, halfW: 0.51, botY: 1.08, midY: 1.11, topY: 1.13, crownY: 1.16, tuckX: 0.12 }
  ];
  car.add(buildLoftedShell(targaRoofStations, mats.paintMat, true));

  // Flying buttress nacelles behind cockpit (classic C8 Stingray silhouette)
  [-0.56, 0.56].forEach((bx) => {
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.18), mats.paintMat);
    buttress.position.set(bx, 1.02, -1.08);
    buttress.rotation.x = -0.17;
    car.add(buttress);
  });

  // Sloped clear rear glass hatch over the 2020 LT2 6.2L V8 engine bay!
  const engineWindow = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.03, 1.12),
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1018,
      roughness: 0.04,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.42
    })
  );
  engineWindow.position.set(0, 1.02, -1.16);
  engineWindow.rotation.x = -0.16;
  car.add(engineWindow);

  // Visible LT2 6.2L V8 Engine with iconic 2020 Stingray Edge Red engine cover
  const engineBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.20, 0.80),
    new THREE.MeshStandardMaterial({ color: 0x2d323b, metalness: 0.82, roughness: 0.35 })
  );
  engineBlock.position.set(0, 0.84, -1.16);
  car.add(engineBlock);
  const lt2RedCover = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.08, 0.68),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.42, roughness: 0.26 })
  );
  lt2RedCover.position.set(0, 0.94, -1.16);
  car.add(lt2RedCover);

  // Iconic C8 Stingray Boomerang Side Air Intake Scoops
  [-0.95, 0.95].forEach((x) => {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.72), mats.glossBlackTrim);
    scoop.position.set(x, 0.54, -0.42);
    car.add(scoop);

    const boomerang = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.09), mats.glossBlackTrim);
    boomerang.position.set(x * 1.01, 0.56, -0.09);
    boomerang.rotation.x = 0.32;
    car.add(boomerang);
  });

  // Sleek 2020 Stingray Z51 Front Splitter + Dual Corner Radiator Intakes
  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.04, 0.28), mats.glossBlackTrim);
  frontSplitter.position.set(0, 0.17, 2.24);
  car.add(frontSplitter);
  [-0.48, 0.48].forEach((x) => {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.17, 0.08), mats.glossBlackTrim);
    intake.position.set(x, 0.29, 2.28);
    intake.rotation.y = x > 0 ? -0.26 : 0.26;
    car.add(intake);
  });

  // Sharp Swept-Back Angular C8 LED Headlights
  [-0.64, 0.64].forEach((x) => {
    const hLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.44), mats.headlightMat);
    hLight.position.set(x, 0.56, 1.94);
    hLight.rotation.y = x > 0 ? -0.34 : 0.34;
    hLight.rotation.x = 0.25;
    car.add(hLight);
  });

  // 2020 Stingray Z51 Low-Profile Sculpted Pedestal Rear Spoiler
  const z51Wing = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.042, 0.22), mats.paintMat);
  z51Wing.position.set(0, 1.03, -2.26);
  z51Wing.rotation.x = -0.05;
  z51Wing.castShadow = true;
  car.add(z51Wing);
  [-0.78, 0.78].forEach((x) => {
    const endPylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.16), mats.paintMat);
    endPylon.position.set(x, 0.95, -2.25);
    car.add(endPylon);
  });

  // Quad Angular C8 Rear Taillights
  [-0.68, -0.44, 0.44, 0.68].forEach((x) => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.075, 0.06), mats.taillightMat);
    tail.position.set(x, 0.72, -2.33);
    car.add(tail);
  });

  // Rear Diffuser + Iconic 2020 Stingray CORNER-MOUNTED QUAD SQUARE EXHAUST TIPS!
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.20, 0.12), mats.glossBlackTrim);
  rearDiffuser.position.set(0, 0.29, -2.33);
  car.add(rearDiffuser);
  [-0.66, -0.52, 0.52, 0.66].forEach((px) => {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.075, 0.12), mats.chromeMat);
    tip.position.set(px, 0.29, -2.37);
    car.add(tip);
  });

  // Aerodynamic side mirrors
  [-0.94, 0.94].forEach((x) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.075, 0.13), mats.paintMat);
    mirror.position.set(x, 0.87, 0.62);
    car.add(mirror);
  });

  // Staggered 19"/20" 2020 Stingray 5-Open-Spoke Trident Alloy Wheels + Edge Red Calipers
  const wheelSpecs = [
    { pos: [-0.88, 0.35, 1.38], r: 0.35, w: 0.25 },
    { pos: [0.88, 0.35, 1.38], r: 0.35, w: 0.25 },
    { pos: [-0.92, 0.37, -1.36], r: 0.37, w: 0.30 },
    { pos: [0.92, 0.37, -1.36], r: 0.37, w: 0.30 }
  ];
  const wheels = [];
  wheelSpecs.forEach(({ pos: [wx, wy, wz], r, w }) => {
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.05, r + 0.05, w + 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.95 })
    );
    arch.rotation.z = Math.PI / 2;
    arch.position.set(wx * 0.88, wy, wz);
    car.add(arch);

    const wheel = createWheel({
      radius: r,
      width: w,
      spokeCount: 5,
      splitSpokes: true,
      caliperColor: 0xdc2626,
      rimColor: 0x2a2f3a
    });
    wheel.position.set(wx, wy, wz);
    if (wx < 0) wheel.rotation.y = Math.PI;
    car.add(wheel);
    wheels.push(wheel);
  });

  return { group: car, dims, wheels, name: '2020 Corvette Stingray', id: 'stingray' };
}
