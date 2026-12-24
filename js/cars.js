import * as THREE from 'three';

/**
 * Attaches the custom real-time Dirt / Soap Foam / Water Beads wash shader
 * to any MeshPhysicalMaterial so every car panel responds physically to washing.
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

        // 1. Apply realistic road dust & lower-body grime while preserving sleek BLACK paint identity
        float lowerBias = smoothstep(0.95, 0.15, vWashLocalPos.y);
        vec3 dustCol = mix(vec3(0.16, 0.14, 0.12), vec3(0.32, 0.27, 0.21), n1);
        float splatter = smoothstep(0.22, 0.82, n1 * 0.65 + n2 * 0.35);
        float dirtMask = smoothstep(0.08, 0.92, wDirt * (0.45 + 0.55 * splatter));
        float dirtStrength = mix(0.34, 0.62, lowerBias);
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
        // Deepen base black for "wet-look" obsidian candy gloss
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, ceramicMask * 0.75);
        // Subtle SiO2 rainbow/sapphire shimmer at grazing reflection angles
        float shimmerWave = 0.5 + 0.5 * sin(vWashLocalPos.z * 5.0 + vWashLocalPos.x * 4.0 + uTime * 1.6);
        vec3 ceramicSheen = mix(vec3(0.06, 0.22, 0.36), vec3(0.22, 0.12, 0.34), shimmerWave);
        diffuseColor.rgb += ceramicSheen * ceramicMask * 0.22;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Clean dry black paint = ultra-gloss mirror; ceramic = liquid-glass showroom mirror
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
        // Water droplets slightly break up the mirror clearcoat until dried
        float ccRough = mix(clearcoatRoughnessFactor, 0.22, wWet * (1.0 - ccSuppress) * 0.75);
        float ccCeramic = smoothstep(0.12, 0.85, wCeramic) * (1.0 - ccSuppress);
        clearcoatRoughnessFactor = mix(ccRough, 0.006, ccCeramic);`
      );
  };
  material.needsUpdate = true;
}

/**
 * Helper to create a sculpted multi-spoke alloy wheel with tire, brake disc, and caliper
 */
function createWheel({ radius = 0.36, width = 0.25, spokeCount = 10, caliperColor = 0xdc2626, rimColor = 0x22262e, washUniforms }) {
  const wheel = new THREE.Group();

  // Tire (hollow outer sidewall + tread so rim spokes & calipers are fully visible!)
  const tireMat = new THREE.MeshPhysicalMaterial({
    color: 0x111317,
    roughness: 0.78,
    metalness: 0.05,
    clearcoat: 0.12,
    clearcoatRoughness: 0.6
  });

  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 28, 1, true),
    tireMat
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  // Rounded tire shoulder rings
  const torusGeo = new THREE.TorusGeometry(radius * 0.84, radius * 0.16, 12, 28);
  const torusOut = new THREE.Mesh(torusGeo, tireMat);
  torusOut.rotation.y = Math.PI / 2;
  torusOut.position.x = width * 0.34;
  wheel.add(torusOut);

  const torusIn = torusOut.clone();
  torusIn.position.x = -width * 0.34;
  wheel.add(torusIn);

  // Open alloy rim barrel (openEnded = true so brake rotor & red caliper show through spokes!)
  const rimRadius = radius * 0.72;
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: rimColor,
    roughness: 0.16,
    metalness: 0.94,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08
  });

  const rimBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.88, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x0d0f13, roughness: 0.45, metalness: 0.8, side: THREE.DoubleSide })
  );
  rimBarrel.rotation.z = Math.PI / 2;
  wheel.add(rimBarrel);

  // Dark inner backplate behind the brake rotor
  const backPlate = new THREE.Mesh(
    new THREE.CircleGeometry(rimRadius * 0.96, 20),
    new THREE.MeshStandardMaterial({ color: 0x090a0d, roughness: 0.8, side: THREE.DoubleSide })
  );
  backPlate.rotation.y = Math.PI / 2;
  backPlate.position.x = -width * 0.18;
  wheel.add(backPlate);

  // Outer lip ring
  const lipRing = new THREE.Mesh(
    new THREE.TorusGeometry(rimRadius, 0.018, 8, 28),
    rimMat
  );
  lipRing.rotation.y = Math.PI / 2;
  lipRing.position.x = width * 0.42;
  wheel.add(lipRing);

  // Center hub cap
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.05, 16), rimMat);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = width * 0.39;
  wheel.add(hub);

  // Forged alloy spokes
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, rimRadius * 0.92, 0.022),
      rimMat
    );
    spoke.position.set(
      width * 0.37,
      Math.cos(a) * rimRadius * 0.48,
      Math.sin(a) * rimRadius * 0.48
    );
    spoke.rotation.x = a;
    wheel.add(spoke);
  }

  // Slotted metallic brake rotor clearly visible behind spokes
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimRadius * 0.78, rimRadius * 0.78, 0.024, 24),
    new THREE.MeshStandardMaterial({ color: 0xb8c2ce, roughness: 0.25, metalness: 0.9 })
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = width * 0.16;
  wheel.add(rotor);

  // Brake caliper (bright red Brembo on Z06, metallic silver on CTS)
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, rimRadius * 0.56, 0.105),
    new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.22, metalness: 0.55 })
  );
  caliper.position.set(width * 0.22, 0.04, -rimRadius * 0.54);
  wheel.add(caliper);

  return wheel;
}

/**
 * Helper: Creates a sleek extruded side-profile body shell with smooth bevels
 */
function createExtrudedProfile(points, width, bevelSize, material) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevelSize * 2,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.85,
    bevelSegments: 5,
    curveSegments: 16
  });
  // Rotate so X is width, Y is height, Z is length (+Z = front)
  geo.center();
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createSharedCarMaterials(washUniforms, paintTint = 0x050608) {
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintTint,
    metalness: 0.82,
    roughness: 0.055,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    reflectivity: 1.0,
    envMapIntensity: 1.55
  });
  attachWashShader(paintMat, washUniforms);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x080d14,
    metalness: 0.15,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.82,
    envMapIntensity: 1.7
  });
  attachWashShader(glassMat, washUniforms);

  const glossBlackTrim = new THREE.MeshPhysicalMaterial({
    color: 0x0a0b0e,
    metalness: 0.5,
    roughness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08
  });
  attachWashShader(glossBlackTrim, washUniforms);

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf2,
    metalness: 0.96,
    roughness: 0.08
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe8f4ff,
    emissiveIntensity: 2.2,
    roughness: 0.1
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.8,
    roughness: 0.15
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x17181c,
    roughness: 0.85
  });

  return { paintMat, glassMat, glossBlackTrim, chromeMat, headlightMat, taillightMat, interiorMat };
}

/**
 * =========================================================================
 * CAR 1: 2025 BLACK CADILLAC CTS (Obsidian Black Metallic Sport Sedan)
 * =========================================================================
 */
export function buildCadillacCTS(washUniforms) {
  const car = new THREE.Group();
  const dims = new THREE.Vector3(1.92, 1.44, 4.92);
  const mats = createSharedCarMaterials(washUniforms, 0x050608);

  // Lower body sculpted chassis profile (Z: -2.42 rear to +2.44 front)
  const lowerProfile = [
    [-2.40, 0.24],
    [-2.44, 0.56],
    [-2.34, 0.94],
    [-1.65, 0.98],
    [-1.40, 0.98],
    [0.95, 0.98],
    [1.42, 0.94],
    [2.16, 0.82],
    [2.42, 0.64],
    [2.44, 0.34],
    [2.32, 0.22],
    [-2.25, 0.22]
  ];
  const lowerBody = createExtrudedProfile(lowerProfile, 1.82, 0.09, mats.paintMat);
  lowerBody.position.set(0, 0.60, 0.0);
  car.add(lowerBody);

  // Sculpted hood power-dome crease
  const hoodDome = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.07, 1.38),
    mats.paintMat
  );
  hoodDome.position.set(0, 0.97, 1.42);
  hoodDome.rotation.x = 0.09;
  car.add(hoodDome);

  // Sleek fastback sedan greenhouse cabin
  const cabinProfile = [
    [-1.68, 0.94],
    [-1.15, 1.34],
    [-0.25, 1.41],
    [0.42, 1.36],
    [1.12, 0.94]
  ];
  const cabinRoof = createExtrudedProfile(cabinProfile, 1.44, 0.08, mats.paintMat);
  cabinRoof.position.set(0, 1.15, -0.22);
  car.add(cabinRoof);

  // Tinted glass wrap (windshield, side windows, rear glass)
  const glassProfile = [
    [-1.60, 0.96],
    [-1.10, 1.31],
    [-0.26, 1.37],
    [0.39, 1.32],
    [1.06, 0.96]
  ];
  const glassShell = createExtrudedProfile(glassProfile, 1.49, 0.04, mats.glassMat);
  glassShell.position.set(0, 1.14, -0.22);
  car.add(glassShell);

  // Interior cabin silhouette (seats + dash)
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, 0.5), mats.interiorMat);
  dash.position.set(0, 0.98, 0.56);
  car.add(dash);
  [-0.36, 0.36].forEach((sx) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.34), mats.interiorMat);
    seat.position.set(sx, 1.02, -0.15);
    seat.rotation.x = -0.18;
    car.add(seat);
  });

  // Chrome window trim strips along both sides
  [-0.755, 0.755].forEach((x) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.028, 2.2), mats.chromeMat);
    trim.position.set(x, 0.96, -0.22);
    car.add(trim);
  });

  // Signature Cadillac Shield Front Mesh Grille (proud of beveled nose!)
  const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.35, 0.07), mats.chromeMat);
  grilleFrame.position.set(0, 0.56, 2.51);
  car.add(grilleFrame);
  const grilleMesh = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.29, 0.08), mats.glossBlackTrim);
  grilleMesh.position.set(0, 0.56, 2.515);
  car.add(grilleMesh);

  // Cadillac Crest Emblem on front grille
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.085, 0.03), mats.chromeMat);
  crest.position.set(0, 0.59, 2.56);
  car.add(crest);

  // Lower front splitter intake
  const lowerIntake = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.08), mats.glossBlackTrim);
  lowerIntake.position.set(0, 0.30, 2.50);
  car.add(lowerIntake);

  // Signature Cadillac VERTICAL LED DRL blades + horizontal slim headlights
  [-0.78, 0.78].forEach((x) => {
    const vBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.06), mats.headlightMat);
    vBlade.position.set(x, 0.57, 2.49);
    car.add(vBlade);
    const hBeam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.07), mats.headlightMat);
    hBeam.position.set(x * 0.85, 0.74, 2.45);
    car.add(hBeam);
  });

  // Signature Cadillac VERTICAL LED Taillights
  [-0.80, 0.80].forEach((x) => {
    const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), mats.taillightMat);
    tailV.position.set(x, 0.76, -2.51);
    car.add(tailV);
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.06, 0.06), mats.taillightMat);
    tailH.position.set(x * 0.86, 0.91, -2.51);
    car.add(tailH);
  });

  // Subtle rear decklid lip spoiler
  const lipSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.04, 0.12), mats.paintMat);
  lipSpoiler.position.set(0, 1.0, -2.42);
  car.add(lipSpoiler);

  // Rear diffuser + dual trapezoidal chrome exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.16, 0.1), mats.glossBlackTrim);
  diffuser.position.set(0, 0.29, -2.51);
  car.add(diffuser);
  [-0.56, 0.56].forEach((x) => {
    const exhaust = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.09), mats.chromeMat);
    exhaust.position.set(x, 0.28, -2.54);
    car.add(exhaust);
  });

  // Side mirrors
  [-0.96, 0.96].forEach((x) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), mats.paintMat);
    mirror.position.set(x, 0.98, 0.55);
    car.add(mirror);
  });

  // Dark wheel well recesses
  const wheelCoords = [
    [-0.86, 0.36, 1.48], [0.86, 0.36, 1.48],
    [-0.86, 0.36, -1.44], [0.86, 0.36, -1.44]
  ];
  const wheels = [];
  wheelCoords.forEach(([wx, wy, wz]) => {
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.41, 0.41, 0.32, 20),
      new THREE.MeshStandardMaterial({ color: 0x090a0c, roughness: 0.95 })
    );
    arch.rotation.z = Math.PI / 2;
    arch.position.set(wx * 0.9, wy, wz);
    car.add(arch);

    const w = createWheel({
      radius: 0.36,
      width: 0.24,
      spokeCount: 10,
      caliperColor: 0x94a3b8,
      rimColor: 0x3b4252,
      washUniforms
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
 * CAR 2: BLACK C8 CORVETTE Z06 (Carbon Flash Metallic Mid-Engine Supercar)
 * =========================================================================
 */
export function buildCorvetteZ06(washUniforms) {
  const car = new THREE.Group();
  const dims = new THREE.Vector3(2.04, 1.24, 4.72);
  const mats = createSharedCarMaterials(washUniforms, 0x040507);

  // Low, wide, razor-sharp wedge mid-engine supercar body profile
  const z06LowerProfile = [
    [-2.32, 0.20],
    [-2.36, 0.54],
    [-2.24, 0.88],
    [-1.45, 0.92],
    [-0.45, 0.88],
    [0.85, 0.84],
    [1.65, 0.72],
    [2.18, 0.54],
    [2.36, 0.34],
    [2.28, 0.16],
    [-2.20, 0.17]
  ];
  const lowerBody = createExtrudedProfile(z06LowerProfile, 1.96, 0.085, mats.paintMat);
  lowerBody.position.set(0, 0.52, 0.0);
  car.add(lowerBody);

  // Muscular flared rear fender haunches (signature widebody Z06 stance!)
  [-0.88, 0.88].forEach((x) => {
    const haunch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 1.75), mats.paintMat);
    haunch.position.set(x, 0.72, -1.22);
    car.add(haunch);
  });

  // Forward-shifted fighter-jet teardrop canopy
  const z06CabinProfile = [
    [-1.55, 0.86],
    [-0.62, 1.17],
    [0.12, 1.21],
    [0.72, 1.08],
    [1.24, 0.80]
  ];
  const cabinRoof = createExtrudedProfile(z06CabinProfile, 1.36, 0.07, mats.paintMat);
  cabinRoof.position.set(0, 1.01, -0.04);
  car.add(cabinRoof);

  // Heavily raked fighter-jet windshield & side glass
  const z06GlassProfile = [
    [-0.48, 0.88],
    [-0.25, 1.15],
    [0.12, 1.19],
    [0.68, 1.06],
    [1.18, 0.81]
  ];
  const cabinGlass = createExtrudedProfile(z06GlassProfile, 1.40, 0.035, mats.glassMat);
  cabinGlass.position.set(0, 1.01, 0.05);
  car.add(cabinGlass);

  // Sloped clear rear engine-bay window showing the LT6 5.5L V8!
  const engineWindow = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.03, 1.12),
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1018,
      roughness: 0.04,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.42
    })
  );
  engineWindow.position.set(0, 0.99, -1.18);
  engineWindow.rotation.x = -0.17;
  car.add(engineWindow);

  // Visible LT6 Flat-Plane Crank V8 Engine with iconic RED intake manifolds!
  const engineBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.22, 0.82),
    new THREE.MeshStandardMaterial({ color: 0x333842, metalness: 0.8, roughness: 0.35 })
  );
  engineBlock.position.set(0, 0.81, -1.18);
  car.add(engineBlock);
  [-0.2, 0.2].forEach((ex) => {
    const redManifold = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.1, 0.72),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.45, roughness: 0.28 })
    );
    redManifold.position.set(ex, 0.91, -1.18);
    car.add(redManifold);
  });

  // Iconic Z06 Boomerang Side Air Intake Scoops + Wishbone Blades
  [-0.99, 0.99].forEach((x) => {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.78), mats.glossBlackTrim);
    scoop.position.set(x, 0.56, -0.42);
    car.add(scoop);

    const wishbone = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.58), mats.paintMat);
    wishbone.position.set(x * 1.01, 0.58, -0.42);
    wishbone.rotation.x = 0.22;
    car.add(wishbone);
  });

  // Aggressive Carbon Front Splitter + Corner Dive Planes (Canards)
  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.045, 0.36), mats.glossBlackTrim);
  frontSplitter.position.set(0, 0.18, 2.28);
  car.add(frontSplitter);
  [-0.96, 0.96].forEach((x) => {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.22), mats.glossBlackTrim);
    canard.position.set(x, 0.31, 2.24);
    canard.rotation.z = x > 0 ? 0.35 : -0.35;
    car.add(canard);
  });

  // Deep Front Radiator Intakes
  [-0.54, 0.54].forEach((x) => {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.22, 0.08), mats.glossBlackTrim);
    intake.position.set(x, 0.33, 2.41);
    car.add(intake);
  });

  // Sharp Swept-Back Angular Corvette LED Headlights
  [-0.76, 0.76].forEach((x) => {
    const hLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.065, 0.44), mats.headlightMat);
    hLight.position.set(x, 0.62, 2.08);
    hLight.rotation.y = x > 0 ? -0.32 : 0.32;
    hLight.rotation.x = 0.22;
    car.add(hLight);
  });

  // Z07 High Rear Carbon Wing Spoiler
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.045, 0.28), mats.glossBlackTrim);
  wingBlade.position.set(0, 1.12, -2.34);
  wingBlade.rotation.x = -0.08;
  wingBlade.castShadow = true;
  car.add(wingBlade);
  [-0.97, 0.97].forEach((x) => {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.34), mats.glossBlackTrim);
    endplate.position.set(x, 1.12, -2.34);
    car.add(endplate);
  });
  [-0.46, 0.46].forEach((x) => {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.18), mats.glossBlackTrim);
    pylon.position.set(x, 0.98, -2.30);
    car.add(pylon);
  });

  // Quad Angular Corvette Rear Taillights
  [-0.78, -0.52, 0.52, 0.78].forEach((x) => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.06), mats.taillightMat);
    tail.position.set(x, 0.74, -2.43);
    car.add(tail);
  });

  // Rear Carbon Diffuser + Iconic CENTER-MOUNTED QUAD TITANIUM EXHAUST PIPES!
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.12), mats.glossBlackTrim);
  rearDiffuser.position.set(0, 0.28, -2.43);
  car.add(rearDiffuser);

  const pipeGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.12, 16);
  [-0.18, -0.06, 0.06, 0.18].forEach((px) => {
    const pipe = new THREE.Mesh(pipeGeo, mats.chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(px, 0.27, -2.47);
    car.add(pipe);
  });

  // Aerodynamic side mirrors
  [-0.98, 0.98].forEach((x) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.13), mats.paintMat);
    mirror.position.set(x, 0.87, 0.62);
    car.add(mirror);
  });

  // Staggered 20"/21" Z06 Forged Spider-Spoke Wheels with RED Brembo Calipers
  const wheelSpecs = [
    { pos: [-0.93, 0.35, 1.38], r: 0.35, w: 0.26 },
    { pos: [0.93, 0.35, 1.38], r: 0.35, w: 0.26 },
    { pos: [-0.96, 0.37, -1.36], r: 0.37, w: 0.31 },
    { pos: [0.96, 0.37, -1.36], r: 0.37, w: 0.31 }
  ];
  const wheels = [];
  wheelSpecs.forEach(({ pos: [wx, wy, wz], r, w }) => {
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.05, r + 0.05, w + 0.08, 20),
      new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.95 })
    );
    arch.rotation.z = Math.PI / 2;
    arch.position.set(wx * 0.88, wy, wz);
    car.add(arch);

    const wheel = createWheel({
      radius: r,
      width: w,
      spokeCount: 12,
      caliperColor: 0xdc2626,
      rimColor: 0x1e222a,
      washUniforms
    });
    wheel.position.set(wx, wy, wz);
    if (wx < 0) wheel.rotation.y = Math.PI;
    car.add(wheel);
    wheels.push(wheel);
  });

  return { group: car, dims, wheels, name: 'Corvette Z06', id: 'z06' };
}
