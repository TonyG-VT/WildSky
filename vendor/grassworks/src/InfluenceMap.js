import * as THREE from "three";

export default class InfluenceMap {
  constructor({ resolution = 128, worldSize = 40, recoverySpeed = 0.995, debugPlaneY = 0.05, debugPlaneVisible = true, terrainData, renderer } = {}) {
    this.resolution = resolution;
    this.worldSize = worldSize;
    this.halfSize = worldSize * 0.5;
    this.recoverySpeed = recoverySpeed;
    this.invWorldSize = 1.0 / worldSize;
    this.pixels = new Uint8ClampedArray(resolution * resolution * 4);
    this._clear();
    this.texture = new THREE.DataTexture(this.pixels, resolution, resolution, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.needsUpdate = true;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.center = new THREE.Vector2(0, 0);
    this.debugPlane = this._createDebugPlane(debugPlaneY);
    this.debugPlane.visible = debugPlaneVisible;
    this._tempVec3 = new THREE.Vector3();
    this._tempBox = new THREE.Box3();
    this._tempSize = new THREE.Vector3();
    this._scrollPixels = new Uint8ClampedArray(resolution * resolution * 4);
    this._accumX = 0;
    this._accumZ = 0;
    this.renderer = renderer;
    this._heightData = null;
    this._heightResolutionX = 0;
    this._heightResolutionY = 0;
    this._terrainMinHeight = 0;
    this._terrainMaxHeight = 1;
    this._terrainMinX = 0;
    this._terrainMaxX = 0;
    this._terrainMinZ = 0;
    this._terrainMaxZ = 0;
    this._heightDataReady = false;
    this._heightReadBuffer = null;
  }

  async init(terrainData) {
    await this.setTerrainData(terrainData);
    return this;
  }

  _clear() {
    this.pixels.fill(0);
    for (let i = 3; i < this.pixels.length; i += 4) this.pixels[i] = 255;
  }

  clear() {
    this._clear();
    this._accumX = 0;
    this._accumZ = 0;
    this.texture.needsUpdate = true;
  }

  _createDebugPlane(yOffset) {
    const geometry = new THREE.PlaneGeometry(this.worldSize, this.worldSize);
    geometry.rotateX(-Math.PI / 2);
    const uvAttribute = geometry.attributes.uv;
    for (let i = 1; i < uvAttribute.count * 2; i += 2) uvAttribute.array[i] = 1.0 - uvAttribute.array[i];
    uvAttribute.needsUpdate = true;
    const material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = yOffset;
    mesh.renderOrder = 9999;
    return mesh;
  }

  worldToPixel(worldX, worldZ) {
    const u = (worldX - this.center.x) * this.invWorldSize + 0.5;
    const v = (worldZ - this.center.y) * this.invWorldSize + 0.5;
    return { x: u * this.resolution, y: v * this.resolution };
  }

  setWorldSize(worldSize) {
    if (!Number.isFinite(worldSize) || worldSize <= 0) return this;
  
    this.worldSize = worldSize;
    this.halfSize = worldSize * 0.5;
    this.invWorldSize = 1.0 / worldSize;
  
    const geometry = new THREE.PlaneGeometry(
      worldSize,
      worldSize
    );
  
    geometry.rotateX(-Math.PI / 2);
  
    const uvAttribute = geometry.attributes.uv;
  
    for (let i = 1; i < uvAttribute.count * 2; i += 2) {
      uvAttribute.array[i] = 1.0 - uvAttribute.array[i];
    }
  
    uvAttribute.needsUpdate = true;
  
    this.debugPlane.geometry.dispose();
    this.debugPlane.geometry = geometry;
  
    return this;
  }

  setResolution(resolution) {
    if (!Number.isInteger(resolution) || resolution <= 0) return this;
  
    if (resolution === this.resolution) return this;
  
    this.resolution = resolution;
  
    this.pixels = new Uint8ClampedArray(resolution * resolution * 4);
    this._clear();
  
    this._scrollPixels = new Uint8ClampedArray(resolution * resolution * 4);
  
    this.texture.dispose();
  
    this.texture = new THREE.DataTexture(
      this.pixels,
      resolution,
      resolution,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
  
    this.texture.needsUpdate = true;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
  
    this.debugPlane.material.map = this.texture;
    this.debugPlane.material.needsUpdate = true;
  
    this._accumX = 0;
    this._accumZ = 0;
  
    return this;
  }

  sampleTerrainHeight(worldX, worldZ) {
    if (!this._heightDataReady || !this._heightData || !this.terrainData?.bounds) return -Infinity;
    const bounds = this.terrainData.bounds;
    const minX = bounds.min.x;
    const maxX = bounds.max.x;
    const minZ = bounds.min.z;
    const maxZ = bounds.max.z;
    const sizeX = maxX - minX;
    const sizeZ = maxZ - minZ;
    if (sizeX <= 0 || sizeZ <= 0) return -Infinity;
    const u = (worldX - minX) / sizeX;
    const v = (worldZ - minZ) / sizeZ;
    if (u < 0 || u > 1 || v < 0 || v > 1) return -Infinity;
    const width = this._heightResolutionX;
    const height = this._heightResolutionY;
    const fx = u * (width - 1);
    const fy = v * (height - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(width - 1, x0 + 1);
    const y1 = Math.min(height - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const i00 = (y0 * width + x0) * 4;
    const i10 = (y0 * width + x1) * 4;
    const i01 = (y1 * width + x0) * 4;
    const i11 = (y1 * width + x1) * 4;
    const h00 = this._heightData[i00] / 255;
    const h10 = this._heightData[i10] / 255;
    const h01 = this._heightData[i01] / 255;
    const h11 = this._heightData[i11] / 255;
    const h0 = h00 * (1 - tx) + h10 * tx;
    const h1 = h01 * (1 - tx) + h11 * tx;
    const normalizedHeight = h0 * (1 - ty) + h1 * ty;
    return this._terrainMinHeight + normalizedHeight * (this._terrainMaxHeight - this._terrainMinHeight);
  }

  async setTerrainData(terrainData) {
    this.terrainData = terrainData;
    if (!terrainData) {
      this._heightDataReady = false;
      return;
    }
    if (!terrainData.bounds) {
      console.warn("InfluenceMap: terrainData.bounds is missing.");
      this._heightDataReady = false;
      return;
    }
    if (!terrainData.heightTexture) {
      console.warn("InfluenceMap: terrainData.heightTexture is missing.");
      this._heightDataReady = false;
      return;
    }
    const bounds = terrainData.bounds;
    this._terrainMinX = bounds.min.x;
    this._terrainMaxX = bounds.max.x;
    this._terrainMinZ = bounds.min.z;
    this._terrainMaxZ = bounds.max.z;
    this._terrainMinHeight = terrainData.minHeight ?? bounds.min.y;
    this._terrainMaxHeight = terrainData.maxHeight ?? bounds.max.y;
    await this._readHeightTexture();
  }

  async _readHeightTexture() {
    if (!this.renderer) {
      console.warn("InfluenceMap: renderer is required to read terrain heightTexture.");
      this._heightDataReady = false;
      return;
    }
    const renderTarget = this.terrainData?.heightTexture;
    if (!renderTarget) {
      this._heightDataReady = false;
      return;
    }
    const width = renderTarget.width;
    const height = renderTarget.height;
    if (!width || !height) {
      console.warn("InfluenceMap: invalid heightTexture dimensions.");
      this._heightDataReady = false;
      return;
    }
    this._heightResolutionX = width;
    this._heightResolutionY = height;
    try {
      this._heightData = await this.renderer.readRenderTargetPixelsAsync(renderTarget, 0, 0, width, height);
      this._heightDataReady = true;
    } catch (error) {
      console.error("InfluenceMap: failed to read terrain height texture.", error);
      this._heightData = null;
      this._heightDataReady = false;
    }
  }

  setCenter(x, z) {
    this.center.set(x, z);
    this.debugPlane.position.x = x;
    this.debugPlane.position.z = z;
    const terrainY = this.sampleTerrainHeight(x, z);
    if (terrainY !== -Infinity) this.debugPlane.position.y = terrainY;
  }

  setDebugVisible(v) {
    this.debugPlane.visible = v;
  }

  applyRecovery() {
    const speed = 1 - this.recoverySpeed;
    const data = this.pixels;
    for (let i = 0; i < data.length; i += 4) data[i] = Math.floor(data[i] * speed);
  }

  paintSphere(worldX, worldY, worldZ, worldRadius, intensity = 1.0) {
    const center = this.worldToPixel(worldX, worldZ);
    const edge = this.worldToPixel(worldX + worldRadius, worldZ);
    const rPx = Math.abs(edge.x - center.x);
    if (rPx < 0.5) return;
    if (center.x + rPx < 0 || center.x - rPx > this.resolution || center.y + rPx < 0 || center.y - rPx > this.resolution) return;
    const x0 = Math.max(0, Math.floor(center.x - rPx));
    const x1 = Math.min(this.resolution - 1, Math.ceil(center.x + rPx));
    const y0 = Math.max(0, Math.floor(center.y - rPx));
    const y1 = Math.min(this.resolution - 1, Math.ceil(center.y + rPx));
    const radiusSq = worldRadius * worldRadius;
    const data = this.pixels;
    const res = this.resolution;
    const addVal = intensity * 255;
    for (let py = y0; py <= y1; py++) {
      const rowOff = py * res;
      for (let px = x0; px <= x1; px++) {
        const sampleX = this.center.x + ((px + 0.5) / res - 0.5) * this.worldSize;
        const sampleZ = this.center.y + ((py + 0.5) / res - 0.5) * this.worldSize;
        const dx = sampleX - worldX;
        const dz = sampleZ - worldZ;
        const horizontalDistSq = dx * dx + dz * dz;
        if (horizontalDistSq > radiusSq) continue;
        const terrainY = this.sampleTerrainHeight(sampleX, sampleZ);
        if (terrainY === -Infinity) continue;
        const verticalRadius = Math.sqrt(Math.max(0, radiusSq - horizontalDistSq));
        const sphereBottomY = worldY - verticalRadius;
        const sphereTopY = worldY + verticalRadius;
        if (terrainY < sphereBottomY || terrainY > sphereTopY) continue;
        const falloff = 1 - Math.sqrt(horizontalDistSq) / worldRadius;
        const value = Math.floor(addVal * falloff);
        const idx = (rowOff + px) * 4;
        data[idx] = Math.min(255, data[idx] + value);
      }
    }
  }

  _scrollBuffer(shiftX, shiftZ) {
    const res = this.resolution;
    const src = this.pixels;
    const dst = this._scrollPixels;
    dst.fill(0);
    for (let i = 3; i < dst.length; i += 4) dst[i] = 255;
    const x0 = Math.floor(shiftX);
    const y0 = Math.floor(shiftZ);
    const fx = shiftX - x0;
    const fy = shiftZ - y0;
    for (let dstY = 0; dstY < res; dstY++) {
      const srcY0 = dstY - y0;
      const srcY1 = srcY0 - 1;
      if (srcY0 < 0 || srcY0 >= res || srcY1 < 0 || srcY1 >= res) continue;
      for (let dstX = 0; dstX < res; dstX++) {
        const srcX0 = dstX - x0;
        const srcX1 = srcX0 - 1;
        if (srcX0 < 0 || srcX0 >= res || srcX1 < 0 || srcX1 >= res) continue;
        const i00 = (srcY0 * res + srcX0) * 4;
        const i10 = (srcY0 * res + srcX1) * 4;
        const i01 = (srcY1 * res + srcX0) * 4;
        const i11 = (srcY1 * res + srcX1) * 4;
        const v00 = src[i00];
        const v10 = src[i10];
        const v01 = src[i01];
        const v11 = src[i11];
        const v0 = v00 * (1 - fx) + v10 * fx;
        const v1 = v01 * (1 - fx) + v11 * fx;
        const v = v0 * (1 - fy) + v1 * fy;
        const dstIdx = (dstY * res + dstX) * 4;
        dst[dstIdx] = Math.round(v);
      }
    }
    this.pixels.set(dst);
  }

  update(camera, spheres) {
    this.applyRecovery();
    for (let i = 0; i < spheres.length; i++) {
      const s = spheres[i];
    
      s.updateMatrixWorld();
    
      s.getWorldPosition(this._tempVec3);
    
      let radius = 1;
    
      if (s.geometry) {
        if (!s.geometry.boundingSphere) {
          s.geometry.computeBoundingSphere();
        }
    
        radius = s.geometry.boundingSphere.radius;
    
        s.getWorldScale(this._tempSize);
    
        radius *= Math.max(
          this._tempSize.x,
          this._tempSize.y,
          this._tempSize.z
        );
      } else {
        this._tempBox.setFromObject(s);
        this._tempBox.getSize(this._tempSize);
    
        radius = this._tempSize.length() * 0.5;
      }
    
      this.paintSphere(
        this._tempVec3.x,
        this._tempVec3.y,
        this._tempVec3.z,
        radius
      );
    }

    this.texture.needsUpdate = true;
  }

  getShaderData() {
    return { texture: this.texture, center: this.center, worldSize: this.worldSize, halfSize: this.halfSize };
  }

  getHeightRange(bounds) {

    if (
        !this._heightDataReady ||
        !this._heightData ||
        !this.terrainData?.bounds
    ) {
        return {
            min: this._terrainMinHeight,
            max: this._terrainMaxHeight
        };
    }

    const terrainBounds = this.terrainData.bounds;

    const terrainSizeX =
        terrainBounds.max.x - terrainBounds.min.x;

    const terrainSizeZ =
        terrainBounds.max.z - terrainBounds.min.z;

    const minU =
        THREE.MathUtils.clamp(
            (bounds.min.x - terrainBounds.min.x) / terrainSizeX,
            0,
            1
        );

    const maxU =
        THREE.MathUtils.clamp(
            (bounds.max.x - terrainBounds.min.x) / terrainSizeX,
            0,
            1
        );

    const minV =
        THREE.MathUtils.clamp(
            (bounds.min.z - terrainBounds.min.z) / terrainSizeZ,
            0,
            1
        );

    const maxV =
        THREE.MathUtils.clamp(
            (bounds.max.z - terrainBounds.min.z) / terrainSizeZ,
            0,
            1
        );

    const width = this._heightResolutionX;
    const height = this._heightResolutionY;

    const x0 = Math.floor(minU * (width - 1));
    const x1 = Math.ceil(maxU * (width - 1));

    const y0 = Math.floor(minV * (height - 1));
    const y1 = Math.ceil(maxV * (height - 1));

    let minHeight = Infinity;
    let maxHeight = -Infinity;

    const heightRange =
        this._terrainMaxHeight -
        this._terrainMinHeight;

    for (let y = y0; y <= y1; y++) {

        for (let x = x0; x <= x1; x++) {

            const index = (y * width + x) * 4;

            const normalizedHeight =
                this._heightData[index] / 255;

            const worldHeight =
                this._terrainMinHeight +
                normalizedHeight * heightRange;

            minHeight = Math.min(
                minHeight,
                worldHeight
            );

            maxHeight = Math.max(
                maxHeight,
                worldHeight
            );
        }
    }

    return {
        min: minHeight,
        max: maxHeight
    };
}

  dispose() {
    this.texture.dispose();
    this.debugPlane.geometry?.dispose();
    this.debugPlane.material?.dispose();
  }
}