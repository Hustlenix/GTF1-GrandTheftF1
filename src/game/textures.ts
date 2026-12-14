import * as THREE from 'three';

export interface ProceduralTextureSet {
  cityGridMap: THREE.CanvasTexture;
  cityGridBump: THREE.CanvasTexture;
  towerFacadeMap: THREE.CanvasTexture;
  towerEmissiveMap: THREE.CanvasTexture;
  midriseFacadeMap: THREE.CanvasTexture;
  rampChevronMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  particleMap: THREE.CanvasTexture;
  waterNormalMap: THREE.CanvasTexture;
  checkeredGridMap: THREE.CanvasTexture;
  kerbMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const created: THREE.Texture[] = [];
  const register = (tex: THREE.CanvasTexture, isColor: boolean, repeat = 1) => {
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. 100m x 100m City Block + Road Grid Texture (repeats 6x6 across 600m world)
  // Road centers align with multiples of 100m (edges of each 100m tile)
  const [gridCanvas, gctx] = makeCanvas(1024, 1024);
  // Base block concrete / urban ground
  gctx.fillStyle = '#3c434d';
  gctx.fillRect(0, 0, 1024, 1024);

  // Subtle asphalt & concrete speckle noise
  for (let i = 0; i < 9000; i++) {
    const x = (i * 7919) % 1024;
    const y = (i * 104729) % 1024;
    const shade = (i % 2 === 0 ? 255 : 0);
    gctx.fillStyle = `rgba(${shade},${shade},${shade},0.035)`;
    gctx.fillRect(x, y, 2, 2);
  }

  // Inner city block plaza pavers (inset inside sidewalk border)
  const roadPx = Math.round((18 / 100) * 1024); // 184px total road width split at edges (92px each side)
  const halfRoadPx = Math.round(roadPx / 2); // 92px
  const sidewalkPx = Math.round((4 / 100) * 1024); // 41px
  const blockStart = halfRoadPx + sidewalkPx;
  const blockSize = 1024 - blockStart * 2;

  // Sidewalks
  gctx.fillStyle = '#8b9098';
  gctx.fillRect(halfRoadPx, halfRoadPx, 1024 - roadPx, 1024 - roadPx);
  // Inner courtyard dark stone
  gctx.fillStyle = '#474f59';
  gctx.fillRect(blockStart, blockStart, blockSize, blockSize);
  // Sidewalk slab joints
  gctx.strokeStyle = 'rgba(30, 35, 42, 0.25)';
  gctx.lineWidth = 2;
  for (let p = halfRoadPx; p <= 1024 - halfRoadPx; p += 32) {
    gctx.beginPath();
    gctx.moveTo(p, halfRoadPx);
    gctx.lineTo(p, blockStart);
    gctx.moveTo(p, 1024 - blockStart);
    gctx.lineTo(p, 1024 - halfRoadPx);
    gctx.stroke();
  }

  // Asphalt roads along tile edges (left/right/top/bottom)
  gctx.fillStyle = '#252930';
  gctx.fillRect(0, 0, halfRoadPx, 1024);
  gctx.fillRect(1024 - halfRoadPx, 0, halfRoadPx, 1024);
  gctx.fillRect(0, 0, 1024, halfRoadPx);
  gctx.fillRect(0, 1024 - halfRoadPx, 1024, halfRoadPx);

  // Subtle tire wear tracks on asphalt
  gctx.fillStyle = 'rgba(15, 18, 22, 0.28)';
  gctx.fillRect(24, 0, 18, 1024);
  gctx.fillRect(1024 - 42, 0, 18, 1024);
  gctx.fillRect(0, 24, 1024, 18);
  gctx.fillRect(0, 1024 - 42, 1024, 18);

  // Dashed lane dividers & curb lines
  gctx.fillStyle = '#f5b83d';
  for (let y = halfRoadPx + 24; y < 1024 - halfRoadPx - 24; y += 44) {
    gctx.fillRect(2, y, 4, 22);
    gctx.fillRect(1018, y, 4, 22);
  }
  for (let x = halfRoadPx + 24; x < 1024 - halfRoadPx - 24; x += 44) {
    gctx.fillRect(x, 2, 22, 4);
    gctx.fillRect(x, 1018, 22, 4);
  }

  // Crisp white edge lines & crosswalk stripes at intersection corners
  gctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  gctx.fillRect(halfRoadPx - 6, halfRoadPx, 3, 1024 - roadPx);
  gctx.fillRect(1024 - halfRoadPx + 3, halfRoadPx, 3, 1024 - roadPx);
  gctx.fillRect(halfRoadPx, halfRoadPx - 6, 1024 - roadPx, 3);
  gctx.fillRect(halfRoadPx, 1024 - halfRoadPx + 3, 1024 - roadPx, 3);

  // Crosswalk bars
  for (let c = 10; c < halfRoadPx - 12; c += 14) {
    gctx.fillRect(c, halfRoadPx + 6, 7, 16);
    gctx.fillRect(1024 - halfRoadPx + c, halfRoadPx + 6, 7, 16);
    gctx.fillRect(c, 1024 - halfRoadPx - 22, 7, 16);
    gctx.fillRect(1024 - halfRoadPx + c, 1024 - halfRoadPx - 22, 7, 16);
  }

  const cityGridMap = register(new THREE.CanvasTexture(gridCanvas), true, 6);

  // 2. Micro-grain asphalt bump map
  const [bumpCanvas, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 3571) % 256;
    const y = (i * 9283) % 256;
    const v = 96 + (i % 70);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 2);
  }
  const cityGridBump = register(new THREE.CanvasTexture(bumpCanvas), false, 36);

  // 3. Skyscraper Curtain Wall Texture + Emissive Windows
  const [towerCanvas, tctx] = makeCanvas(512, 512);
  const [emissiveCanvas, ectx] = makeCanvas(512, 512);
  tctx.fillStyle = '#1b2633';
  tctx.fillRect(0, 0, 512, 512);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 512);

  const cols = 12;
  const rows = 28;
  const cw = 512 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hash = ((r * 37 + c * 17) * 2654435761) >>> 0;
      const lit = (hash % 100) < 34;
      const warm = (hash % 3) !== 0;
      tctx.fillStyle = lit ? (warm ? '#9bb8cc' : '#7ea3bd') : '#2f455c';
      tctx.fillRect(c * cw + 4, r * rh + 3, cw - 8, rh - 6);

      if (lit) {
        ectx.fillStyle = warm ? '#ffd089' : '#8ce0ff';
        ectx.fillRect(c * cw + 5, r * rh + 4, cw - 10, rh - 8);
      }
    }
    // Horizontal floor spandrel beam
    tctx.fillStyle = '#141c26';
    tctx.fillRect(0, r * rh, 512, 3);
  }
  const towerFacadeMap = register(new THREE.CanvasTexture(towerCanvas), true, 1);
  towerFacadeMap.repeat.set(2, 3);
  const towerEmissiveMap = register(new THREE.CanvasTexture(emissiveCanvas), true, 1);
  towerEmissiveMap.repeat.set(2, 3);

  // 4. Midrise Architectural Facade
  const [midCanvas, mctx] = makeCanvas(256, 256);
  mctx.fillStyle = '#d8cfc4';
  mctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 6; c++) {
      mctx.fillStyle = (r + c) % 3 === 0 ? '#4d657a' : '#2f3f4f';
      mctx.fillRect(c * 42 + 8, r * 32 + 6, 26, 18);
    }
    mctx.fillStyle = 'rgba(0,0,0,0.08)';
    mctx.fillRect(0, r * 32, 256, 2);
  }
  const midriseFacadeMap = register(new THREE.CanvasTexture(midCanvas), true, 1);

  // 5. Stunt Ramp Hazard Chevron Texture
  const [rampCanvas, rctx] = makeCanvas(256, 512);
  rctx.fillStyle = '#202630';
  rctx.fillRect(0, 0, 256, 512);
  // Racing stripes & glowing cyan/orange launch chevrons
  rctx.fillStyle = '#f59e0b';
  rctx.fillRect(8, 0, 12, 512);
  rctx.fillRect(236, 0, 12, 512);
  rctx.strokeStyle = '#38bdf8';
  rctx.lineWidth = 14;
  for (let y = 40; y < 500; y += 84) {
    rctx.beginPath();
    rctx.moveTo(46, y + 36);
    rctx.lineTo(128, y);
    rctx.lineTo(210, y + 36);
    rctx.stroke();
  }
  const rampChevronMap = register(new THREE.CanvasTexture(rampCanvas), true, 1);

  // 6. Soft Radial Contact Shadow Texture
  const [shadowCanvas, sctx] = makeCanvas(128, 128);
  const grad = sctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const contactShadowMap = register(new THREE.CanvasTexture(shadowCanvas), true, 1);
  contactShadowMap.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowMap.wrapT = THREE.ClampToEdgeWrapping;

  // 7. Soft Radial Particle Texture
  const [partCanvas, pctx] = makeCanvas(64, 64);
  const pgrad = pctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pgrad.addColorStop(0, 'rgba(255,255,255,1)');
  pgrad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  pgrad.addColorStop(1, 'rgba(255,255,255,0)');
  pctx.fillStyle = pgrad;
  pctx.fillRect(0, 0, 64, 64);
  const particleMap = register(new THREE.CanvasTexture(partCanvas), true, 1);
  particleMap.wrapS = THREE.ClampToEdgeWrapping;
  particleMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Water ripple bump map
  const [waterCanvas, wctx] = makeCanvas(256, 256);
  wctx.fillStyle = '#8080ff';
  wctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const n = Math.sin(x * 0.14 + y * 0.08) * 28 + Math.cos(y * 0.18 - x * 0.05) * 24;
      const r = Math.max(0, Math.min(255, 128 + n));
      const g = Math.max(0, Math.min(255, 128 - n * 0.7));
      wctx.fillStyle = `rgb(${r | 0},${g | 0},255)`;
      wctx.fillRect(x, y, 4, 4);
    }
  }
  const waterNormalMap = register(new THREE.CanvasTexture(waterCanvas), false, 18);

  // 9. F1 Checkered Finish Line Strip
  const [checkCanvas, cctx] = makeCanvas(256, 64);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 16; col++) {
      cctx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#111827';
      cctx.fillRect(col * 16, row * 16, 16, 16);
    }
  }
  const checkeredGridMap = register(new THREE.CanvasTexture(checkCanvas), true, 1);

  // 10. Red & White F1 Apex Kerb Texture
  const [kerbCanvas, kctx] = makeCanvas(256, 64);
  for (let i = 0; i < 8; i++) {
    kctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
    kctx.fillRect(i * 32, 0, 32, 64);
  }
  const kerbMap = register(new THREE.CanvasTexture(kerbCanvas), true, 1);

  return {
    cityGridMap,
    cityGridBump,
    towerFacadeMap,
    towerEmissiveMap,
    midriseFacadeMap,
    rampChevronMap,
    contactShadowMap,
    particleMap,
    waterNormalMap,
    checkeredGridMap,
    kerbMap,
    dispose: () => created.forEach((t) => t.dispose()),
  };
}
