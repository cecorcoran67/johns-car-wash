import * as THREE from 'three';
import { createSoftParticleTexture } from './textures.js';

const MAP_SIZE = 256;

/**
 * Matches the GLSL computeCarWashUV function identically so raycast painting
 * aligns 1:1 with the fragment shader on every panel of the car.
 */
export function localPosToWashUV(localPos, dims) {
  const vx = localPos.x / (dims.x * 0.52);
  const vy = Math.max(0.02, localPos.y - 0.08) / (dims.y * 0.92);
  const vz = localPos.z / (dims.z * 0.52);
  const r = Math.hypot(vx, vz);
  const phi = Math.atan2(vz, vx);
  const theta = Math.atan2(r, vy);
  const rad = THREE.MathUtils.clamp((theta / 1.62) * 0.475, 0.0, 0.485);
  return {
    u: 0.5 + Math.cos(phi) * rad,
    v: 0.5 + Math.sin(phi) * rad
  };
}

/**
 * Per-car dynamic wash state texture (R: Dirt, G: Foam, B: Wetness, A: Ceramic Coating)
 * Plus a CPU-side soapedMask to track foam history for rinse boost & progress.
 */
export class CarWashState {
  constructor(dims, startDirty = true) {
    this.dims = dims.clone();
    this.data = new Uint8Array(MAP_SIZE * MAP_SIZE * 4);
    this.soapedMask = new Uint8Array(MAP_SIZE * MAP_SIZE);
    this.texture = new THREE.DataTexture(this.data, MAP_SIZE, MAP_SIZE, THREE.RGBAFormat);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.uniforms = {
      uWashMap: { value: this.texture },
      uCarInvMatrix: { value: new THREE.Matrix4() },
      uCarDim: { value: this.dims },
      uTime: { value: 0 }
    };

    this.usedTowel = false;
    this.usedAir = false;
    this.completed = false;

    if (startDirty) {
      this.resetDirty();
    } else {
      this.setShowroomClean();
    }
  }

  resetDirty() {
    this.usedTowel = false;
    this.usedAir = false;
    this.completed = false;
    this.soapedMask.fill(0);

    for (let y = 0; y < MAP_SIZE; y++) {
      for (let x = 0; x < MAP_SIZE; x++) {
        const u = x / (MAP_SIZE - 1);
        const v = y / (MAP_SIZE - 1);
        const dx = u - 0.5;
        const dy = v - 0.5;
        const dist = Math.hypot(dx, dy);

        const noise =
          Math.sin(x * 0.14) * Math.cos(y * 0.13) * 0.5 +
          Math.sin((x + y) * 0.07) * 0.35 +
          Math.cos((x - y) * 0.21) * 0.15;
        const baseDirt = 148 + Math.min(95, dist * 210) + noise * 42;
        const idx = (y * MAP_SIZE + x) * 4;
        this.data[idx] = THREE.MathUtils.clamp(Math.round(baseDirt), 95, 255); // R: Dirt
        this.data[idx + 1] = 0; // G: Foam
        this.data[idx + 2] = 0; // B: Wet
        this.data[idx + 3] = 0; // A: Ceramic Coating
      }
    }
    this.texture.needsUpdate = true;
  }

  setShowroomClean() {
    this.data.fill(0);
    this.soapedMask.fill(255);
    for (let i = 3; i < this.data.length; i += 4) {
      this.data[i] = 255; // Full SiO2 ceramic showroom gloss
    }
    this.completed = true;
    this.texture.needsUpdate = true;
  }

  /**
   * Paints tool effect directly into the car's wash state at localPos
   * Returns { blockedCeramic: boolean } if user tried ceramic coating over dirty/wet paint
   */
  applyTool(tool, localPos, dt) {
    const { u, v } = localPosToWashUV(localPos, this.dims);
    const cx = Math.round(u * (MAP_SIZE - 1));
    const cy = Math.round(v * (MAP_SIZE - 1));

    const radiusPx =
      tool === 'foam' ? 24 :
      tool === 'washer' ? 20 :
      tool === 'towel' ? 21 :
      tool === 'air' ? 27 :
      23; // ceramic suede applicator

    const strength = Math.min(1, dt * 11.5);
    const r2 = radiusPx * radiusPx;
    const minX = Math.max(0, cx - radiusPx);
    const maxX = Math.min(MAP_SIZE - 1, cx + radiusPx);
    const minY = Math.max(0, cy - radiusPx);
    const maxY = Math.min(MAP_SIZE - 1, cy + radiusPx);

    let changed = false;
    let blockedCeramicCount = 0;
    let appliedCeramicCount = 0;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;

        const falloff = 1 - Math.sqrt(d2) / radiusPx;
        const weight = falloff * falloff * strength;
        const pIdx = y * MAP_SIZE + x;
        const idx = pIdx * 4;

        let dirt = this.data[idx];
        let foam = this.data[idx + 1];
        let wet = this.data[idx + 2];
        let ceramic = this.data[idx + 3];
        let soaped = this.soapedMask[pIdx];

        if (tool === 'foam') {
          foam = Math.min(255, foam + 235 * weight);
          soaped = Math.min(255, soaped + 255 * weight);
          dirt = Math.max(40, dirt - 35 * weight);
          changed = true;
        } else if (tool === 'washer') {
          const cleanBoost = soaped > 60 ? 1.45 : 0.95;
          foam = Math.max(0, foam - 290 * weight);
          dirt = Math.max(0, dirt - 255 * weight * cleanBoost);
          if (dirt < 80 && foam < 90) {
            wet = Math.min(245, wet + 210 * weight);
          }
          soaped = Math.min(255, soaped + 120 * weight);
          changed = true;
        } else if (tool === 'towel') {
          this.usedTowel = true;
          wet = Math.max(0, wet - 295 * weight);
          foam = Math.max(0, foam - 140 * weight);
          if (dirt < 90) {
            dirt = Math.max(0, dirt - 90 * weight);
          }
          changed = true;
        } else if (tool === 'air') {
          this.usedAir = true;
          wet = Math.max(0, wet - 340 * weight);
          foam = Math.max(0, foam - 70 * weight);
          changed = true;
        } else if (tool === 'ceramic') {
          // Ceramic bonds cleanly to washed & dried paint!
          if (dirt < 65 && foam < 55 && wet < 75) {
            ceramic = Math.min(255, ceramic + 310 * weight);
            wet = Math.max(0, wet - 120 * weight);
            dirt = Math.max(0, dirt - 80 * weight);
            appliedCeramicCount++;
            changed = true;
          } else {
            blockedCeramicCount++;
          }
        }

        this.data[idx] = Math.round(dirt);
        this.data[idx + 1] = Math.round(foam);
        this.data[idx + 2] = Math.round(wet);
        this.data[idx + 3] = Math.round(ceramic);
        this.soapedMask[pIdx] = Math.round(soaped);
      }
    }

    if (changed) {
      this.texture.needsUpdate = true;
    }
    return {
      blockedCeramic: tool === 'ceramic' && appliedCeramicCount === 0 && blockedCeramicCount > 0
    };
  }

  /**
   * Computes exact Foamed %, Rinsed %, Dried %, and Ceramic Coated % across the car's exterior
   */
  computeProgress() {
    let total = 0;
    let foamed = 0;
    let rinsed = 0;
    let dried = 0;
    let ceramiced = 0;

    for (let y = 12; y < MAP_SIZE - 12; y += 4) {
      for (let x = 12; x < MAP_SIZE - 12; x += 4) {
        const u = x / (MAP_SIZE - 1);
        const v = y / (MAP_SIZE - 1);
        const dist = Math.hypot(u - 0.5, v - 0.5);
        if (dist > 0.455) continue;

        total++;
        const pIdx = y * MAP_SIZE + x;
        const idx = pIdx * 4;
        const dirt = this.data[idx];
        const foam = this.data[idx + 1];
        const wet = this.data[idx + 2];
        const ceramic = this.data[idx + 3];
        const soaped = this.soapedMask[pIdx];

        const isClean = dirt < 48 && foam < 42;
        if (soaped > 90 || foam > 90 || isClean) foamed++;
        if (isClean) {
          rinsed++;
          if (wet < 45) {
            dried++;
            if (ceramic > 110) ceramiced++;
          }
        }
      }
    }

    const rawFoam = total ? foamed / total : 0;
    const rawRinse = total ? rinsed / total : 0;
    const rawDry = total ? dried / total : 0;
    const rawCeramic = total ? ceramiced / total : 0;

    const foamPct = Math.min(100, Math.round((rawFoam / 0.84) * 100));
    const rinsePct = Math.min(100, Math.round((rawRinse / 0.86) * 100));
    const dryPct = Math.min(100, Math.round((rawDry / 0.88) * 100));
    const ceramicPct = Math.min(100, Math.round((rawCeramic / 0.86) * 100));

    return { foamPct, rinsePct, dryPct, ceramicPct };
  }
}

/**
 * 3D Held Tool Models + GPU-Friendly Particle System for Foam, Water Jet, Towel & Air Sprayer
 */
export class WashToolsVisuals {
  constructor(scene) {
    this.scene = scene;
    this.activeTool = 'foam';
    this.isSpraying = false;

    this.toolRoot = new THREE.Group();
    this.toolRoot.visible = false;
    scene.add(this.toolRoot);

    this._buildToolModels();
    this._buildParticleSystem();
  }

  _buildToolModels() {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e242d, metalness: 0.78, roughness: 0.3 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, metalness: 0.94, roughness: 0.12 });

    // 1. Foam Cannon Wand (translucent soap bottle + brass nozzle)
    const foamGroup = new THREE.Group();
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.068, 0.22, 14),
      new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.15, transparent: true, opacity: 0.82 })
    );
    bottle.position.set(0, -0.11, 0.14);
    const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.28), darkMetal);
    const brassNozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.028, 0.12, 10),
      new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.88, roughness: 0.22 })
    );
    brassNozzle.rotation.x = Math.PI / 2;
    brassNozzle.position.z = -0.18;
    foamGroup.add(bottle, gunBody, brassNozzle);
    this.toolRoot.add(foamGroup);

    // 2. Pressure Washer Lance
    const washerGroup = new THREE.Group();
    const lancePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 10), chrome);
    lancePipe.rotation.x = Math.PI / 2;
    lancePipe.position.z = -0.22;
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.018, 0.05, 10),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 })
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.z = -0.54;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.22), darkMetal);
    washerGroup.add(lancePipe, tip, grip);
    this.toolRoot.add(washerGroup);

    // 3. Plush Microfiber Hand Towel (glides directly along the car paint!)
    const towelGroup = new THREE.Group();
    const towelMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.92,
      metalness: 0.0
    });
    const towelCloth = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.24), towelMat);
    const towelFold = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.024, 0.21), towelMat);
    towelFold.position.y = 0.02;
    towelGroup.add(towelCloth, towelFold);
    this.toolRoot.add(towelGroup);

    // 4. Detailing Air Sprayer (Turbo Blower)
    const airGroup = new THREE.Group();
    const blowerBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.085, 0.26, 16),
      new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.32, metalness: 0.45 })
    );
    blowerBody.rotation.x = Math.PI / 2;
    const airCone = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.068, 0.28, 16), darkMetal);
    airCone.rotation.x = Math.PI / 2;
    airCone.position.z = -0.26;
    airGroup.add(blowerBody, airCone);
    this.toolRoot.add(airGroup);

    // 5. SiO2 Ceramic Coating Suede Applicator Block
    const ceramicGroup = new THREE.Group();
    const foamBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.045, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    foamBlock.position.y = 0.025;
    const suedeWrap = new THREE.Mesh(
      new THREE.BoxGeometry(0.148, 0.024, 0.228),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        roughness: 0.45
      })
    );
    const goldBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.012, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.85, roughness: 0.2 })
    );
    goldBand.position.y = 0.048;
    ceramicGroup.add(foamBlock, suedeWrap, goldBand);
    this.toolRoot.add(ceramicGroup);

    this.models = {
      foam: foamGroup,
      washer: washerGroup,
      towel: towelGroup,
      air: airGroup,
      ceramic: ceramicGroup
    };
  }

  _buildParticleSystem() {
    this.maxParticles = 320;
    this.particles = [];
    const positions = new Float32Array(this.maxParticles * 3);
    const colors = new Float32Array(this.maxParticles * 3);

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        gravity: 3.0
      });
      positions[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.15,
      map: createSoftParticleTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.NormalBlending
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.particleCursor = 0;
  }

  setTool(toolName) {
    this.activeTool = toolName;
    for (const [k, m] of Object.entries(this.models)) {
      m.visible = k === toolName;
    }
  }

  spawnParticles(origin, target, normal, tool) {
    const count = tool === 'towel' ? 2 : tool === 'air' ? 5 : 8;
    const dir = new THREE.Vector3().subVectors(target, origin).normalize();

    for (let n = 0; n < count; n++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.maxParticles;

      p.active = true;
      p.life = 0;

      const colorAttr = this.points.geometry.attributes.color;
      const idx = this.particleCursor;

      if (tool === 'foam') {
        p.pos.copy(origin);
        p.vel.copy(dir).multiplyScalar(5.8 + Math.random() * 1.8);
        p.vel.x += (Math.random() - 0.5) * 1.1;
        p.vel.y += (Math.random() - 0.5) * 1.1;
        p.vel.z += (Math.random() - 0.5) * 1.1;
        p.maxLife = 0.28 + Math.random() * 0.22;
        p.gravity = 3.2;
        colorAttr.setXYZ(idx, 0.97, 0.99, 1.0);
      } else if (tool === 'washer') {
        // Half stream, half splash mist bouncing off car!
        if (n % 2 === 0) {
          p.pos.copy(origin);
          p.vel.copy(dir).multiplyScalar(9.5 + Math.random() * 2.0);
          p.vel.x += (Math.random() - 0.5) * 0.45;
          p.vel.y += (Math.random() - 0.5) * 0.45;
          p.vel.z += (Math.random() - 0.5) * 0.45;
          p.maxLife = 0.16 + Math.random() * 0.1;
          p.gravity = 2.0;
        } else {
          p.pos.copy(target).addScaledVector(normal, 0.04);
          p.vel.copy(normal).multiplyScalar(1.4 + Math.random() * 1.8);
          p.vel.x += (Math.random() - 0.5) * 2.2;
          p.vel.y += 0.6 + Math.random() * 1.4;
          p.vel.z += (Math.random() - 0.5) * 2.2;
          p.maxLife = 0.26 + Math.random() * 0.22;
          p.gravity = 5.5;
        }
        colorAttr.setXYZ(idx, 0.72, 0.91, 1.0);
      } else if (tool === 'air') {
        // Fast air-mist droplets blowing radially off the surface!
        p.pos.copy(target).addScaledVector(normal, 0.05);
        p.vel.copy(normal).multiplyScalar(0.9);
        p.vel.x += (Math.random() - 0.5) * 4.4;
        p.vel.y += 0.4 + Math.random() * 1.8;
        p.vel.z += (Math.random() - 0.5) * 4.4;
        p.maxLife = 0.22 + Math.random() * 0.18;
        p.gravity = 2.4;
        colorAttr.setXYZ(idx, 0.85, 0.82, 1.0);
      } else if (tool === 'ceramic') {
        // Iridescent cyan/gold SiO2 nano-glint sparkles
        p.pos.copy(target).addScaledVector(normal, 0.06);
        p.vel.set((Math.random() - 0.5) * 0.7, 0.45 + Math.random() * 0.55, (Math.random() - 0.5) * 0.7);
        p.maxLife = 0.42;
        p.gravity = 0.12;
        if (n % 2 === 0) colorAttr.setXYZ(idx, 0.45, 0.92, 1.0);
        else colorAttr.setXYZ(idx, 1.0, 0.88, 0.42);
      } else {
        // Subtle golden-white shine sparkle when hand buffing
        p.pos.copy(target).addScaledVector(normal, 0.06);
        p.vel.set((Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6);
        p.maxLife = 0.35;
        p.gravity = 0.2;
        colorAttr.setXYZ(idx, 1.0, 0.96, 0.78);
      }
    }
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  updateToolPose(camera, hitPoint, hitNormal, isActive, elapsed) {
    this.isSpraying = isActive;
    if (!isActive || !hitPoint) {
      this.toolRoot.visible = false;
      return;
    }

    this.toolRoot.visible = true;

    if (this.activeTool === 'towel' || this.activeTool === 'ceramic') {
      // Plush towel or ceramic suede block glides right over the paint in a smooth buffing motion
      const speed = this.activeTool === 'ceramic' ? 14 : 18;
      const wobbleX = Math.cos(elapsed * speed) * 0.04;
      const wobbleZ = Math.sin(elapsed * speed) * 0.04;
      this.toolRoot.position.copy(hitPoint).addScaledVector(hitNormal, 0.045);
      this.toolRoot.position.x += wobbleX;
      this.toolRoot.position.z += wobbleZ;
      const up = new THREE.Vector3(0, 1, 0);
      this.toolRoot.quaternion.setFromUnitVectors(up, hitNormal);
      this.spawnParticles(this.toolRoot.position, hitPoint, hitNormal, this.activeTool);
    } else {
      // Position wand/nozzle between camera and target point, offset slightly to the right
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const camDown = new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion);
      const toHit = new THREE.Vector3().subVectors(hitPoint, camera.position);
      const dist = Math.min(1.45, Math.max(0.75, toHit.length() * 0.42));

      const nozzleOrigin = hitPoint
        .clone()
        .sub(toHit.normalize().multiplyScalar(dist))
        .addScaledVector(camRight, 0.22)
        .addScaledVector(camDown, 0.14);

      this.toolRoot.position.copy(nozzleOrigin);
      this.toolRoot.lookAt(hitPoint);

      // Compute exact nozzle tip world position for particle emission
      const tipWorld = nozzleOrigin.clone().lerp(hitPoint, 0.22);
      this.spawnParticles(tipWorld, hitPoint, hitNormal, this.activeTool);
    }
  }

  updateParticles(dt) {
    const posAttr = this.points.geometry.attributes.position;
    let anyActive = false;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        posAttr.setXYZ(i, 0, -999, 0);
        continue;
      }

      anyActive = true;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.02) {
        p.pos.y = 0.02;
        p.vel.y *= -0.15;
        p.vel.x *= 0.6;
        p.vel.z *= 0.6;
      }
      posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
    }

    if (anyActive || this.isSpraying) {
      posAttr.needsUpdate = true;
    }
  }
}
