import * as THREE from "three/webgpu";

export default class TerrainPainter {
  constructor({ terrainMesh, camera, enabled = false, paintSize = 1024, onClose = null, domElement = null, flipU = false, flipV = false }) {
    this.terrainMesh = terrainMesh;
    this.camera = camera;
    this.enabled = enabled;
    this.PAINT_SIZE = paintSize;
    this.onClose = onClose;
    this.domElement = domElement;
    this.flipU = flipU;
    this.flipV = flipV;

    this.pixels = new Uint8Array(this.PAINT_SIZE * this.PAINT_SIZE).fill(255);
    this.texture = null;
    this.needsTextureUpdate = false;
    this.previewCanvas = null;
    this.previewCtx = null;
    this.isPainting = false;
    this.brushType = "add";
    this.brushRadius = 5;
    this.uiHeight = 5;
    this.paintValue = 83;
    this.lastUV = null;
    this.lastMouse = { x: 0, y: 0 };
    this.brushCursor = null;
    this.uiContainer = null;

    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);

    this._initTexture();
    this._initPreview();
    this._initBrushCursor();
    this._initUI();
    this.setEnabled(enabled);
  }

  _initTexture() {
    this.texture = new THREE.DataTexture(this.pixels, this.PAINT_SIZE, this.PAINT_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.flipY = false;
    this.texture.needsUpdate = true;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
  }

  _initPreview() {
    this.previewCanvas = document.createElement("canvas");
    this.previewCanvas.width = 256;
    this.previewCanvas.height = 256;
    this.previewCanvas.style.position = "fixed";
    this.previewCanvas.style.top = "20px";
    this.previewCanvas.style.left = "20px";
    this.previewCanvas.style.width = "256px";
    this.previewCanvas.style.height = "256px";
    this.previewCanvas.style.border = "2px solid white";
    this.previewCanvas.style.borderRadius = "4px";
    this.previewCanvas.style.zIndex = "9999";
    this.previewCanvas.style.pointerEvents = "none";
    this.previewCanvas.style.transition = "opacity 0.3s";
    this.previewCanvas.style.opacity = this.enabled ? "1" : "0";
    document.body.appendChild(this.previewCanvas);
    this.previewCtx = this.previewCanvas.getContext("2d");
  }

  _initBrushCursor() {
    const geo = new THREE.RingGeometry(0.9, 1, 32);
    const mat = new THREE.MeshBasicMaterial({ color: "white", transparent: true, opacity: 0.5, depthTest: false });
    this.brushCursor = new THREE.Mesh(geo, mat);
    this.brushCursor.rotation.x = -Math.PI / 2;
    this.brushCursor.visible = false;
  }

  _initUI() {
    const c = document.createElement("div");
    c.id = "grass-painter-ui";
  
    c.innerHTML = `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;padding:13px 13px 14px;border-bottom:1px solid rgba(220,235,185,.1);">
        <div>
          <div style="margin-bottom:4px;color:#B9E66F;font-size:9px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase;">Terrain Tool</div>
          <div style="color:#f5f8e1;font-size:22px;font-weight:600;line-height:1.1;letter-spacing:-.3px;">Grass Painter</div>
        </div>
        <button id="painter-close" style="width:34px;height:34px;display:flex;align-items:center;justify-content:center;padding:0;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.1);border-radius:50%;color:rgba(255,255,255,.65);cursor:pointer;font-size:20px;line-height:1;">×</button>
      </div>
  
      <div style="padding:14px 13px 0;">
        <div style="margin-bottom:9px;color:#fff;font-size:10px;font-weight:500;letter-spacing:1.2px;text-transform:uppercase;">Brush Mode</div>
        <div style="display:flex;gap:6px;">
          <button id="painter-add" style="flex:1;height:40px;padding:0 10px;background:rgba(220,235,185,.06);border:1px solid rgba(220,235,185,.14);border-radius:12px;color:#fff;font-family:inherit;font-size:13px;font-weight:500;cursor:pointer;">Add Grass</button>
          <button id="painter-erase" style="flex:1;height:40px;padding:0 10px;background:rgba(220,235,185,.06);border:1px solid rgba(220,235,185,.14);border-radius:12px;color:#fff;font-family:inherit;font-size:13px;font-weight:500;cursor:pointer;">Erase</button>
        </div>
      </div>
  
      <div style="padding:15px 13px 0;">
        <label style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;color:rgba(255,255,255,.8);font-size:13px;">
          <span>Brush Size</span>
          <strong id="painter-size-val" style="color:#f5f8e1;font-size:13px;font-weight:700;">5</strong>
        </label>
        <input type="range" id="painter-size" min="0.1" max="30" step="0.1" value="5" style="width:100%;height:6px;accent-color:#B9E66F;cursor:pointer;">
      </div>
  
      <div style="padding:15px 13px 0;">
        <label style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;color:rgba(255,255,255,.8);font-size:13px;">
          <span>Blade Height</span>
          <strong id="painter-height-val" style="color:#f5f8e1;font-size:13px;font-weight:700;">5</strong>
        </label>
        <input type="range" id="painter-height" min="1" max="10" value="5" style="width:100%;height:6px;accent-color:#B9E66F;cursor:pointer;">
        <div style="display:flex;justify-content:space-between;margin-top:6px;color:rgba(255,255,255,.32);font-size:9px;letter-spacing:.4px;">
          <span>Short</span><span>Tall</span>
        </div>
      </div>
  
      <div style="display:flex;gap:6px;padding:18px 13px 0;">
        <button id="painter-clear" style="flex:1;height:40px;padding:0 10px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.1);border-radius:999px;color:rgba(255,255,255,.62);font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;">Clear All</button>
        <button id="painter-download" style="flex:1;height:40px;padding:0 10px;background:linear-gradient(180deg,#18331e,#0d1e12);border:1px solid rgba(188,247,111,.3);border-radius:999px;color:#B9E66F;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.08);">Save Mask</button>
      </div>
  
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px 10px;margin:18px 13px 13px;padding-top:13px;border-top:1px solid rgba(220,235,185,.1);">
        <div style="display:flex;align-items:center;gap:6px;color:rgba(255,255,255,.48);font-size:10px;"><span style="min-width:27px;height:19px;display:inline-flex;align-items:center;justify-content:center;padding:0 4px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.16);border-bottom:2px solid rgba(255,255,255,.28);border-radius:4px;color:#fff;font-family:monospace;font-size:8px;font-weight:700;">LMB</span><span>Paint</span></div>
        <div style="display:flex;align-items:center;gap:6px;color:rgba(255,255,255,.48);font-size:10px;"><span style="min-width:27px;height:19px;display:inline-flex;align-items:center;justify-content:center;padding:0 4px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.16);border-bottom:2px solid rgba(255,255,255,.28);border-radius:4px;color:#fff;font-family:monospace;font-size:8px;font-weight:700;">⇧ RMB</span><span>Rotate view</span></div>
        <div style="display:flex;align-items:center;gap:6px;color:rgba(255,255,255,.48);font-size:10px;"><span style="min-width:27px;height:19px;display:inline-flex;align-items:center;justify-content:center;padding:0 4px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.16);border-bottom:2px solid rgba(255,255,255,.28);border-radius:4px;color:#fff;font-family:monospace;font-size:8px;font-weight:700;">RMB</span><span>Pan view</span></div>
        <div style="display:flex;align-items:center;gap:6px;color:rgba(255,255,255,.48);font-size:10px;"><span style="min-width:27px;height:19px;display:inline-flex;align-items:center;justify-content:center;padding:0 4px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.16);border-bottom:2px solid rgba(255,255,255,.28);border-radius:4px;color:#fff;font-family:monospace;font-size:8px;font-weight:700;">MMB</span><span>Zoom</span></div>
        <div style="display:flex;align-items:center;gap:6px;color:rgba(255,255,255,.48);font-size:10px;"><span style="min-width:27px;height:19px;display:inline-flex;align-items:center;justify-content:center;padding:0 4px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.16);border-bottom:2px solid rgba(255,255,255,.28);border-radius:4px;color:#fff;font-family:monospace;font-size:8px;font-weight:700;">[ ]</span><span>Resize brush</span></div>
        <div style="display:flex;align-items:center;gap:6px;color:rgba(255,255,255,.48);font-size:10px;"><span style="min-width:27px;height:19px;display:inline-flex;align-items:center;justify-content:center;padding:0 4px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.16);border-bottom:2px solid rgba(255,255,255,.28);border-radius:4px;color:#fff;font-family:monospace;font-size:8px;font-weight:700;">1 / 2</span><span>Change mode</span></div>
      </div>
    `;
  
    Object.assign(c.style, {
      position: "fixed",
      top: "70px",
      right: "20px",
      width: "300px",
      padding: "5px",
      background: "linear-gradient(180deg,rgba(35,84,0,.5),rgba(0,0,0,.2) 70%)",
      backdropFilter: "blur(20px)",
      WebkitBackdropFilter: "blur(20px)",
      border: "1px solid rgba(220,235,185,.16)",
      borderRadius: "24px",
      color: "rgba(255,255,255,.8)",
      fontFamily: "'SF Pro Display',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",
      zIndex: "10000",
      userSelect: "none",
      boxShadow: "0 20px 40px rgba(0,0,0,.4)",
      overflow: "hidden",
      display: "none"
    });
  
    document.body.appendChild(c);
    this.uiContainer = c;
  
    const $ = (id) => c.querySelector("#" + id);
  
    $("painter-close").onclick = () => {
      if (this.onClose) this.onClose();
    };
  
    $("painter-add").onclick = () => this.setBrushType("add");
    $("painter-erase").onclick = () => this.setBrushType("erase");
  
    const sizeSlider = $("painter-size");
    sizeSlider.oninput = (e) => {
      this.setBrushRadius(e.target.value, 10);
    };
  
    const heightSlider = $("painter-height");
    heightSlider.oninput = (e) => {
      this.setPaintValue(e.target.value, 10);
    };
  
    $("painter-clear").onclick = () => {
      if (confirm("Clear entire grass mask?")) this.clear();
    };
  
    $("painter-download").onclick = () => this.downloadJPG();
  
    this._updateUI();
  }

  _updateUI() {
    if (!this.uiContainer) return;

    const $ = (id) => this.uiContainer.querySelector("#" + id);
    const addBtn = $("painter-add");
    const eraseBtn = $("painter-erase");
    const active = { background: "#22c55e", color: "#fff" };
    const inactive = { background: "#334155", color: "#cbd5e1" };

    if (this.brushType === "add") {
      Object.assign(addBtn.style, active);
      Object.assign(eraseBtn.style, inactive);
    } else {
      Object.assign(addBtn.style, inactive);
      Object.assign(eraseBtn.style, { background: "#ef4444", color: "#fff" });
    }

    const sizeVal = $("painter-size-val");
    const sizeSlider = $("painter-size");
    if (sizeVal) sizeVal.textContent = this.brushRadius;
    if (sizeSlider) sizeSlider.value = this.brushRadius;

    const heightVal = $("painter-height-val");
    const heightSlider = $("painter-height");
    if (heightVal) heightVal.textContent = this.uiHeight;
    if (heightSlider) heightSlider.value = this.uiHeight;
  }

  setEnabled(v) {
    if (this.enabled === v) return;
    this.enabled = v;

    if (this.previewCanvas) this.previewCanvas.style.opacity = v ? "1" : "0";
    if (this.uiContainer) this.uiContainer.style.display = v ? "block" : "none";
    if (this.brushCursor) this.brushCursor.visible = false;

    document.body.style.cursor = v ? "crosshair" : "";

    this._removeEventListeners();
    if (v) this._addEventListeners();

    this._updateUI();
  }

  _addEventListeners() {
    this.domElement.addEventListener("mousedown", this._onMouseDown);
    this.domElement.addEventListener("mousemove", this._onMouseMove);
    this.domElement.addEventListener("mouseup", this._onMouseUp);
    this.domElement.addEventListener("keydown", this._onKeyDown);
  }

  _removeEventListeners() {
    this.domElement.removeEventListener("mousedown", this._onMouseDown);
    this.domElement.removeEventListener("mousemove", this._onMouseMove);
    this.domElement.removeEventListener("mouseup", this._onMouseUp);
    this.domElement.removeEventListener("keydown", this._onKeyDown);
  }

  _getMesh() {
    return this.terrainMesh;
  }

  getTerrainUV(clientX, clientY) {
    const mesh = this._getMesh();
    if (!mesh) return null;

    const mouse = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, this.camera);

    const intersects = raycaster.intersectObject(mesh);
    if (intersects.length === 0) return null;

    const uv = intersects[0].uv.clone();

    if (this.flipU) uv.x = 1 - uv.x;
    if (this.flipV) uv.y = 1 - uv.y;

    return { uv: uv, point: intersects[0].point };
  }

  _paintStamp(uv) {
    const x = Math.floor(uv.x * this.PAINT_SIZE);
    const y = Math.floor(uv.y * this.PAINT_SIZE);
    const radius = Math.floor((this.brushRadius / 370) * this.PAINT_SIZE);
    const color = this.brushType === "add" ? this.paintValue : 255;

    for (let dy = -radius; dy <= radius; dy++) {
      const py = y + dy;
      if (py < 0 || py >= this.PAINT_SIZE) continue;

      for (let dx = -radius; dx <= radius; dx++) {
        const px = x + dx;
        if (px < 0 || px >= this.PAINT_SIZE) continue;
        if (dx * dx + dy * dy <= radius * radius) this.pixels[py * this.PAINT_SIZE + px] = color;
      }
    }

    this.needsTextureUpdate = true;
  }

  _paintStroke(uv) {
    if (!this.lastUV) {
      this._paintStamp(uv);
      this.lastUV = uv.clone();
      return;
    }

    const dist = uv.distanceTo(this.lastUV);
    const radiusUV = this.brushRadius / 370;
    const step = radiusUV * 0.3;
    const steps = Math.max(1, Math.ceil(dist / step));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const interp = this.lastUV.clone().lerp(uv, t);
      this._paintStamp(interp);
    }

    this.lastUV = uv.clone();
  }

  _handleMouseDown(e) {
    if (e.button !== 0) return;
    this.isPainting = true;
    const hit = this.getTerrainUV(e.clientX, e.clientY);
    if (hit?.uv) {
      this._paintStamp(hit.uv);
      this.lastUV = hit.uv.clone();
    }
  }

  _handleMouseMove(e) {
    this.lastMouse.x = e.clientX;
    this.lastMouse.y = e.clientY;

    const hit = this.getTerrainUV(e.clientX, e.clientY);
    if (!hit?.point) {
      if (this.brushCursor) this.brushCursor.visible = false;
      return;
    }

    if (this.brushCursor) {
      this.brushCursor.visible = true;
      this.brushCursor.position.copy(hit.point);
    }

    if (this.isPainting && hit.uv) this._paintStroke(hit.uv);
  }

  _handleMouseUp() {
    this.isPainting = false;
    this.lastUV = null;
  }

  _handleKeyDown(e) {
    switch (e.key) {
      case "[":
        this.setBrushRadius(Math.max(1, this.brushRadius - 2));
        break;
      case "]":
        this.setBrushRadius(Math.min(100, this.brushRadius + 2));
        break;
      case "1":
        this.setBrushType("add");
        break;
      case "2":
        this.setBrushType("erase");
        break;
      case "8":
        this.downloadJPG();
        break;
      case "p":
        if (!this.isPainting) {
          this.isPainting = true;
          const hit = this.getTerrainUV(this.lastMouse.x, this.lastMouse.y);
          if (hit?.uv) {
            this._paintStamp(hit.uv);
            this.lastUV = hit.uv.clone();
          }
        } else {
          this.isPainting = false;
          this.lastUV = null;
          if (this.brushCursor) this.brushCursor.visible = false;
        }
        break;
    }
  }

  update() {
    if (!this.needsTextureUpdate || !this.previewCanvas) return;
    this.needsTextureUpdate = false;
    this.texture.needsUpdate = true;

    const ctx = this.previewCtx;
    const imgData = ctx.createImageData(this.PAINT_SIZE, this.PAINT_SIZE);

    for (let i = 0; i < this.PAINT_SIZE * this.PAINT_SIZE; i++) {
      const v = this.pixels[i];
      imgData.data[i * 4] = v;
      imgData.data[i * 4 + 1] = v;
      imgData.data[i * 4 + 2] = v;
      imgData.data[i * 4 + 3] = 255;
    }

    const temp = document.createElement("canvas");
    temp.width = this.PAINT_SIZE;
    temp.height = this.PAINT_SIZE;
    temp.getContext("2d").putImageData(imgData, 0, 0);

    ctx.clearRect(0, 0, 256, 256);
    ctx.drawImage(temp, 0, 0, 256, 256);
    temp.remove();
  }

  getTexture() {
    return this.texture;
  }

  clear() {
    this.pixels.fill(255);
    this.needsTextureUpdate = true;
  }

  setBrushRadius(r) {
    this.brushRadius = r;
    this._updateUI();
  }

  setBrushType(t) {
    this.brushType = t;
    this._updateUI();
  }

  setPaintValue(v) {
    this.uiHeight = Math.max(1, Math.min(10, Math.floor(v)));
    this.paintValue = Math.round((10 - this.uiHeight) * 200 / 9);
    this._updateUI();
  }

  downloadJPG() {
    const canvas = document.createElement("canvas");
    canvas.width = this.PAINT_SIZE;
    canvas.height = this.PAINT_SIZE;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.createImageData(this.PAINT_SIZE, this.PAINT_SIZE);

    for (let i = 0; i < this.PAINT_SIZE * this.PAINT_SIZE; i++) {
      const v = this.pixels[i];
      imgData.data[i * 4] = v;
      imgData.data[i * 4 + 1] = v;
      imgData.data[i * 4 + 2] = v;
      imgData.data[i * 4 + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);

    const link = document.createElement("a");
    link.download = "grass-mask.jpg";
    link.href = canvas.toDataURL("image/jpeg", 0.95);
    link.click();

    canvas.remove();
    link.remove();
  }

  loadJPG(url) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);

      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let y = 0; y < this.PAINT_SIZE; y++) {
        for (let x = 0; x < this.PAINT_SIZE; x++) {
          const srcX = Math.floor((x * canvas.width) / this.PAINT_SIZE);
          const srcY = Math.floor((y * canvas.height) / this.PAINT_SIZE);
          const srcIdx = (srcY * canvas.width + srcX) * 4;
          this.pixels[y * this.PAINT_SIZE + x] = imgData[srcIdx];
        }
      }

      this.needsTextureUpdate = true;
      canvas.remove();
    };
    img.onerror = (err) => {
      console.error("Failed to load image:", url, err);
    };
    img.src = url;
  }

  dispose() {
    this.setEnabled(false);
    this.texture?.dispose();
    this.previewCanvas?.remove();
    this.uiContainer?.remove();
    this.brushCursor?.geometry?.dispose();
    this.brushCursor?.material?.dispose();
  }
}