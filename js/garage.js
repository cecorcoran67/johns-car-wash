import * as THREE from 'three';
import {
  createStuccoTextures,
  createShingleTextures,
  createGarageDoorTextures,
  createConcreteTextures,
  createGrassTexture,
  createCorvetteEmblemTexture
} from './textures.js';

/**
 * Builds the 3D suburban home garage & driveway environment faithfully modeled
 * after the user's photo:
 *  - Golden-ochre stucco garage with mottled grey-brown hip shingle roof
 *  - White fascia, gutters, beige downspout, dark bronze wall sconce
 *  - Animated raised-panel tan garage door with white perimeter trim
 *  - Full garage interior housing the unlockable Black Z06 Corvette
 *  - Left-side fan palm / palmetto, trimmed boxwood hedge + wildflowers, white house corner
 *  - Lush dark green oak trees behind the roofline
 *  - Concrete driveway with dynamic wet/foamy runoff canvas
 */
export function buildGarageEnvironment(scene) {
  const envGroup = new THREE.Group();
  scene.add(envGroup);

  const stuccoTex = createStuccoTextures('#c8ae6e');
  const whiteStuccoTex = createStuccoTextures('#ecebe6');
  const shingleTex = createShingleTextures();
  const doorTex = createGarageDoorTextures();
  const concreteTex = createConcreteTextures();
  const grassTex = createGrassTexture();

  const stuccoMat = new THREE.MeshStandardMaterial({
    map: stuccoTex.map,
    bumpMap: stuccoTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.88,
    metalness: 0.02
  });

  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf2f3f0,
    roughness: 0.55,
    metalness: 0.05
  });

  const whiteStuccoMat = new THREE.MeshStandardMaterial({
    map: whiteStuccoTex.map,
    bumpMap: whiteStuccoTex.bumpMap,
    bumpScale: 0.02,
    roughness: 0.85
  });

  const shingleMat = new THREE.MeshStandardMaterial({
    map: shingleTex.map,
    bumpMap: shingleTex.bumpMap,
    bumpScale: 0.06,
    roughness: 0.92,
    metalness: 0.03
  });

  // =========================================================
  // 1. GROUND, LAWN & CONCRETE DRIVEWAY
  // =========================================================
  const lawnGeo = new THREE.PlaneGeometry(70, 70);
  const lawnMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    roughness: 0.95,
    metalness: 0.0
  });
  const lawn = new THREE.Mesh(lawnGeo, lawnMat);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.02;
  lawn.receiveShadow = true;
  envGroup.add(lawn);

  // Concrete driveway slab (extends from garage opening out toward player)
  const drivewayMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    bumpMap: concreteTex.bumpMap,
    bumpScale: 0.02,
    roughness: 0.84,
    metalness: 0.04
  });
  const driveway = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.08, 19.2), drivewayMat);
  driveway.position.set(0, -0.04, 5.1);
  driveway.receiveShadow = true;
  envGroup.add(driveway);

  // Dynamic Wetness & Foamy Runoff Overlay on the driveway under the car!
  const puddleCanvas = document.createElement('canvas');
  puddleCanvas.width = 512;
  puddleCanvas.height = 512;
  const puddleCtx = puddleCanvas.getContext('2d');
  puddleCtx.clearRect(0, 0, 512, 512);

  const puddleTex = new THREE.CanvasTexture(puddleCanvas);
  puddleTex.colorSpace = THREE.SRGBColorSpace;
  const puddleMat = new THREE.MeshPhysicalMaterial({
    map: puddleTex,
    transparent: true,
    opacity: 0.92,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    depthWrite: false
  });
  const puddleMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 8.2), puddleMat);
  puddleMesh.rotation.x = -Math.PI / 2;
  puddleMesh.position.set(0, 0.008, 2.2);
  puddleMesh.receiveShadow = true;
  envGroup.add(puddleMesh);

  // =========================================================
  // 2. GARAGE STRUCTURE (Z = -4.2 front wall, interior back to Z = -11.4)
  // =========================================================
  const garageZ = -4.2;
  const garageW = 7.8;
  const garageH = 3.55;
  const garageD = 7.4;
  const openingW = 5.1;
  const openingH = 2.48;

  const garageGroup = new THREE.Group();
  envGroup.add(garageGroup);

  // Interior garage concrete floor
  const garageFloor = new THREE.Mesh(
    new THREE.BoxGeometry(garageW - 0.1, 0.1, garageD),
    new THREE.MeshStandardMaterial({ color: 0x8b8a85, roughness: 0.72, metalness: 0.05 })
  );
  garageFloor.position.set(0, -0.03, garageZ - garageD / 2);
  garageFloor.receiveShadow = true;
  garageGroup.add(garageFloor);

  // Corvette Crossed-Flags Emblem inlaid at the front-center of the garage floor
  // Partially covered by the parked Corvette's nose until the Z06 rolls out to be washed!
  const emblemTex = createCorvetteEmblemTexture();
  const emblemMat = new THREE.MeshPhysicalMaterial({
    map: emblemTex,
    transparent: true,
    roughness: 0.24,
    metalness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    depthWrite: false
  });
  const floorEmblem = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 1.72), emblemMat);
  floorEmblem.rotation.x = -Math.PI / 2;
  floorEmblem.position.set(0, 0.024, garageZ - 0.92); // Front center just inside garage opening
  floorEmblem.receiveShadow = true;
  garageGroup.add(floorEmblem);

  // Front wall segments around garage opening
  const sidePierW = (garageW - openingW) / 2; // 1.35m each
  const leftPier = new THREE.Mesh(new THREE.BoxGeometry(sidePierW, garageH, 0.35), stuccoMat);
  leftPier.position.set(-(openingW / 2 + sidePierW / 2), garageH / 2, garageZ);
  leftPier.castShadow = true;
  leftPier.receiveShadow = true;
  garageGroup.add(leftPier);

  const rightPier = new THREE.Mesh(new THREE.BoxGeometry(sidePierW, garageH, 0.35), stuccoMat);
  rightPier.position.set(openingW / 2 + sidePierW / 2, garageH / 2, garageZ);
  rightPier.castShadow = true;
  rightPier.receiveShadow = true;
  garageGroup.add(rightPier);

  const headerH = garageH - openingH;
  const headerWall = new THREE.Mesh(new THREE.BoxGeometry(openingW, headerH, 0.35), stuccoMat);
  headerWall.position.set(0, openingH + headerH / 2, garageZ);
  headerWall.castShadow = true;
  headerWall.receiveShadow = true;
  garageGroup.add(headerWall);

  // Side and back walls
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, garageH, garageD), stuccoMat);
  leftWall.position.set(-garageW / 2 + 0.175, garageH / 2, garageZ - garageD / 2);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  garageGroup.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, garageH, garageD), stuccoMat);
  rightWall.position.set(garageW / 2 - 0.175, garageH / 2, garageZ - garageD / 2);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  garageGroup.add(rightWall);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(garageW, garageH, 0.35), stuccoMat);
  backWall.position.set(0, garageH / 2, garageZ - garageD);
  backWall.receiveShadow = true;
  garageGroup.add(backWall);

  // Interior drywall lining (lighter neutral garage interior)
  const interiorWallMat = new THREE.MeshStandardMaterial({ color: 0xd8d5cc, roughness: 0.9 });
  const backInterior = new THREE.Mesh(new THREE.PlaneGeometry(garageW - 0.7, garageH - 0.1), interiorWallMat);
  backInterior.position.set(0, garageH / 2, garageZ - garageD + 0.2);
  garageGroup.add(backInterior);

  // Interior ceiling
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(garageW - 0.4, garageD - 0.2),
    new THREE.MeshStandardMaterial({ color: 0xdad9d4, roughness: 0.92 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, garageH - 0.1, garageZ - garageD / 2);
  garageGroup.add(ceiling);

  // Interior LED shop light fixture + warm/cool spotlight on the Z06 inside!
  const shopLightBar = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.06, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8ea, emissiveIntensity: 2.2 })
  );
  shopLightBar.position.set(0, garageH - 0.16, garageZ - 3.6);
  garageGroup.add(shopLightBar);

  const garageInteriorLight = new THREE.PointLight(0xfff5e4, 14, 12, 1.5);
  garageInteriorLight.position.set(0, garageH - 0.4, garageZ - 3.4);
  garageGroup.add(garageInteriorLight);

  // Garage interior props: red rolling tool chest & detailing shelf on the back/right wall
  const toolChest = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.98, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.32, metalness: 0.65 })
  );
  toolChest.position.set(2.45, 0.49, garageZ - garageD + 0.6);
  garageGroup.add(toolChest);

  const shelfUnit = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.7, 0.48),
    new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6, metalness: 0.5 })
  );
  shelfUnit.position.set(-2.45, 0.85, garageZ - garageD + 0.55);
  garageGroup.add(shelfUnit);

  // Colorful car-care bottles on the shelf
  const bottleColors = [0x38bdf8, 0xf59e0b, 0xef4444, 0x22c55e, 0xe2e8f0];
  bottleColors.forEach((col, i) => {
    const b = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.06, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.3 })
    );
    b.position.set(-2.9 + i * 0.22, 1.82, garageZ - garageD + 0.55);
    garageGroup.add(b);
  });

  // White trim frame around garage door opening (matching the photo!)
  const trimDepth = 0.12;
  const trimThickness = 0.13;
  const topTrim = new THREE.Mesh(
    new THREE.BoxGeometry(openingW + trimThickness * 2, trimThickness, trimDepth),
    whiteTrimMat
  );
  topTrim.position.set(0, openingH + trimThickness / 2, garageZ + 0.17);
  garageGroup.add(topTrim);

  const leftTrim = new THREE.Mesh(
    new THREE.BoxGeometry(trimThickness, openingH, trimDepth),
    whiteTrimMat
  );
  leftTrim.position.set(-(openingW / 2 + trimThickness / 2), openingH / 2, garageZ + 0.17);
  garageGroup.add(leftTrim);

  const rightTrim = new THREE.Mesh(
    new THREE.BoxGeometry(trimThickness, openingH, trimDepth),
    whiteTrimMat
  );
  rightTrim.position.set(openingW / 2 + trimThickness / 2, openingH / 2, garageZ + 0.17);
  garageGroup.add(rightTrim);

  // Dark bronze outdoor wall sconce light to the right of the garage door (matching photo)
  const sconceMat = new THREE.MeshStandardMaterial({ color: 0x252320, roughness: 0.45, metalness: 0.7 });
  const sconce = new THREE.Group();
  const sconceBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 0.12), sconceMat);
  const sconceCap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.18), sconceMat);
  sconceCap.position.y = 0.17;
  const sconceGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.22, 0.13),
    new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xffd28a, emissiveIntensity: 0.5, roughness: 0.2 })
  );
  sconceGlass.position.z = 0.03;
  sconce.add(sconceBase, sconceCap, sconceGlass);
  sconce.position.set(openingW / 2 + 0.56, 2.02, garageZ + 0.22);
  garageGroup.add(sconce);

  // =========================================================
  // 3. ANIMATED GARAGE DOOR (4 articulated horizontal panels)
  // =========================================================
  const doorMat = new THREE.MeshStandardMaterial({
    map: doorTex.map,
    bumpMap: doorTex.bumpMap,
    bumpScale: 0.035,
    roughness: 0.65,
    metalness: 0.12
  });

  // Single smooth-sliding garage door mesh that lifts up & slides back under ceiling
  const garageDoor = new THREE.Mesh(new THREE.BoxGeometry(openingW - 0.02, openingH, 0.08), doorMat);
  garageDoor.position.set(0, openingH / 2, garageZ + 0.02);
  garageDoor.castShadow = true;
  garageDoor.receiveShadow = true;
  garageGroup.add(garageDoor);

  // =========================================================
  // 4. HIP SHINGLE ROOF + WHITE FASCIA + GUTTER + DOWNSPOUT
  // =========================================================
  const overhang = 0.48;
  const roofW = garageW + overhang * 2;
  const roofD = garageD + overhang * 2;
  const roofH = 2.15;
  const ridgeW = 2.1; // Hip roof flat ridge at top like the photo

  // Build custom hip-roof geometry
  const hw = roofW / 2;
  const hd = roofD / 2;
  const hr = ridgeW / 2;
  const ry = roofH;
  const positions = new Float32Array([
    // Front slope (2 tris)
    -hw, 0, hd,   hw, 0, hd,    hr, ry, 0,
    -hw, 0, hd,   hr, ry, 0,   -hr, ry, 0,
    // Back slope
     hw, 0, -hd, -hw, 0, -hd,  -hr, ry, 0,
     hw, 0, -hd, -hr, ry, 0,    hr, ry, 0,
    // Right hip triangle
     hw, 0, hd,   hw, 0, -hd,   hr, ry, 0,
    // Left hip triangle
    -hw, 0, -hd, -hw, 0, hd,   -hr, ry, 0
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  0.65, 1,
    0, 0,  0.65, 1,  0.35, 1,
    0, 0,  1, 0,  0.65, 1,
    0, 0,  0.65, 1,  0.35, 1,
    0, 0,  1, 0,  0.5, 1,
    0, 0,  1, 0,  0.5, 1
  ]);
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  roofGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  roofGeo.computeVertexNormals();

  const roofMesh = new THREE.Mesh(roofGeo, shingleMat);
  roofMesh.position.set(0, garageH + 0.08, garageZ - garageD / 2);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  garageGroup.add(roofMesh);

  // White fascia & soffit box
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(roofW + 0.06, 0.16, roofD + 0.06), whiteTrimMat);
  fascia.position.set(0, garageH + 0.02, garageZ - garageD / 2);
  fascia.castShadow = true;
  garageGroup.add(fascia);

  // Front white aluminum rain gutter
  const gutter = new THREE.Mesh(new THREE.BoxGeometry(roofW + 0.18, 0.11, 0.13), whiteTrimMat);
  gutter.position.set(0, garageH + 0.01, garageZ + overhang + 0.06);
  garageGroup.add(gutter);

  // Right-side beige downspout (just like the photo!)
  const downspoutMat = new THREE.MeshStandardMaterial({ color: 0xc2a86d, roughness: 0.6, metalness: 0.2 });
  const downspoutElbow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.45), downspoutMat);
  downspoutElbow.position.set(garageW / 2 + 0.06, garageH - 0.12, garageZ + 0.25);
  downspoutElbow.rotation.x = 0.45;
  garageGroup.add(downspoutElbow);

  const downspoutPipe = new THREE.Mesh(new THREE.BoxGeometry(0.1, garageH - 0.15, 0.1), downspoutMat);
  downspoutPipe.position.set(garageW / 2 + 0.06, (garageH - 0.15) / 2, garageZ + 0.06);
  garageGroup.add(downspoutPipe);

  // =========================================================
  // 5. ADJACENT WHITE HOUSE WALL ON FAR LEFT (matching photo)
  // =========================================================
  const mainHouseWall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.8, 9.0), whiteStuccoMat);
  mainHouseWall.position.set(-garageW / 2 - 2.1, 2.9, garageZ - 2.4);
  mainHouseWall.castShadow = true;
  mainHouseWall.receiveShadow = true;
  envGroup.add(mainHouseWall);

  // =========================================================
  // 6. FAN PALM / PALMETTO + TRIMMED HEDGE + WILDFLOWERS (LEFT)
  // =========================================================
  const palmGroup = new THREE.Group();
  palmGroup.position.set(-3.95, 0, garageZ + 1.35);
  envGroup.add(palmGroup);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4a35, roughness: 0.95 });
  const frondMat = new THREE.MeshStandardMaterial({
    color: 0x4b7028,
    roughness: 0.65,
    side: THREE.DoubleSide
  });
  const frondTipMat = new THREE.MeshStandardMaterial({
    color: 0x628c34,
    roughness: 0.6,
    side: THREE.DoubleSide
  });

  // Short clustered palmetto trunk base
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.35, 9), trunkMat);
  trunk.position.y = 0.65;
  trunk.rotation.z = -0.1;
  trunk.castShadow = true;
  palmGroup.add(trunk);

  // Radiating fan-palm fronds (will gently sway in update loop)
  const palmFronds = [];
  const frondCount = 19;
  for (let i = 0; i < frondCount; i++) {
    const frondPivot = new THREE.Group();
    frondPivot.position.set(0, 1.15 + (i % 3) * 0.22, 0);

    const angle = (i / frondCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    const tilt = 0.32 + (i % 4) * 0.22;
    frondPivot.rotation.y = angle;
    frondPivot.rotation.x = tilt;

    // Petiole stem
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 1.45, 5), frondMat);
    stem.position.y = 0.72;
    frondPivot.add(stem);

    // Fan of spiky radiating leaflets
    const fanGroup = new THREE.Group();
    fanGroup.position.y = 1.38;
    const leafletCount = 13;
    for (let j = 0; j < leafletCount; j++) {
      const t = (j / (leafletCount - 1)) - 0.5; // -0.5 to 0.5
      const len = 1.15 - Math.abs(t) * 0.45;
      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(0.065, len, 3),
        j % 2 === 0 ? frondMat : frondTipMat
      );
      blade.scale.z = 0.18;
      blade.position.y = len * 0.42;
      blade.rotation.z = t * 1.95;
      blade.rotation.x = 0.22 + Math.abs(t) * 0.2;
      blade.castShadow = true;
      fanGroup.add(blade);
    }
    frondPivot.add(fanGroup);
    palmGroup.add(frondPivot);
    palmFronds.push({ pivot: frondPivot, baseX: tilt, phase: i * 0.7 });
  }

  // Trimmed boxy green hedge in front of the palm (exact match to photo!)
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x3f6122, roughness: 0.92 });
  const hedge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 1.15), hedgeMat);
  hedge.position.set(-4.3, 0.56, garageZ + 2.55);
  hedge.castShadow = true;
  hedge.receiveShadow = true;
  envGroup.add(hedge);

  // Leafy bumpy clusters around hedge surface so it looks organic, not a flat cube
  const leafClusterGeo = new THREE.IcosahedronGeometry(0.26, 1);
  for (let i = 0; i < 34; i++) {
    const c = new THREE.Mesh(
      leafClusterGeo,
      new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x4c7329 : (i % 3 === 1 ? 0x35531c : 0x5c8433),
        roughness: 0.9
      })
    );
    c.position.set(
      -4.3 + (Math.random() - 0.5) * 2.5,
      0.25 + Math.random() * 0.9,
      garageZ + 2.55 + (Math.random() - 0.5) * 1.1
    );
    c.scale.set(1.0 + Math.random() * 0.4, 0.8 + Math.random() * 0.4, 1.0 + Math.random() * 0.4);
    envGroup.add(c);
  }

  // Tiny white wildflowers beside the hedge
  const flowerMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  for (let i = 0; i < 16; i++) {
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), flowerMat);
    fl.position.set(
      -2.85 + (Math.random() - 0.5) * 0.7,
      0.35 + Math.random() * 0.55,
      garageZ + 2.5 + (Math.random() - 0.5) * 0.9
    );
    envGroup.add(fl);
  }

  // =========================================================
  // 7. BACKGROUND SUBTROPICAL OAK TREES BEHIND GARAGE ROOF
  // =========================================================
  const treePositions = [
    [-6.5, -16.0, 5.2], [-2.5, -17.5, 6.0], [1.8, -17.2, 5.8],
    [6.2, -16.2, 5.4], [8.5, -9.2, 4.4], [9.2, -3.5, 3.8],
    [9.8, 1.2, 3.5], [-9.4, -7.2, 4.6], [-12.0, -1.5, 4.5],
    [-12.8, 4.5, 4.2], [-10.2, 9.5, 3.8]
  ];
  const treeColors = [0x264217, 0x31541e, 0x1e3813, 0x3a6124];
  const canopyGeo = new THREE.IcosahedronGeometry(1, 2);

  treePositions.forEach(([tx, tz, scale], idx) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, tz);

    const tTrunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.38, scale * 1.05, 7),
      trunkMat
    );
    tTrunk.position.y = scale * 0.52;
    tGroup.add(tTrunk);

    for (let k = 0; k < 5; k++) {
      const puff = new THREE.Mesh(
        canopyGeo,
        new THREE.MeshStandardMaterial({
          color: treeColors[(idx + k) % treeColors.length],
          roughness: 0.94
        })
      );
      puff.scale.setScalar(scale * (0.42 + (k % 3) * 0.14));
      puff.position.set(
        (k - 2) * scale * 0.24,
        scale * (0.95 + (k % 2) * 0.26),
        ((k * 1.7) % 1 - 0.5) * scale * 0.35
      );
      puff.castShadow = true;
      tGroup.add(puff);
    }
    envGroup.add(tGroup);
  });

  // =========================================================
  // 8. SKY DOME (bright sunny Florida daylight)
  // =========================================================
  const skyGeo = new THREE.SphereGeometry(65, 32, 20);
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d');
  const sGrad = sCtx.createLinearGradient(0, 0, 0, 256);
  sGrad.addColorStop(0.0, '#1e63b8');
  sGrad.addColorStop(0.45, '#68a9e8');
  sGrad.addColorStop(0.55, '#c9e4f8');
  sGrad.addColorStop(0.62, '#e2efe6');
  sGrad.addColorStop(1.0, '#7c8c6c');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 512, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDome = new THREE.Mesh(
    skyGeo,
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false })
  );
  envGroup.add(skyDome);

  // =========================================================
  // CONTROLLER API FOR GARAGE DOOR, PUDDLES, AND SWAY
  // =========================================================
  let doorOpenAmount = 0.68; // Starts open enough to clearly see the Black Z06 Corvette inside!
  let targetDoorOpen = 0.68;

  function applyDoorPose(t) {
    // Smoothly lifts up and tilts horizontally under ceiling as t goes 0 -> 1
    const lift = Math.min(1, t * 1.15);
    const tilt = Math.max(0, (t - 0.35) / 0.65);
    garageDoor.position.y = openingH / 2 + lift * (openingH * 0.92);
    garageDoor.position.z = garageZ + 0.02 - tilt * (openingH * 0.58);
    garageDoor.rotation.x = tilt * (Math.PI / 2);
  }
  applyDoorPose(doorOpenAmount);

  function addDrivewayRunoff(worldX, worldZ, isFoam) {
    // Map worldX [-3.6, 3.6] and worldZ [-1.9, 6.3] into puddleCanvas 512x512
    const u = (worldX + 3.6) / 7.2;
    const v = (worldZ - (2.2 - 4.1)) / 8.2;
    if (u < 0 || u > 1 || v < 0 || v > 1) return;

    const px = u * 512;
    const py = v * 512;
    const rad = isFoam ? 26 + Math.random() * 18 : 34 + Math.random() * 24;
    const g = puddleCtx.createRadialGradient(px, py, 2, px, py, rad);
    if (isFoam) {
      g.addColorStop(0, 'rgba(245, 250, 255, 0.24)');
      g.addColorStop(0.55, 'rgba(215, 232, 245, 0.12)');
      g.addColorStop(1, 'rgba(215, 232, 245, 0)');
    } else {
      g.addColorStop(0, 'rgba(32, 42, 54, 0.24)');
      g.addColorStop(0.65, 'rgba(40, 52, 66, 0.12)');
      g.addColorStop(1, 'rgba(40, 52, 66, 0)');
    }
    puddleCtx.fillStyle = g;
    puddleCtx.beginPath();
    puddleCtx.arc(px, py, rad, 0, Math.PI * 2);
    puddleCtx.fill();
    puddleTex.needsUpdate = true;
  }

  function clearDrivewayRunoff() {
    puddleCtx.clearRect(0, 0, 512, 512);
    puddleTex.needsUpdate = true;
  }

  return {
    setDoorTarget(val) {
      targetDoorOpen = THREE.MathUtils.clamp(val, 0, 1);
    },
    getDoorOpen() {
      return doorOpenAmount;
    },
    addDrivewayRunoff,
    clearDrivewayRunoff,
    update(dt, elapsed) {
      // Smooth garage door animation
      if (Math.abs(targetDoorOpen - doorOpenAmount) > 0.001) {
        doorOpenAmount += (targetDoorOpen - doorOpenAmount) * Math.min(1, dt * 2.2);
        applyDoorPose(doorOpenAmount);
      }

      // Gentle breeze on palm fronds
      for (const f of palmFronds) {
        f.pivot.rotation.x = f.baseX + Math.sin(elapsed * 1.45 + f.phase) * 0.032;
      }
    }
  };
}
