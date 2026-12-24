import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(canvas, repeatX = 1, repeatY = 1, isSRGB = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural HDR-like Sky + Clouds + Trees + Sun Environment Map
 * Gives black clearcoat paint rich, photorealistic reflections.
 */
export function createEnvironmentMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const w = 1024;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Sky zenith to horizon gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.56);
  skyGrad.addColorStop(0.0, '#1e5ba8');
  skyGrad.addColorStop(0.32, '#4d8fd6');
  skyGrad.addColorStop(0.72, '#a7d2f2');
  skyGrad.addColorStop(1.0, '#e8f1f5');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h * 0.56);

  // Warm ground / driveway bounce below horizon
  const groundGrad = ctx.createLinearGradient(0, h * 0.52, 0, h);
  groundGrad.addColorStop(0.0, '#6a7459');
  groundGrad.addColorStop(0.18, '#8d897c');
  groundGrad.addColorStop(0.55, '#595956');
  groundGrad.addColorStop(1.0, '#2e3033');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, h * 0.52, w, h * 0.48);

  // Soft sunlit cumulus clouds
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * w;
    const cy = h * (0.1 + Math.random() * 0.34);
    const rx = 40 + Math.random() * 110;
    const ry = 14 + Math.random() * 34;
    const g = ctx.createRadialGradient(cx, cy - ry * 0.2, 4, cx, cy, rx);
    g.addColorStop(0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.55, 'rgba(244,249,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bright sun disc & halo (drives sharp specular clearcoat glints)
  const sunX = w * 0.24;
  const sunY = h * 0.22;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  sunHalo.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  sunHalo.addColorStop(0.12, 'rgba(255, 247, 222, 0.95)');
  sunHalo.addColorStop(0.45, 'rgba(255, 238, 198, 0.35)');
  sunHalo.addColorStop(1.0, 'rgba(255, 238, 198, 0.0)');
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
  ctx.fill();

  // Warm stucco house & dark tree band near horizon for realistic side-panel reflections
  ctx.fillStyle = '#304224';
  for (let i = 0; i < 65; i++) {
    const tx = (i / 65) * w + (Math.random() - 0.5) * 18;
    const tr = 18 + Math.random() * 34;
    ctx.beginPath();
    ctx.arc(tx, h * 0.51, tr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#c8ae6e';
  ctx.fillRect(w * 0.62, h * 0.45, w * 0.2, h * 0.09);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();

  return envRT.texture;
}

/**
 * Golden-ochre stucco wall texture + bump map matching the garage photo
 */
export function createStuccoTextures(baseHex = '#c8ae6e') {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.6 + Math.random() * 2.2;
    const shade = (Math.random() - 0.5) * 26;
    cCtx.fillStyle = shade > 0
      ? `rgba(255,248,225,${Math.min(0.14, shade / 160)})`
      : `rgba(70,54,24,${Math.min(0.14, -shade / 160)})`;
    cCtx.fillRect(x, y, r, r);

    const bv = Math.floor(128 + shade * 2.4);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, r, r);
  }

  return {
    map: finalizeTexture(colorCanvas, 3, 2, true),
    bumpMap: finalizeTexture(bumpCanvas, 3, 2, false)
  };
}

/**
 * Mottled grey-brown architectural asphalt shingle roof texture
 */
export function createShingleTextures() {
  const w = 512;
  const h = 512;
  const colorCanvas = makeCanvas(w, h);
  const bumpCanvas = makeCanvas(w, h);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  const rows = 16;
  const rowH = h / rows;
  const palette = ['#6d6c67', '#7b7972', '#5f5e59', '#8a877d', '#545552', '#757168'];

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = (r % 2) * 32;
    let x = -offset;
    while (x < w) {
      const tw = 42 + Math.floor(Math.random() * 44);
      const col = palette[Math.floor(Math.random() * palette.length)];
      cCtx.fillStyle = col;
      cCtx.fillRect(x, y, tw, rowH);

      // Granule speckle
      for (let g = 0; g < 45; g++) {
        const gx = x + Math.random() * tw;
        const gy = y + Math.random() * rowH;
        cCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
        cCtx.fillRect(gx, gy, 2, 2);
      }

      // Shadow line at bottom of shingle course
      cCtx.fillStyle = 'rgba(20,20,18,0.45)';
      cCtx.fillRect(x, y + rowH - 3, tw, 3);
      cCtx.fillStyle = 'rgba(20,20,18,0.28)';
      cCtx.fillRect(x, y, 2, rowH);

      bCtx.fillStyle = '#a0a0a0';
      bCtx.fillRect(x, y, tw, rowH - 3);
      bCtx.fillStyle = '#303030';
      bCtx.fillRect(x, y + rowH - 3, tw, 3);
      bCtx.fillRect(x, y, 2, rowH);

      x += tw;
    }
  }

  return {
    map: finalizeTexture(colorCanvas, 4, 3, true),
    bumpMap: finalizeTexture(bumpCanvas, 4, 3, false)
  };
}

/**
 * Raised-panel tan/beige 2-car garage door texture matching the photo
 */
export function createGarageDoorTextures() {
  const w = 1024;
  const h = 512;
  const colorCanvas = makeCanvas(w, h);
  const bumpCanvas = makeCanvas(w, h);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  cCtx.fillStyle = '#b99e70';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, w, h);

  // Subtle horizontal woodgrain/embossed steel texture
  for (let y = 0; y < h; y += 2) {
    cCtx.fillStyle = y % 4 === 0 ? 'rgba(255,248,230,0.035)' : 'rgba(60,44,20,0.035)';
    cCtx.fillRect(0, y, w, 1);
  }

  const rows = 4;
  const cols = 4;
  const rowH = h / rows;
  const colW = w / cols;

  for (let r = 0; r < rows; r++) {
    // Horizontal panel seam
    cCtx.fillStyle = 'rgba(55,42,24,0.45)';
    cCtx.fillRect(0, r * rowH, w, 3);
    bCtx.fillStyle = '#262626';
    bCtx.fillRect(0, r * rowH, w, 4);

    for (let c = 0; c < cols; c++) {
      const px = c * colW + 22;
      const py = r * rowH + 18;
      const pw = colW - 44;
      const ph = rowH - 36;

      // Outer recessed bevel
      cCtx.strokeStyle = 'rgba(72,56,32,0.42)';
      cCtx.lineWidth = 4;
      cCtx.strokeRect(px, py, pw, ph);

      cCtx.strokeStyle = 'rgba(246,232,202,0.38)';
      cCtx.lineWidth = 2;
      cCtx.strokeRect(px + 5, py + 5, pw - 10, ph - 10);

      // Inner raised rectangle
      cCtx.fillStyle = '#bea476';
      cCtx.fillRect(px + 9, py + 9, pw - 18, ph - 18);

      bCtx.strokeStyle = '#404040';
      bCtx.lineWidth = 5;
      bCtx.strokeRect(px, py, pw, ph);
      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(px + 8, py + 8, pw - 16, ph - 16);
    }
  }

  return {
    map: finalizeTexture(colorCanvas, 1, 1, true),
    bumpMap: finalizeTexture(bumpCanvas, 1, 1, false)
  };
}

/**
 * Brushed concrete driveway texture with expansion joints
 */
export function createConcreteTextures() {
  const size = 1024;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  cCtx.fillStyle = '#bab7ae';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle weathered mottling
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 25 + Math.random() * 90;
    const g = cCtx.createRadialGradient(x, y, 2, x, y, rad);
    const dark = Math.random() > 0.5;
    g.addColorStop(0, dark ? 'rgba(90,88,82,0.08)' : 'rgba(235,233,226,0.09)');
    g.addColorStop(1, 'rgba(180,178,170,0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Fine aggregate grit
  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.random() > 0.5 ? 245 : 85;
    cCtx.fillStyle = `rgba(${v},${v},${v - 4},0.09)`;
    cCtx.fillRect(x, y, 1.5, 1.5);
    const bv = v > 150 ? 155 : 100;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 1.5, 1.5);
  }

  // Expansion joints (2x2 slab grid)
  cCtx.fillStyle = 'rgba(65,63,58,0.52)';
  cCtx.fillRect(0, size * 0.5 - 2, size, 4);
  cCtx.fillRect(size * 0.5 - 2, 0, 4, size);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, size * 0.5 - 3, size, 6);
  bCtx.fillRect(size * 0.5 - 3, 0, 6, size);

  return {
    map: finalizeTexture(colorCanvas, 3, 4, true),
    bumpMap: finalizeTexture(bumpCanvas, 3, 4, false)
  };
}

/**
 * Lush Florida lawn grass texture
 */
export function createGrassTexture() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#476b2d';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const cols = ['#3b5c23', '#567c34', '#63893b', '#2f4b1b'];
    ctx.fillStyle = cols[Math.floor(Math.random() * cols.length)];
    ctx.fillRect(x, y, 2, 4 + Math.random() * 4);
  }
  return finalizeTexture(canvas, 10, 10, true);
}

/**
 * High-resolution Corvette Crossed-Flags Emblem texture for the garage floor
 */
export function createCorvetteEmblemTexture() {
  const w = 1024;
  const h = 640;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.44;

  // Subtle dark epoxy circular/shield medallion halo on the concrete floor
  const halo = ctx.createRadialGradient(cx, cy, 40, cx, cy, 360);
  halo.addColorStop(0.0, 'rgba(15, 18, 24, 0.72)');
  halo.addColorStop(0.75, 'rgba(15, 18, 24, 0.48)');
  halo.addColorStop(1.0, 'rgba(15, 18, 24, 0.0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12, 390, 225, 0, 0, Math.PI * 2);
  ctx.fill();

  // Helper to draw one swept Corvette wing-flag shape
  function traceFlag(dir) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + 68);
    ctx.quadraticCurveTo(cx + dir * 72, cy + 40, cx + dir * 135, cy - 10);
    ctx.quadraticCurveTo(cx + dir * 235, cy - 88, cx + dir * 355, cy - 122);
    ctx.quadraticCurveTo(cx + dir * 285, cy - 34, cx + dir * 218, cy + 36);
    ctx.quadraticCurveTo(cx + dir * 135, cy + 110, cx, cy + 128);
    ctx.closePath();
  }

  // ---- LEFT WING: Checkered Racing Flag ----
  ctx.save();
  traceFlag(-1);
  ctx.clip();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);
  // Swept checkerboard squares
  ctx.fillStyle = '#0f172a';
  const cell = 34;
  for (let row = -4; row < 14; row++) {
    for (let col = -12; col < 2; col++) {
      if ((row + col) % 2 === 0) {
        const x = cx + col * cell;
        const y = cy - 130 + row * cell - col * 8;
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }
  ctx.restore();

  // ---- RIGHT WING: Crimson Red Flag with Bowtie & Fleur-de-lis ----
  ctx.save();
  traceFlag(1);
  ctx.clip();
  const redGrad = ctx.createLinearGradient(cx, cy - 120, cx + 350, cy + 120);
  redGrad.addColorStop(0, '#dc2626');
  redGrad.addColorStop(0.55, '#b91c1c');
  redGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = redGrad;
  ctx.fillRect(cx, 0, w - cx, h);

  // Stylized silver Chevrolet bowtie inside right wing
  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.save();
  ctx.translate(cx + 122, cy + 32);
  ctx.rotate(-0.32);
  ctx.beginPath();
  ctx.moveTo(-46, -12);
  ctx.lineTo(-14, -12);
  ctx.lineTo(-10, -22);
  ctx.lineTo(14, -22);
  ctx.lineTo(18, -12);
  ctx.lineTo(50, -12);
  ctx.lineTo(42, 12);
  ctx.lineTo(10, 12);
  ctx.lineTo(6, 22);
  ctx.lineTo(-18, 22);
  ctx.lineTo(-22, 12);
  ctx.lineTo(-54, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Stylized silver fleur-de-lis further out on right wing
  ctx.save();
  ctx.translate(cx + 215, cy - 26);
  ctx.rotate(-0.36);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.ellipse(0, -12, 8, 22, 0, 0, Math.PI * 2);
  ctx.ellipse(-14, -4, 7, 16, -0.55, 0, Math.PI * 2);
  ctx.ellipse(14, -4, 7, 16, 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-16, 6, 32, 6);
  ctx.restore();
  ctx.restore();

  // ---- CHROME / SILVER METALLIC OUTLINES & CENTER V-SPINE ----
  const chromeGrad = ctx.createLinearGradient(cx - 340, cy - 120, cx + 340, cy + 120);
  chromeGrad.addColorStop(0.0, '#e2e8f0');
  chromeGrad.addColorStop(0.35, '#94a3b8');
  chromeGrad.addColorStop(0.5, '#ffffff');
  chromeGrad.addColorStop(0.75, '#64748b');
  chromeGrad.addColorStop(1.0, '#f1f5f9');

  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  traceFlag(-1);
  ctx.stroke();
  traceFlag(1);
  ctx.stroke();

  ctx.lineWidth = 8;
  ctx.strokeStyle = chromeGrad;
  traceFlag(-1);
  ctx.stroke();
  traceFlag(1);
  ctx.stroke();

  // Crisp center silver chevron divider
  ctx.beginPath();
  ctx.moveTo(cx, cy + 56);
  ctx.lineTo(cx, cy + 132);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.stroke();

  // ---- "CORVETTE" FLOOR LETTERING BELOW EMBLEM ----
  ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillText('C O R V E T T E', cx + 3, cy + 204);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('C O R V E T T E', cx, cy + 201);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial particle sprite for foam bubbles, mist, and splash
 */
export function createSoftParticleTexture() {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.42, size * 0.38, 4, size * 0.5, size * 0.5, size * 0.5);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.45, 'rgba(248,252,255,0.85)');
  g.addColorStop(0.78, 'rgba(225,240,255,0.32)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
