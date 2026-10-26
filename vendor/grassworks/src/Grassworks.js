import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import GrassTile from "./GrassTile.js";
import { bakeTerrain, createGrassGeometry } from "./helpers.js";
import TerrainPainter from "./TerrainPainter.js";
import { PRESETSBILLBOARD, PRESETSBLADE, presetsBladeOptions } from "./Presets.js";
import InfluenceMap from "./InfluenceMap.js";
import GrassGUI from "./GrassGUI.js";


export default class Grassworks {

  _preset;

  static async create(config = {}) {
    const grassworks = new Grassworks(config);
    await grassworks.init();
    return grassworks;
  }

constructor(config = {}) {
  this._validateConfig(config);

  this.enabled = true;
this.visible = true;
this.castShadow = config.castShadow ?? false;
this.receiveShadow = config.receiveShadow ?? true;
this.wireframe = config.wireframe ?? false;
this._disposed = false;
this.debugBoxes = false;
this.debugBoxGroup = new THREE.Group();
this.debugBoxGroup.name = "GrassDebugTiles";
this._events = new Map();

  // --------------------------------------------------
  // Required configuration
  // --------------------------------------------------

  this.camera = config.camera;
  this.scene = config.scene;
  this.renderer = config.renderer;
  this.terrain = config.terrain;
  this.tileSize = config.tileSize;
  this.maxDistance = config.maxDistance;

  this.influenceRecoverySpeed = config.influenceRecoverySpeed ?? 0.99;
  this.influenceWorldSize = config.interactionWorldSize ?? this.maxDistance/2;
  this.influenceResolution = config.interactionResolution ?? 256;
  this.influenceDebugPlaneVisible = config.influenceDebugPlaneVisible ?? false;

  // --------------------------------------------------
  // Optional configuration
  // --------------------------------------------------

  this.grassTiles = [];

  this.grassMap = config.grassMap ?? null;
  this.grassType = config.grassType ?? "blade";
  this.grassAtlas = config.grassAtlas ?? null;
  this.additionalParams = config.grassParams ?? {};

  this.painterConfig = {
    enabled: config.painter?.enabled ?? false,
    flipU: config.painter?.flipU ?? false,
    flipV: config.painter?.flipV ?? true,
    quality: config.painter?.quality ?? "low",
  };

  this.painterEnabled = this.painterConfig.enabled;

  this.lodDetail = config.lod ?? {
    high: {
      detail: 4,
      density: 4,
      distance: 0.6,
    },
    medium: {
      detail: 2,
      density: 2,
      distance: 0.7,
    },
    low: {
      detail: 1,
      density: 1,
      distance: 0.9,
    },
    veryLow: {
      detail: 1,
      density: 1,
      distance: 1.0,
    },
  };

  this.lodTransitionWidth =
    config.lodTransitionWidth ?? 0.01;

this.lodEndTransitionWidth =
    config.lodEndTransitionWidth ?? 0.08;



  // --------------------------------------------------
  // Runtime state
  // --------------------------------------------------

  this.terrainSizeX = 0;
  this.terrainSizeZ = 0;

  this.terrainCenter = new THREE.Vector3();

  this.gridSizeX = 0;
  this.gridSizeZ = 0;

  this.influenceSpheres = [];
  this.interactionEnabled = true;

  this.emptyGrassTiles = new Set();

  this.cameraTile = {
    x: 0,
    z: 0,
  };

  // --------------------------------------------------
  // Distance / culling helpers
  // --------------------------------------------------

  this.MAX_DISTANCE_SQ = this.maxDistance * this.maxDistance;

  this.tempBox = new THREE.Box3();
  this.tempVector = new THREE.Vector3();

  this.projectionMatrix = new THREE.Matrix4();
  this.frustum = new THREE.Frustum();

  // --------------------------------------------------
  // Painter camera setup
  // --------------------------------------------------

  this.gameCamera = this.camera;
  this.orbitCamera = this.camera.clone();
  this.orbitControls = null;

  this.painter = new TerrainPainter({
    terrainMesh: this.terrain,
    camera: this.orbitCamera,
    enabled: false,
    domElement: this.renderer.domElement,
    flipU: this.painterConfig.flipU,
    flipV: this.painterConfig.flipV,
    onClose: () => {},
  });

  // --------------------------------------------------
  // Grass preset
  // --------------------------------------------------

  this.preset = config.preset ?? "default";
  // --------------------------------------------------
  // Geometry
  // --------------------------------------------------

  this.geometries = this._createLODGeometries();
}

_validateConfig(config) {
  if (!config || typeof config !== "object") {
    throw new Error(
      "Grassworks: configuration object is required."
    );
  }

  const required = [
    "camera",
    "scene",
    "renderer",
    "terrain",
    "tileSize",
    "maxDistance",
  ];

  const missing = required.filter(
    (key) =>
      config[key] === undefined ||
      config[key] === null
  );

  if (missing.length > 0) {
    throw new Error(
      `Grassworks: missing required configuration: ${missing.join(", ")}`
    );
  }

  if (!(config.camera instanceof THREE.Camera)) {
    throw new Error(
      "Grassworks: camera must be a THREE.Camera."
    );
  }

  if (!(config.scene instanceof THREE.Scene)) {
    throw new Error(
      "Grassworks: scene must be a THREE.Scene."
    );
  }

  if (!config.renderer) {
    throw new Error(
      "Grassworks: renderer is required."
    );
  }

  if (!(config.terrain instanceof THREE.Object3D)) {
    throw new Error(
      "Grassworks: terrain must be a THREE.Object3D."
    );
  }

  if (
    typeof config.tileSize !== "number" ||
    config.tileSize <= 0
  ) {
    throw new Error(
      "Grassworks: tileSize must be a number greater than 0."
    );
  }

  if (
    typeof config.maxDistance !== "number" ||
    config.maxDistance <= 0
  ) {
    throw new Error(
      "Grassworks: maxDistance must be a number greater than 0."
    );
  }

  if (
    config.lodTransitionWidth !== undefined &&
    (
      typeof config.lodTransitionWidth !== "number" ||
      !Number.isFinite(config.lodTransitionWidth) ||
      config.lodTransitionWidth < 0
    )
  ) {
    throw new Error(
      "Grassworks: lodTransitionWidth must be a non-negative number."
    );
  }
  
  if (
    config.lodEndTransitionWidth !== undefined &&
    (
      typeof config.lodEndTransitionWidth !== "number" ||
      !Number.isFinite(config.lodEndTransitionWidth) ||
      config.lodEndTransitionWidth < 0
    )
  ) {
    throw new Error(
      "Grassworks: lodEndTransitionWidth must be a non-negative number."
    );
  }

  if (
    config.grassType === "billboard" &&
    !config.grassAtlas
  ) {
    throw new Error(
      'Grassworks: "grassAtlas" is required when grassType is "billboard".'
    );
  }
}


  async init() {
    this.terrainData = await bakeTerrain({
      renderer: this.renderer,
      scene: this.scene,
      terrain: this.terrain,
      resolution: 1024,
    });



    // inside constructor, after you know maxDistance:
    this.influenceMap = new InfluenceMap({
      resolution: this.influenceResolution,
      worldSize: this.influenceWorldSize,
      recoverySpeed: this.influenceRecoverySpeed,
      debugPlaneY: -4.5,
      debugPlaneVisible: this.influenceDebugPlaneVisible,
      terrainData: this.terrainData,
      renderer: this.renderer
    });

await this.influenceMap.init(this.terrainData);

// Add the debug overlay to the scene
this.scene.add(this.influenceMap.debugPlane);


if (this.terrainData?.bounds) {
  const size = new THREE.Vector3();

  this.terrainData.bounds.getSize(size);

  this.terrainSizeX = size.x;
  this.terrainSizeZ = size.z;

  this.terrainData.bounds.getCenter(
    this.terrainCenter
  );

  this.cameraTile.x = Math.floor(
    (this.camera.position.x - this.terrainCenter.x) /
      this.tileSize
  );

  this.cameraTile.z = Math.floor(
    (this.camera.position.z - this.terrainCenter.z) /
      this.tileSize
  );

  this._recalculateGridSize();
}

    const halfGridX = Math.floor(this.gridSizeX / 2);
    const halfGridZ = Math.floor(this.gridSizeZ / 2);

    for (let z = 0; z < this.gridSizeZ; z++) {
      for (let x = 0; x < this.gridSizeX; x++) {
    
        const tile = new GrassTile({
          position: new THREE.Vector3(
            this.terrainCenter.x,
            0,
            this.terrainCenter.z
          ),
          grid: [x, z],
          camera: this.camera,
          gridSize: Math.max(this.gridSizeX, this.gridSizeZ),
          gridSizeX: this.gridSizeX,
          gridSizeZ: this.gridSizeZ,
          maxDistance: this.maxDistance,
          terrainData: this.terrainData,
          grassMap: this.grassMap,
          grassType: this.grassType,
          painterEnabled: this.painterEnabled,
          preset: this.grassParams,
          geometries: this.geometries,
          influenceMap: this.influenceMap,
          grassAtlas: this.grassAtlas,
          lodDetail: this.lodDetail,
lodTransitionWidth: this.lodTransitionWidth,
lodEndTransitionWidth: this.lodEndTransitionWidth,
        });

        tile.getMesh().castShadow = this.castShadow;
        tile.getMesh().receiveShadow = this.receiveShadow;
        tile.getMesh().material.wireframe = this.wireframe;

        const box = new THREE.Box3();
        const boxHelper = new THREE.Box3Helper(box, 0xff0000);
    
        this.grassTiles.push({
          gridX: x,
          gridZ: z,
          boxHelper,
          position: [
            this.terrainCenter.x,
            0,
            this.terrainCenter.z
          ],
          tile,
        });
      }
    }

    this.repositionTiles(
      this.cameraTile.x,
      this.cameraTile.z
    );

    this.grassTiles.forEach((v) => {
      this.scene.add(v.tile.mesh);
      // this.scene.add(v.tile.tempMesh);
    });

    // OrbitControls for painting mode
    this.orbitControls = new OrbitControls(
      this.orbitCamera,
      this.renderer.domElement
    );
    this.orbitControls.enablePan = true;
    // this.orbitControls.maxDistance = 500;
    // this.orbitControls.maxPolarAngle = Math.PI / 2.2;
    this.orbitControls.enabled = false;

    if(!this.painterEnabled && this.grassMap){
        this.grassMap = await new THREE.TextureLoader().loadAsync(this.grassMap)
        this.grassMap.flipY = false
        this.emptyGrassTiles = this.mapEmptyTiles(this.grassMap);
    }

    if (this.painter?.brushCursor) {
      this.scene.add(this.painter.brushCursor);
    }

    this.setPainterEnabled(this.painterEnabled);

    if (this.grassMap && this.painter && this.painterEnabled) {
      this.painter.loadJPG(this.grassMap);
    }

    this.scene.add(this.debugBoxGroup);

    this._ready = true;
    this._emit("ready", this);
  }

  // ------------------------------------------------------------------
  // Painter toggle
  // ------------------------------------------------------------------
  setPainterEnabled(enabled) {
    this.painterEnabled = enabled;
    if (!this.orbitControls || !this.painter) return;

    const canvas = this.renderer.domElement;

    if (enabled) {
      document.exitPointerLock();

      if (canvas.requestPointerLock) {
        this._origCanvasRPL = canvas.requestPointerLock.bind(canvas);
        canvas.requestPointerLock = () => {};
      }
      if (document.requestPointerLock) {
        this._origDocRPL = document.requestPointerLock.bind(document);
        document.requestPointerLock = () => {};
      }

      this.orbitCamera.position.copy(this.gameCamera.position);
      this.orbitCamera.quaternion.copy(this.gameCamera.quaternion);
      this.orbitCamera.updateMatrixWorld();

      this.orbitControls.mouseButtons = {
        LEFT: null,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      this.orbitControls.enabled = true;
      this.painter.setEnabled(true);
      this.painter.camera = this.orbitCamera;
      this.orbitCamera.position.y = 50

      // Shift + RightClick = Pan (capture phase so it beats OrbitControls)
      this._onPointerDownCapture = (e) => {
        if (e.pointerType === "mouse" && e.button === 2) {
          this.orbitControls.mouseButtons.RIGHT = e.shiftKey
            ? THREE.MOUSE.PAN
            : THREE.MOUSE.PAN;
        }
      };
      canvas.addEventListener("pointerdown", this._onPointerDownCapture, true);

      this._onContextMenu = (e) => e.preventDefault();
      canvas.addEventListener("contextmenu", this._onContextMenu);

      this.grassTiles.forEach((v) => {
        v.tile.setGeometry?.(this.geometries[this.painterConfig.quality]);
        v.tile.getMesh().frustumCulled = true
      });
    } else {
      this.orbitControls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      this.orbitControls.enabled = false;
      this.painter.setEnabled(false);

      if (this._origCanvasRPL) canvas.requestPointerLock = this._origCanvasRPL;
      if (this._origDocRPL) document.requestPointerLock = this._origDocRPL;

      if (this._onPointerDownCapture) {
        canvas.removeEventListener("pointerdown", this._onPointerDownCapture, true);
      }
      canvas.removeEventListener("contextmenu", this._onContextMenu);
      if(this.grassMap?.isTexture){
        this.emptyGrassTiles = this.mapEmptyTiles(this.grassMap);
      this.grassTiles.forEach((v) => {
        v.tile.setGrassMap?.(this.grassMap);
        v.tile.getMesh().frustumCulled = false
      });
    }
    }

    return this;
  }

  togglePainter() {
    this.setPainterEnabled(!this.painterEnabled);
    return this;
  }

  loadGrassMap(url) {
    this.painter?.loadJPG(url);
    return this;
  }

  downloadGrassMap() {
    this.painter?.downloadJPG();
    return this;
  }

  clearGrassMap() {
    this.painter?.clear();

    this._emit("grassmapchange", {
      grassMap: null
    });
    return this;
  }


  _createLODGeometries(lodConfig = this.lodDetail) {

    const maxDensity = Math.max(
        lodConfig.high.density,
        lodConfig.medium.density,
        lodConfig.low.density,
        lodConfig.veryLow.density
    );

    return {
        high: createGrassGeometry({
            config: this.grassParams,
            detail: lodConfig.high.detail,
            density: lodConfig.high.density,
            maxDensity,
            size: this.tileSize,
            type: this.grassType,
            lodLevel: 0
        }),

        medium: createGrassGeometry({
            config: this.grassParams,
            detail: lodConfig.medium.detail,
            density: lodConfig.medium.density,
            maxDensity,
            size: this.tileSize,
            type: this.grassType,
            lodLevel: 1
        }),

        low: createGrassGeometry({
            config: this.grassParams,
            detail: lodConfig.low.detail,
            density: lodConfig.low.density,
            maxDensity,
            size: this.tileSize,
            type: this.grassType,
            lodLevel: 2
        }),

        veryLow: createGrassGeometry({
            config: this.grassParams,
            detail: lodConfig.veryLow.detail,
            density: lodConfig.veryLow.density,
            maxDensity,
            size: this.tileSize,
            type: this.grassType,
            lodLevel: 3
        })
    };
}


  _recalculateGridSize() {
    if (!this.terrainData?.bounds) return;
  
    const terrainTilesX = Math.ceil(
      this.terrainSizeX / this.tileSize
    );
  
    const terrainTilesZ = Math.ceil(
      this.terrainSizeZ / this.tileSize
    );
  
    if (this.painterEnabled) {
      this.gridSizeX = terrainTilesX;
      this.gridSizeZ = terrainTilesZ;
      return;
    }
  
    const maxTiles = Math.ceil(
      (this.maxDistance * 2) /
        this.tileSize
    );
  
    this.gridSizeX = Math.min(
      terrainTilesX,
      maxTiles
    );
  
    this.gridSizeZ = Math.min(
      terrainTilesZ,
      maxTiles
    );
  
    // Keep a center tile when possible.
    if (
      this.gridSizeX > 1 &&
      this.gridSizeX % 2 === 0
    ) {
      this.gridSizeX--;
    }
  
    if (
      this.gridSizeZ > 1 &&
      this.gridSizeZ % 2 === 0
    ) {
      this.gridSizeZ--;
    }
  }

  _resizeTileGrid(newGridSizeX, newGridSizeZ) {
    const oldTiles = this.grassTiles;
  
    this.gridSizeX = newGridSizeX;
    this.gridSizeZ = newGridSizeZ;
  
    const requiredTileCount =
      newGridSizeX * newGridSizeZ;
  
    // ------------------------------------------------------------
    // Remove excess tiles
    // ------------------------------------------------------------
  
    while (this.grassTiles.length > requiredTileCount) {
      const entry = this.grassTiles.pop();
  
      if (!entry) continue;
  
      this.scene.remove(entry.tile.mesh);
      this.scene.remove(entry.tile.tempMesh);
  
      entry.tile.dispose?.();
    }
  
    // ------------------------------------------------------------
    // Create additional tiles
    // ------------------------------------------------------------
  
    while (this.grassTiles.length < requiredTileCount) {
      const index = this.grassTiles.length;
  
      const x = index % newGridSizeX;
      const z = Math.floor(index / newGridSizeX);
  
      const tile = new GrassTile({
        position: new THREE.Vector3(
          this.terrainCenter.x,
          0,
          this.terrainCenter.z
        ),
  
        grid: [x, z],
  
        camera: this.camera,

        tileSize: this.tileSize,
  
        gridSize: Math.max(
          newGridSizeX,
          newGridSizeZ
        ),
  
        gridSizeX: newGridSizeX,
        gridSizeZ: newGridSizeZ,
  
        maxDistance: this.maxDistance,
  
        terrainData: this.terrainData,
  
        grassMap: this.grassMap,
  
        grassType: this.grassType,
  
        painterEnabled: this.painterEnabled,
  
        preset: this.grassParams,
  
        geometries: this.geometries,
  
        influenceMap: this.influenceMap,
    
        grassAtlas: this.grassAtlas,
        lodDetail: this.lodDetail,
lodTransitionWidth: this.lodTransitionWidth,
lodEndTransitionWidth: this.lodEndTransitionWidth,
      });

      tile.getMesh().castShadow = this.castShadow;
tile.getMesh().receiveShadow = this.receiveShadow;
tile.getMesh().material.wireframe = this.wireframe;
  
      const box = new THREE.Box3();
  
      box.applyMatrix4(tile.mesh.matrixWorld);
  
      box.min.y = this.terrainData.minHeight;
  
      box.max.y =
        this.terrainData.maxHeight +
        this.grassParams.bladeHeight;
  
      const boxHelper = new THREE.Box3Helper(
        box,
        0xff0000
      );
  
      this.grassTiles.push({
        gridX: x,
        gridZ: z,
  
        boxHelper,
  
        position: [
          this.terrainCenter.x,
          0,
          this.terrainCenter.z
        ],
  
        tile
      });
  
      this.scene.add(tile.mesh);
      // this.scene.add(tile.tempMesh);
    }
  
    // ------------------------------------------------------------
    // Update metadata for every tile
    // ------------------------------------------------------------
  
    for (let i = 0; i < this.grassTiles.length; i++) {
      const entry = this.grassTiles[i];
  
      entry.gridX =
        i % newGridSizeX;
  
      entry.gridZ =
        Math.floor(i / newGridSizeX);
  
      entry.tile.maxDistance =
        this.maxDistance;
  
      if (entry.tile.material?.userData?.maxDistance) {
        entry.tile.material.userData.maxDistance.value =
          this.maxDistance;
      }
  
      if (
        entry.tile.tempMaterial?.userData?.maxDistance
      ) {
        entry.tile.tempMaterial.userData.maxDistance.value =
          this.maxDistance;
      }
    }
  
    // ------------------------------------------------------------
    // Reposition around the camera
    // ------------------------------------------------------------
  
    this.repositionTiles(
      this.cameraTile.x,
      this.cameraTile.z
    );
  }

  repositionTiles(centerTileX, centerTileZ) {
    const halfGridX = Math.floor(this.gridSizeX / 2);
    const halfGridZ = Math.floor(this.gridSizeZ / 2);

    const newInfluenceCenterX =
    this.terrainCenter.x + centerTileX * this.tileSize;
  
  const newInfluenceCenterZ =
    this.terrainCenter.z + centerTileZ * this.tileSize;
  
  const deltaX =
    newInfluenceCenterX - this.influenceMap.center.x;
  
  const deltaZ =
    newInfluenceCenterZ - this.influenceMap.center.y;
  
  const pixelsPerUnit =
    this.influenceMap.resolution /
    this.influenceMap.worldSize;
  
  const shiftX =
    -deltaX * pixelsPerUnit;
  
  const shiftZ =
    -deltaZ * pixelsPerUnit;
  
  if (Math.abs(shiftX) > 0.001 || Math.abs(shiftZ) > 0.001) {
    this.influenceMap._scrollBuffer(shiftX, shiftZ);
  }
  
  this.influenceMap.setCenter(
    newInfluenceCenterX,
    newInfluenceCenterZ
  );
  
    for (let z = 0; z < this.gridSizeZ; z++) {
      for (let x = 0; x < this.gridSizeX; x++) {
  
        const tileX = centerTileX + x - halfGridX;
        const tileZ = centerTileZ + z - halfGridZ;
  
        const index = z * this.gridSizeX + x;
        const entry = this.grassTiles[index];
  
        if (!entry) continue;
  
        const mesh = entry.tile.getMesh();
  
        const worldX =
          this.terrainCenter.x + tileX * this.tileSize;
  
        const worldZ =
          this.terrainCenter.z + tileZ * this.tileSize;
  
        mesh.userData.tileX = tileX;
        mesh.userData.tileZ = tileZ;
  
        entry.tile.setPositionX(worldX);
        entry.tile.setPositionZ(worldZ);
  
        entry.position[0] = worldX;
        entry.position[2] = worldZ;

        // =====================================================
      // TILE TERRAIN HEIGHT RANGE
      // =====================================================

      const tileBounds = new THREE.Box3(
        new THREE.Vector3(
          worldX - this.tileSize * 0.5,
          0,
          worldZ - this.tileSize * 0.5
        ),
        new THREE.Vector3(
          worldX + this.tileSize * 0.5,
          0,
          worldZ + this.tileSize * 0.5
        )
      );

      const heightRange =
        this.influenceMap.getHeightRange(tileBounds);

      entry.minHeight = heightRange.min;
      entry.maxHeight = heightRange.max;

      this._emit("tileupdate", {
        tile: entry.tile,
        gridX: tileX,
        gridZ: tileZ,
        index
      });
      }
    }
  }

  // ------------------------------------------------------------------
  // Core update
  // ------------------------------------------------------------------
  update(clock) {

    if (!this.enabled || this._disposed) return;

    this.grassTiles.forEach((v) => v.tile.update(clock));

    if (!this.gridSizeX || !this.gridSizeZ) return;

    if (this.painterEnabled && this.painter) {
      this.orbitControls.update();

      this.gameCamera.position.copy(this.orbitCamera.position);
      this.gameCamera.quaternion.copy(this.orbitCamera.quaternion);
      this.gameCamera.updateMatrixWorld();

      this.painter.update();

      const liveTexture = this.painter.getTexture();
      this.grassTiles.forEach((v) => {
        v.tile.setGrassMap?.(liveTexture);
      });
    } else {
      if(this.interactionEnabled){
      this.influenceMap.update(this.gameCamera, this.influenceSpheres);
      }
      this.updateTileVisibilityAndLOD(this.gameCamera);
    }
  }

  // ------------------------------------------------------------------
  // Tile visibility & LOD
  // ------------------------------------------------------------------
  updateTileVisibilityAndLOD(camera) {
    camera.updateMatrixWorld();

    this.projectionMatrix.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
  
    this.frustum.setFromProjectionMatrix(this.projectionMatrix);
  
    const currentTileX = Math.floor(
      (camera.position.x - this.terrainCenter.x) / this.tileSize
    );
  
    const currentTileZ = Math.floor(
      (camera.position.z - this.terrainCenter.z) / this.tileSize
    );
  
    if (
      currentTileX !== this.cameraTile.x ||
      currentTileZ !== this.cameraTile.z
    ) {
      this.cameraTile.x = currentTileX;
      this.cameraTile.z = currentTileZ;
  
      this.repositionTiles(
        currentTileX,
        currentTileZ
      );
    }

    // --- Visibility / LOD --------------------------------------------
    const minX = this.terrainCenter.x - this.terrainSizeX * 0.5;
    const maxX = this.terrainCenter.x + this.terrainSizeX * 0.5;
    const minZ = this.terrainCenter.z - this.terrainSizeZ * 0.5;
    const maxZ = this.terrainCenter.z + this.terrainSizeZ * 0.5;

    for (let i = 0; i < this.grassTiles.length; i++) {
      const grass = this.grassTiles[i].tile;
      const mesh = grass.getMesh();

      if (!this.visible) {
        mesh.visible = false;
        continue;
      }

      // Terrain bounds culling (RECTANGLE-AWARE)
      const halfTile = this.tileSize * 0.5;
      const insideTerrain =
        mesh.position.x + halfTile > minX &&
        mesh.position.x - halfTile < maxX &&
        mesh.position.z + halfTile > minZ &&
        mesh.position.z - halfTile < maxZ;

      if (!insideTerrain) {
        if (mesh.visible) grass.setVisible(false, "terrain");
        continue;
      }

      // Grass-map culling (RECTANGLE-AWARE)
      const worldTileX = Math.floor((mesh.position.x - minX) / this.tileSize);
      const worldTileZ = Math.floor((mesh.position.z - minZ) / this.tileSize);

      if (this.emptyGrassTiles.has(`${worldTileX},${worldTileZ}`)) {
        if (mesh.visible) grass.setVisible(false, "terrain");
        continue;
      }

      mesh.updateMatrixWorld();

const bounds = grass.getBoundingBox();

if (!bounds) continue;

this.tempBox.copy(bounds);
this.tempBox.applyMatrix4(mesh.matrixWorld);

this.tempBox.min.y =
  this.grassTiles[i].minHeight;

this.tempBox.max.y =
  this.grassTiles[i].maxHeight +
  this.grassParams.bladeHeight;

// Keep the debug helper synchronized with the tile.
if (this.debugBoxes) {
  const boxHelper = this.grassTiles[i].boxHelper;
  boxHelper.box.copy(this.tempBox);
  boxHelper.visible = true;
}

const center = this.tempBox.getCenter(this.tempVector);

const halfX =
  (this.tempBox.max.x - this.tempBox.min.x) * 0.5;

const halfY =
  (this.tempBox.max.y - this.tempBox.min.y) * 0.5;

const halfZ =
  (this.tempBox.max.z - this.tempBox.min.z) * 0.5;

const dx =
  Math.max(
    Math.abs(camera.position.x - center.x) - halfX,
    0
  );

const dy =
  Math.max(
    Math.abs(camera.position.y - center.y) - halfY,
    0
  );

const dz =
  Math.max(
    Math.abs(camera.position.z - center.z) - halfZ,
    0
  );

const distanceSquared =
  dx * dx +
  dy * dy +
  dz * dz;

const inDistance =
  distanceSquared < this.maxDistance ** 2;

      if (inDistance) {
     
        const inFrustum = this.frustum.intersectsBox(this.tempBox);

        if (inFrustum) {
          if (!mesh.visible) grass.setVisible(true, "frustum");
        } else {
          if (mesh.visible) {
            if (this.MAX_DISTANCE_SQ - distanceSquared < this.MAX_DISTANCE_SQ / 2) {
              grass.setVisible(false, "frustum");
            } else {
              grass.setVisible(false, "distance");
            }
          }
        }


        // LOD
        if (distanceSquared < (this.lodDetail.high.distance * this.maxDistance) ** 2) {

          if (mesh.userData.currentLOD !== "high") {
            grass.setGeometry(this.geometries.high, "high");
            mesh.userData.currentLOD = "high";
          }
        
        } else if (
          distanceSquared <
          (this.lodDetail.medium.distance * this.maxDistance) ** 2
        ) {
        
          if (mesh.userData.currentLOD !== "medium") {
            grass.setGeometry(this.geometries.medium, "medium");
            mesh.userData.currentLOD = "medium";
          }
        
        } else if (
          distanceSquared <
          (this.lodDetail.low.distance * this.maxDistance) ** 2
        ) {
        
          if (mesh.userData.currentLOD !== "low") {
            grass.setGeometry(this.geometries.low, "low");
            mesh.userData.currentLOD = "low";
          }
        
        } else {
        
          if (mesh.userData.currentLOD !== "veryLow") {
            grass.setGeometry(this.geometries.veryLow, "veryLow");
            mesh.userData.currentLOD = "veryLow";
          }
        }
      } else {
        if (mesh.visible) grass.setVisible(false, "distance");
      }
    }
  }

  mapEmptyTiles(grassMap) {
    if (!grassMap?.image) return new Set();
    const image = grassMap.image;
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;

    // Map the image to the actual terrain rectangle
    const tilesX = Math.ceil(this.terrainSizeX / this.tileSize);
    const tilesZ = Math.ceil(this.terrainSizeZ / this.tileSize);
    const pxPerTileX = image.width / tilesX;
    const pxPerTileZ = image.height / tilesZ;

    const empty = new Set();

    for (let tz = 0; tz < tilesZ; tz++) {
      for (let tx = 0; tx < tilesX; tx++) {
        let hasGrass = false;
        const startX = Math.floor(tx * pxPerTileX);
        const endX = Math.floor((tx + 1) * pxPerTileX);
        const startY = Math.floor(tz * pxPerTileZ);
        const endY = Math.floor((tz + 1) * pxPerTileZ);

        for (let y = startY; y < endY && !hasGrass; y++) {
          for (let x = startX; x < endX; x++) {
            const i = (y * image.width + x) * 4;
            if (pixels[i] < 255) {
              hasGrass = true;
              break;
            }
          }
        }

        if (!hasGrass) empty.add(`${tx},${tz}`);
      }
    }

    canvas.remove();
    return empty;
  }



  addInfluence(mesh) { if (this._disposed) throw new Error("Grassworks: cannot add influence on a disposed system."); this.influenceSpheres.push(mesh); return this; }

  removeInfluence(mesh) { if (this._disposed) throw new Error("Grassworks: cannot remove influence on a disposed system."); const index = this.influenceSpheres.indexOf(mesh); if (index !== -1) this.influenceSpheres.splice(index, 1); return this; }
  
  clearInfluences() { if (this._disposed) throw new Error("Grassworks: cannot clear influences on a disposed system."); this.influenceSpheres.length = 0; return this; }



  on(event, callback) {
    if (typeof event !== "string") {
      throw new Error("Grassworks: event name must be a string.");
    }
  
    if (typeof callback !== "function") {
      throw new Error("Grassworks: event callback must be a function.");
    }
  
    if (event === "ready" && this._ready) {
      callback(this);
      return this;
    }
  
    if (!this._events.has(event)) {
      this._events.set(event, new Set());
    }
  
    this._events.get(event).add(callback);
  
    return this;
  }
  
  off(event, callback) {
    const listeners = this._events.get(event);
  
    if (!listeners) {
      return this;
    }
  
    if (callback) {
      listeners.delete(callback);
  
      if (listeners.size === 0) {
        this._events.delete(event);
      }
    } else {
      this._events.delete(event);
    }
  
    return this;
  }
  
  _emit(event, data) {
    const listeners = this._events.get(event);
  
    if (!listeners) {
      return;
    }
  
    for (const callback of listeners) {
      callback(data);
    }
  }

  setDebugBoxes(enabled) {
    this.debugBoxes = Boolean(enabled);

    this.debugBoxGroup.clear();

    if (!this.debugBoxes) return this;

    for (const entry of this.grassTiles) {
        const tile = entry.tile;
        const boxHelper = entry.boxHelper;

        if (!tile || !boxHelper) continue;

        const mesh = tile.getMesh();

        if (!mesh) continue;

        mesh.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(mesh);

        box.min.y = entry.minHeight ?? this.terrainData.minHeight;

        box.max.y =
            (entry.maxHeight ?? this.terrainData.maxHeight) +
            (this.grassParams.bladeHeight ?? 0);

        boxHelper.box.copy(box);
        boxHelper.visible = true;

        this.debugBoxGroup.add(boxHelper);
    }

    return this;
}

  _updateDebugBoxes() {
    if (!this.debugBoxes || !this.debugBoxGroup) return this;

    this.debugBoxGroup.clear();

    for (const entry of this.grassTiles) {
        const tile = entry.tile;
        const boxHelper = entry.boxHelper;

        if (!tile || !boxHelper) continue;

        const mesh = tile.getMesh();

        if (!mesh) continue;

        mesh.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(mesh);

        box.min.y = entry.minHeight ?? this.terrainData.minHeight;

        box.max.y =
            (entry.maxHeight ?? this.terrainData.maxHeight) +
            (this.grassParams.bladeHeight ?? 0);

        boxHelper.box.copy(box);
        boxHelper.visible = true;

        this.debugBoxGroup.add(boxHelper);
    }

    return this;
}

destroyGUI() {
    if (this.gui) {
        this.gui.destroy?.();
        this.gui = null;
        this.guiParams = null;
    }

    return this;
}

toJSON() {
  return {
    grassType: this.grassType,

    preset: this._preset,

    tileSize: this.tileSize,

    maxDistance: this.maxDistance,

    lod: this.getLODConfig(),

    lodTransitionWidth: this.lodTransitionWidth,

    lodEndTransitionWidth:
      this.lodEndTransitionWidth,

    grassParams: this.getGrassParams(),

    interactionEnabled:
      this.interactionEnabled,

    painterEnabled:
      this.painterEnabled,

    enabled:
      this.enabled,

    visible:
      this.visible,

    debugBoxes:
      this.debugBoxes ?? false,

      wireframe:
      this.wireframe ?? false,

    castShadow:
      this.castShadow,

    receiveShadow:
      this.receiveShadow,
  };
}


async setConfig(config = {}) {
  if (this._disposed) {
    throw new Error("Grassworks: cannot set config on a disposed system.");
  }

  if (!config || typeof config !== "object") {
    throw new Error("Grassworks: config must be an object.");
  }

  // ------------------------------------------------------------
  // Grass Type
  // ------------------------------------------------------------

  if (
    config.grassType !== undefined &&
    config.grassType !== this.grassType
  ) {
    await this.setGrassType(config.grassType);
  }

  // ------------------------------------------------------------
  // Preset
  // ------------------------------------------------------------

  if (config.preset !== undefined) {
    this.setPreset(config.preset);
  }

  // ------------------------------------------------------------
  // Tile Size
  // ------------------------------------------------------------

  if (config.tileSize !== undefined) {
    this.setTileSize(config.tileSize);
  }

// ------------------------------------------------------------
// Max Distance
// ------------------------------------------------------------

if (config.maxDistance !== undefined) {
  this.setMaxDistance(config.maxDistance);
}

// ------------------------------------------------------------
// LOD Transition
// ------------------------------------------------------------

if (config.lodTransitionWidth !== undefined) {
  this.setLODTransitionWidth(
    config.lodTransitionWidth
  );
}

if (config.lodEndTransitionWidth !== undefined) {
  this.setLODEndTransitionWidth(
    config.lodEndTransitionWidth
  );
}

  // ------------------------------------------------------------
  // Influence Map
  // ------------------------------------------------------------
  if (config.interactionWorldSize !== undefined) {
    this.setInfluenceWorldSize(config.interactionWorldSize);
  }
  
  if (config.interactionResolution !== undefined) {
    await this.setInfluenceResolution(config.interactionResolution);
  }
  
  if (config.influenceRecoverySpeed !== undefined) {
    this.setInfluenceRecoverySpeed(config.influenceRecoverySpeed);
  }
  
  if (config.influenceDebugPlaneVisible !== undefined) {
    this.setInfluenceDebugPlaneVisible(config.influenceDebugPlaneVisible);
  }

  // ------------------------------------------------------------
  // LOD
  // ------------------------------------------------------------

  if (config.lod !== undefined) {
    this.setLODConfig(config.lod);
  }

  // ------------------------------------------------------------
  // Grass Parameters
  // ------------------------------------------------------------

  if (config.grassParams !== undefined) {
    this.setGrassParams(config.grassParams);
  }

  // ------------------------------------------------------------
  // Interaction
  // ------------------------------------------------------------

  if (config.interactionEnabled !== undefined) {
    this.setInteraction(config.interactionEnabled);
  }

  // ------------------------------------------------------------
  // Painter
  // ------------------------------------------------------------

  if (config.painterEnabled !== undefined) {
    this.setPainterEnabled(config.painterEnabled);
  }

  // ------------------------------------------------------------
  // Visibility
  // ------------------------------------------------------------

  if (config.visible !== undefined) {
    this.setVisible(config.visible);
  }

  // ------------------------------------------------------------
  // Enabled
  // ------------------------------------------------------------

  if (config.enabled !== undefined) {
    this.setEnabled(config.enabled);
  }

    // ------------------------------------------------------------
  // Shadows
  // ------------------------------------------------------------

  if (config.castShadow !== undefined) {
    this.setCastShadow(config.castShadow);
  }
  
  if (config.receiveShadow !== undefined) {
    this.setReceiveShadow(config.receiveShadow);
  }

  // ------------------------------------------------------------
  // Debug Boxes
  // ------------------------------------------------------------

  if (config.debugBoxes !== undefined) {
    this.setDebugBoxes(config.debugBoxes);
  }


  // ------------------------------------------------------------
// Wireframe
// ------------------------------------------------------------

if (config.wireframe !== undefined) {
  this.setWireframe(config.wireframe);
}

  // ------------------------------------------------------------
  // Final GUI synchronization
  // ------------------------------------------------------------

  this._syncGUIParams();
  this._syncAllLODGUI();
  this._updateGUIForGrassType();

  return this;
}


async applyConfig(config = {}) {
    if (this._disposed) {
        throw new Error("Grassworks: cannot apply config to a disposed system.");
    }

    if (!config || typeof config !== "object") {
        throw new Error("Grassworks: config must be an object.");
    }

    if (config.grassType !== undefined && config.grassType !== this.grassType) {
        await this.setGrassType(config.grassType);
    }

    if (config.preset !== undefined) {
        this.setPreset(config.preset);
    }

    if (config.tileSize !== undefined) {
        this.setTileSize(config.tileSize);
    }

    if (config.maxDistance !== undefined) {
        this.setMaxDistance(config.maxDistance);
    }
  
  if (config.lodTransitionWidth !== undefined) {
      this.setLODTransitionWidth(
          config.lodTransitionWidth
      );
  }
  
  if (config.lodEndTransitionWidth !== undefined) {
      this.setLODEndTransitionWidth(
          config.lodEndTransitionWidth
      );
  }

    if (config.interactionWorldSize !== undefined) {
      this.setInfluenceWorldSize(config.interactionWorldSize);
    }
    
    if (config.interactionResolution !== undefined) {
      await this.setInfluenceResolution(config.interactionResolution);
    }
    
    if (config.influenceRecoverySpeed !== undefined) {
      this.setInfluenceRecoverySpeed(config.influenceRecoverySpeed);
    }
    
    if (config.influenceDebugPlaneVisible !== undefined) {
      this.setInfluenceDebugPlaneVisible(config.influenceDebugPlaneVisible);
    }

    if (config.lod !== undefined) {
        this.setLODConfig(config.lod);
    }

    if (config.grassParams !== undefined) {
        this.setGrassParams(config.grassParams);
    }

    if (config.interactionEnabled !== undefined) {
        this.setInteraction(config.interactionEnabled);
    }

    if (config.painterEnabled !== undefined) {
        this.setPainterEnabled(config.painterEnabled);
    }

    if (config.debugBoxes !== undefined) {
      this.setDebugBoxes(config.debugBoxes);
    }

    if (config.visible !== undefined) {
        this.setVisible(config.visible);
    }

    if (config.enabled !== undefined) {
        this.setEnabled(config.enabled);
    }

  if (config.castShadow !== undefined) {
    this.setCastShadow(config.castShadow);
  }
  
  if (config.receiveShadow !== undefined) {
    this.setReceiveShadow(config.receiveShadow);
  }

  if (config.wireframe !== undefined) {
    this.setWireframe(config.wireframe);
  }

    this._syncGUIParams();
    this._syncAllLODGUI();

    return this;
}




  // ------------------------------------------------------------------
  // REALTIME UNIFORM API
  // ------------------------------------------------------------------

  setGrassParam(name, value) { this.grassParams[name] = value; return this; }

  setGrassParams(params = {}) {
    if (!params || typeof params !== "object") {
      throw new Error("Grassworks: uniforms must be an object.");
    }
  
    for (const [name, value] of Object.entries(params)) {
      this.setGrassParam(name, value);
    }

    return this;
  }

  getGrassParams() {
    return { ...this.grassParams };
  }

  getLOD(name) {
    const lod = this.lodDetail[name];
  
    if (!lod) {
      throw new Error(`Grassworks: unknown LOD "${name}".`);
    }
  
    return { ...lod };
  }

  getLODConfig() {
    return {
      high: { ...this.lodDetail.high },
      medium: { ...this.lodDetail.medium },
      low: { ...this.lodDetail.low },
      veryLow: { ...this.lodDetail.veryLow }
    };
  }

  getStats() {
    let visibleTiles = 0;
    let high = 0;
    let medium = 0;
    let low = 0;
    let veryLow = 0;
    let blades = 0;
  
    for (const entry of this.grassTiles) {
      const mesh = entry.tile.getMesh();
  
      if (mesh.visible) {
        visibleTiles++;
        blades += mesh.geometry.instanceCount ?? 0;
      }
  
      switch (mesh.userData.currentLOD) {
        case "high": high++; break;
        case "medium": medium++; break;
        case "low": low++; break;
        case "veryLow": veryLow++; break;
      }
    }
  
    return {
      enabled: this.enabled,
      visible: this.visible,
      grassType: this.grassType,
      tiles: this.grassTiles.length,
      visibleTiles,
      culledTiles: this.grassTiles.length - visibleTiles,
      blades,
      tilesPerLOD: {
        high,
        medium,
        low,
        veryLow
      },
      tileSize: this.tileSize,
      maxDistance: this.maxDistance,
      interactionEnabled: this.interactionEnabled,
      painterEnabled: this.painterEnabled
    };
  }


  refresh() {
    if (this._disposed) return this;
  
    this._recalculateGridSize();
  
    this.cameraTile.x = Math.floor(
      (this.gameCamera.position.x - this.terrainCenter.x) / this.tileSize
    );
  
    this.cameraTile.z = Math.floor(
      (this.gameCamera.position.z - this.terrainCenter.z) / this.tileSize
    );
  
    if (!this.painterEnabled) {
      this._resizeTileGrid(this.gridSizeX, this.gridSizeZ);
    }
  
    if (this.grassMap?.isTexture) {
      this.emptyGrassTiles = this.mapEmptyTiles(this.grassMap);
    }
  
    this.updateTileVisibilityAndLOD(this.gameCamera);

    return this;
  }

  async refreshTerrain() {
    if (this._disposed) {
      throw new Error("Grassworks: cannot refresh a disposed system.");
    }
  
    this.terrainData = await bakeTerrain({
      renderer: this.renderer,
      scene: this.scene,
      terrain: this.terrain,
      resolution: 1024
    });
  
    if (this.terrainData?.bounds) {
      const size = new THREE.Vector3();
  
      this.terrainData.bounds.getSize(size);
  
      this.terrainSizeX = size.x;
      this.terrainSizeZ = size.z;
  
      this.terrainData.bounds.getCenter(this.terrainCenter);
    }
  
    if (this.influenceMap) {
      await this.influenceMap.init(this.terrainData);
    }
  
    this._recalculateGridSize();
  
    this.cameraTile.x = Math.floor(
      (this.gameCamera.position.x - this.terrainCenter.x) / this.tileSize
    );
  
    this.cameraTile.z = Math.floor(
      (this.gameCamera.position.z - this.terrainCenter.z) / this.tileSize
    );
  
    this._resizeTileGrid(
      this.gridSizeX,
      this.gridSizeZ
    );
  
    this.repositionTiles(
      this.cameraTile.x,
      this.cameraTile.z
    );
  
    this.updateTileVisibilityAndLOD(
      this.gameCamera
    );

    this._emit("terrainrefresh", {
      terrain: this.terrain,
      terrainData: this.terrainData
    });
  
    return this.terrainData;
  }


  rebuild() {
    if (this._disposed) {
      throw new Error("Grassworks: cannot rebuild a disposed system.");
    }
  
    this._resizeTileGrid(this.gridSizeX, this.gridSizeZ);
  
    if (this.camera) {
      this.updateTileVisibilityAndLOD(this.camera);
    }
  
    this._emit("rebuild", this);
  
    return this;
  }

_createGrassParamsProxy(params) {
  return new Proxy(params, {
    set: (target, property, value) => {
      target[property] = value;

      this._updateUniform(property, value);

      return true;
    },

    deleteProperty: (target, property) => {
      delete target[property];
      return true;
    },
  });
}

_updateUniform(name, value) {
  if (!this.grassTiles?.length) return;

  const material = this.grassTiles[0].tile.material;
  const uniformObj = material.userData[name];

  if (uniformObj?.value === undefined || uniformObj?.value === null) {
    return;
  }

  const current = uniformObj.value;

  // Vector2
  if (current?.isVector2) {
    current.set(value.x, value.y);
  }

  // Vector3
  else if (current?.isVector3) {
    current.set(value.x, value.y, value.z);
  }

  // Vector4
  else if (current?.isVector4) {
    current.set(value.x, value.y, value.z, value.w);
  }

  // Color coming in as HEX
  else if (current?.isColor) {
    current.set(value);
  }

  // Numbers / everything else
  else {
    uniformObj.value = value;
  }
}

_syncLODShaderParams() {
  for (const entry of this.grassTiles) {
      entry.tile.setLODShaderParams(
          this.lodDetail,
          this.lodTransitionWidth,
          this.lodEndTransitionWidth
      );
  }
}

setInteraction(enabled){
  if(this.influenceMap){
  this.interactionEnabled = enabled
  this.influenceMap.clear()
  }
  return this;
}

setInfluenceRecoverySpeed(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error("Grassworks: influenceRecoverySpeed must be a number between 0 and 1.");
  }

  this.influenceRecoverySpeed = value;

  if (this.influenceMap) {
    this.influenceMap.recoverySpeed = value;
  }

  if (this.guiParams) {
    this.guiParams.influenceRecoverySpeed = value;
    this.guiInfluenceRecoverySpeed?.updateDisplay?.();
  }

  return this;
}

setInfluenceDebugPlaneVisible(enabled) {
  this.influenceDebugPlaneVisible = Boolean(enabled);

  if (this.influenceMap?.debugPlane) {
    this.influenceMap.debugPlane.visible = this.influenceDebugPlaneVisible;
  }

  if (this.guiParams) {
    this.guiParams.influenceDebugPlaneVisible = this.influenceDebugPlaneVisible;
    this.guiInfluenceDebugPlaneVisible?.updateDisplay?.();
  }

  return this;
}


setInfluenceWorldSize(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new Error(
          "Grassworks: interactionWorldSize must be a number greater than 0."
      );
  }

  if (value === this.influenceWorldSize) return this;

  this.influenceWorldSize = value;

  if (this.influenceMap) {
      this.influenceMap.setWorldSize(value);
  }

  for (const entry of this.grassTiles) {
      const material = entry.tile.getMesh().material;
      if (material?.userData?.influenceSize) {
          material.userData.influenceSize.value = value;
      }
  }

  this.repositionTiles(
      this.cameraTile.x,
      this.cameraTile.z
  );

  if (this.guiParams) {
      this.guiParams.interactionWorldSize = value;
      this.guiInteractionWorldSize?.updateDisplay?.();
  }

  return this;
}

async setInfluenceResolution(value) {
  if (!Number.isInteger(value) || value <= 0) {
      throw new Error(
          "Grassworks: interactionResolution must be a positive integer."
      );
  }

  if (value === this.influenceResolution) return this;

  if (this.influenceMap) {
      this.influenceMap.setResolution(value);

      const newTexture = this.influenceMap.texture;

  
      this.grassTiles.forEach((v) => {
        v.tile.setInfluenceTex?.(newTexture);
      });
          
      
  }

  this.influenceResolution = value;

  if (this.guiParams) {
      this.guiParams.interactionResolution = value;
      this.guiInteractionResolution?.updateDisplay?.();
  }

  return this;
}


setTileSize(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error("Grassworks: tileSize must be a number greater than 0.");
  }

  if (value === this.tileSize) return this;

  const oldGeometries = this.geometries;

  this.tileSize = value;

  // Rebuild all shared geometries using the new tile size.
  const newGeometries = this._createLODGeometries();

  this.geometries = newGeometries;

  // Give every existing tile the new geometry set and invalidate
  // whatever LOD/size it was previously using.
  for (const entry of this.grassTiles) {
    const tile = entry.tile;

    tile.tileSize = value;
    tile.geometries = newGeometries;

    const mesh = tile.getMesh();

    mesh.userData.currentLOD = null;
  }

  // Recalculate the amount of tiles required for the new size.
  if (this.terrainData?.bounds) {
    this._recalculateGridSize();

    // Calculate camera tile using the NEW tile size.
    this.cameraTile.x = Math.floor(
      (this.gameCamera.position.x - this.terrainCenter.x) /
        this.tileSize
    );

    this.cameraTile.z = Math.floor(
      (this.gameCamera.position.z - this.terrainCenter.z) /
        this.tileSize
    );

    // Resize the tile pool.
    if (!this.painterEnabled) {
      this._resizeTileGrid(
        this.gridSizeX,
        this.gridSizeZ
      );
    }

    // Always reposition after resizing.
    this.repositionTiles(
      this.cameraTile.x,
      this.cameraTile.z
    );
  }

  // Recalculate grass-map coverage.
  if (this.grassMap?.isTexture) {
    this.emptyGrassTiles = this.mapEmptyTiles(this.grassMap);
  }

  // ------------------------------------------------------------
  // IMPORTANT:
  // Re-evaluate EVERY tile, including tiles outside maxDistance.
  // This makes sure no tile keeps its old-size geometry.
  // ------------------------------------------------------------

  for (const entry of this.grassTiles) {
    const tile = entry.tile;
    const mesh = tile.getMesh();

    mesh.userData.currentLOD = null;

    // Force the tile to the lowest/new geometry immediately.
    tile.setGeometry(
      this.geometries.veryLow,
      "veryLow"
    );

    mesh.userData.currentLOD = "veryLow";
  }

  // Now calculate visibility and the correct LOD for tiles
  // that are actually within range.
  if (this.gameCamera) {
    this.updateTileVisibilityAndLOD(
      this.gameCamera
    );
  }

  // Dispose old geometries only after every tile has switched
  // to the new geometry set.
  oldGeometries?.high?.dispose();
  oldGeometries?.medium?.dispose();
  oldGeometries?.low?.dispose();
  oldGeometries?.veryLow?.dispose();

  this._updateDebugBoxes();

  if (this.guiParams) {
    this.guiParams.tileSize = value;
    this.guiTileSize?.updateDisplay?.();
  }

  return this;
}
setLOD(name, params = {}) {
  const validLODs = [
    "high",
    "medium",
    "low",
    "veryLow"
  ];

  if (!validLODs.includes(name)) {
    throw new Error(
      `Grassworks: invalid LOD "${name}". ` +
      `Expected one of: ${validLODs.join(", ")}`
    );
  }

  const current = this.lodDetail[name];

  const next = {
    ...current,
    ...params
  };

  // ------------------------------------------------------------
  // Validate
  // ------------------------------------------------------------
  this._validateLOD(name, next);

  // ------------------------------------------------------------
  // Determine what actually changed
  // ------------------------------------------------------------

  const distanceChanged =
    next.distance !== current.distance;

  const geometryChanged =
    next.density !== current.density ||
    next.detail !== current.detail;


  // Nothing changed
  if (!distanceChanged && !geometryChanged) {
    return this;
  }

  // ------------------------------------------------------------
  // Update LOD configuration
  // ------------------------------------------------------------

  this.lodDetail[name] = next;

  this._syncLODShaderParams();

  // ------------------------------------------------------------
  // Distance-only change
  // ------------------------------------------------------------

  if (!geometryChanged) {
    this.updateTileVisibilityAndLOD(this.gameCamera);
  
    this._syncLODGUI(name);
  
    this._emit("lodchange", {
      lod: name,
      config: { ...this.lodDetail[name] }
    });
  
    return this;
  }

  // ------------------------------------------------------------
  // Geometry changed
  // ------------------------------------------------------------

  const oldGeometries = this.geometries;

  const newGeometries =
    this._createLODGeometries(this.lodDetail);

  // ------------------------------------------------------------
  // Swap geometry set on every tile
  // ------------------------------------------------------------

  for (const entry of this.grassTiles) {
    const tile = entry.tile;

    tile.geometries = newGeometries;
    tile.getMesh().userData.currentLOD = null;

    // Reset to low first.
    // updateTileVisibilityAndLOD() will immediately
    // assign the correct LOD based on distance.

  }

  // ------------------------------------------------------------
  // Make new geometry set active
  // ------------------------------------------------------------

  this.geometries = newGeometries;

  // ------------------------------------------------------------
  // Dispose old shared geometries
  // ------------------------------------------------------------

  oldGeometries?.high?.dispose();
  oldGeometries?.medium?.dispose();
  oldGeometries?.low?.dispose();
  oldGeometries?.veryLow?.dispose();

  // ------------------------------------------------------------
  // Immediately recalculate LOD
  // ------------------------------------------------------------

  this.updateTileVisibilityAndLOD(
    this.gameCamera
  );

  this._syncLODGUI(name);

  this._emit("lodchange", {
    lod: name,
    config: { ...this.lodDetail[name] }
  });

  return this;
}

_validateLOD(name, config) {
  if (!config || typeof config !== "object") {
    throw new Error(`Grassworks: ${name} configuration must be an object.`);
  }

  if (typeof config.distance !== "number" || !Number.isFinite(config.distance) || config.distance < 0 || config.distance > 1) {
    throw new Error(`Grassworks: ${name}.distance must be a number between 0 and 1.`);
  }

  if (typeof config.density !== "number" || !Number.isFinite(config.density) || config.density <= 0) {
    throw new Error(`Grassworks: ${name}.density must be a number greater than 0.`);
  }

  if (typeof config.detail !== "number" || !Number.isFinite(config.detail) || config.detail <= 0) {
    throw new Error(`Grassworks: ${name}.detail must be a number greater than 0.`);
  }
}

setLODConfig(config = {}) {
  const names = ["high", "medium", "low", "veryLow"];

  if (!config || typeof config !== "object") {
    throw new Error("Grassworks: LOD configuration must be an object.");
  }

  for (const name of Object.keys(config)) {
    if (!names.includes(name)) {
      throw new Error(`Grassworks: invalid LOD "${name}". Expected one of: ${names.join(", ")}`);
    }
  }

  let geometryChanged = false;
  let changed = false;

  const nextConfig = {
    high: { ...this.lodDetail.high },
    medium: { ...this.lodDetail.medium },
    low: { ...this.lodDetail.low },
    veryLow: { ...this.lodDetail.veryLow }
  };

  for (const name of names) {
    if (!config[name]) continue;

    const current = this.lodDetail[name];
    const next = {
      ...current,
      ...config[name]
    };

    this._validateLOD(name, next);

    if (next.distance !== current.distance || next.density !== current.density || next.detail !== current.detail) {
      changed = true;
    }

    if (next.density !== current.density || next.detail !== current.detail) {
      geometryChanged = true;
    }

    nextConfig[name] = next;
  }

  if (!changed) {
    return this;
  }

  this.lodDetail = nextConfig;

  this._syncLODShaderParams();

  // Rebuild geometries only if density/detail changed
  if (geometryChanged) {
    const oldGeometries = this.geometries;
    const newGeometries = this._createLODGeometries(this.lodDetail);

    for (const entry of this.grassTiles) {
      entry.tile.geometries = newGeometries;
      entry.tile.getMesh().userData.currentLOD = null;
    }

    this.geometries = newGeometries;

    oldGeometries?.high?.dispose();
    oldGeometries?.medium?.dispose();
    oldGeometries?.low?.dispose();
    oldGeometries?.veryLow?.dispose();
  }

  this.updateTileVisibilityAndLOD(this.gameCamera);
  this._syncAllLODGUI();

  this._emit("lodchange", {
    config: this.getLODConfig()
  });

  return this;
}


setLODTransitionWidth(value) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw new Error(
      "Grassworks: lodTransitionWidth must be a non-negative number."
    );
  }

  this.lodTransitionWidth = value;

  this._syncLODShaderParams();

  if (this.guiParams) {
    this.guiParams.lodTransitionWidth = value;
    this.guiLODTransitionWidth?.updateDisplay?.();
  }

  return this;
}

setLODEndTransitionWidth(value) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw new Error(
      "Grassworks: lodEndTransitionWidth must be a non-negative number."
    );
  }

  this.lodEndTransitionWidth = value;

  this._syncLODShaderParams();

  if (this.guiParams) {
    this.guiParams.lodEndTransitionWidth = value;
    this.guiLODEndTransitionWidth?.updateDisplay?.();
  }

  return this;
}

setMaxDistance(value) {
  if (typeof value !== "number" || value <= 0) {
    throw new Error(
      "Grassworks: maxDistance must be a number greater than 0."
    );
  }

  if (value === this.maxDistance) return this;

  this.maxDistance = value;
  this.MAX_DISTANCE_SQ =
    value * value;


  // Update existing tiles
  for (const entry of this.grassTiles) {
    const tile = entry.tile;

    tile.maxDistance = value;

    if (tile.material?.userData?.maxDistance) {
      tile.material.userData.maxDistance.value =
        value;
    }

    if (tile.tempMaterial?.userData?.maxDistance) {
      tile.tempMaterial.userData.maxDistance.value =
        value;
    }
  }

  // Recalculate how many tiles are needed
  if (this.terrainData?.bounds && !this.painterEnabled) {
    const oldGridSizeX = this.gridSizeX;
    const oldGridSizeZ = this.gridSizeZ;

    this._recalculateGridSize();

    if (
      oldGridSizeX !== this.gridSizeX ||
      oldGridSizeZ !== this.gridSizeZ
    ) {
      this._resizeTileGrid(
        this.gridSizeX,
        this.gridSizeZ
      );
    }
  }

  this.updateTileVisibilityAndLOD(
    this.gameCamera
  );

  this._updateDebugBoxes();

  if (this.guiParams) {
    this.guiParams.maxDistance = value;
    this.guiMaxDistance?.updateDisplay?.();
  }

  return this;
}


async setGrassType(type) {
  console.log(this.grassParams,"yoyoyo")
  if (type !== "blade" && type !== "billboard") { throw new Error(`Grassworks: invalid grass type "${type}".`); }
  if (this.grassType === type) return this;

  const presetParams =
  type === "blade"
    ? PRESETSBLADE[this._preset]
    : PRESETSBILLBOARD["default"];

this.grassParams =
  this._createGrassParamsProxy({
    ...presetParams,
    ...(this.additionalParams || {})
  });
  this.grassType = type;



   const newGeometries = this._createLODGeometries(this.lodDetail);
  const oldGeometries = this.geometries;

  for (const entry of this.grassTiles) { entry.tile.setGrassType(this.grassType, newGeometries); }

  this.geometries = newGeometries;

  oldGeometries?.high?.dispose();
  oldGeometries?.medium?.dispose();
  oldGeometries?.low?.dispose();
  oldGeometries?.veryLow?.dispose();

  Object.entries(this.grassParams).forEach(([key, value]) => { this.setGrassParam(key, value); });

  this.updateTileVisibilityAndLOD(this.gameCamera);
  this._syncGUIParams();
  this._updateGUIForGrassType();

  this._emit("grasstypechange", { grassType: type });

  return this;
}


set preset(newValue) {
  if (!newValue) return;

  if (this.grassType !== "blade" && newValue!=="default") {
    throw new Error(
      "Grassworks: presets are only available for blade grass."
    );
  }

  if (!PRESETSBLADE[newValue]) {
    throw new Error(
      `Grassworks: unknown preset "${newValue}". Available presets: ${Object.keys(PRESETSBLADE).join(", ")}`
    );
  }

  this._preset = newValue;

  const presetParams = this.grassType=="blade" ? PRESETSBLADE[newValue] : PRESETSBILLBOARD[newValue];

  this.grassParams = this._createGrassParamsProxy({
    ...presetParams,
    ...(this.additionalParams || {})
  });

  Object.entries(this.grassParams).forEach(([key, value]) => {
    this.setGrassParam(key, value);
  });
}

setPreset(name) {
  if (this._disposed) {
    throw new Error(
      "Grassworks: cannot set preset on a disposed system."
    );
  }

  if (this.grassType !== "blade") {
    throw new Error(
      "Grassworks: presets are only available for blade grass."
    );
  }

  if (!PRESETSBLADE[name]) {
    throw new Error(
      `Grassworks: unknown preset "${name}". Available presets: ${Object.keys(PRESETSBLADE).join(", ")}`
    );
  }

  if (name === this._preset) return this;

  const previous = this._preset;

  this.preset = name;

  this._syncGUIParams();

  this._emit("presetchange", {
    preset: name,
    previousPreset: previous
  });

  return this;
}

getPreset() {
  return this._preset;
}

getPresets() {
  if (this.grassType !== "blade") {
    return [];
  }

  return Object.keys(PRESETSBLADE);
}

createGUI() {

  if (this.gui) return this.gui;

  const gui = new GrassGUI({
    title: "Controls",
    width: 400,
    getConfig: () => this.toJSON()
  });

  this.gui = gui;

  // ============================================================
  // GUI PARAMS
  // ============================================================

  this.guiParams = {
    preset: this.getPreset(),
    type: this.grassType,
    castShadow: this.castShadow,
receiveShadow: this.receiveShadow,

    maxDistance: this.maxDistance,
    tileSize: this.tileSize,
    debugBoxes: this.debugBoxes,
    wireframe: this.wireframe,

    interactionWorldSize: this.influenceWorldSize,
    interactionResolution: this.influenceResolution,
    influenceRecoverySpeed: this.influenceRecoverySpeed,
    influenceDebugPlaneVisible: this.influenceDebugPlaneVisible,

    baseColor: this.grassParams.baseColor ?? "#354d12",
    tipColor: this.grassParams.tipColor ?? "#6da300",
    variationColor: this.grassParams.variationColor ?? "#bda400",

    bladeWidth: this.grassParams.bladeWidth ?? 0.2,
    bladeHeight: this.grassParams.bladeHeight ?? 2,
    bladeStiffness: this.grassParams.bladeStiffness ?? 1,
    baseBend: this.grassParams.baseBend ?? 0.1,
    baseBendScale: this.grassParams.baseBendScale ?? 1,

    windIntensity: this.grassParams.windIntensity ?? 2,
    windDirection: this.grassParams.windDirection ?? 0,
    windNoiseScale: this.grassParams.windNoiseScale ?? 0.2,
    simulationSpeed: this.grassParams.simulationSpeed ?? 0.6,

    sheen: this.grassParams.sheen ?? 0.25,
    aoIntensity: this.grassParams.aoIntensity ?? 0.6,

    heightVariationIntensity: this.grassParams.heightVariationIntensity ?? 0.6,
    widthVariationIntensity: this.grassParams.widthVariationIntensity ?? 0.5,
    colorVariationIntensity: this.grassParams.colorVariationIntensity ?? 0.4,
    colorNoiseScale: this.grassParams.colorNoiseScale ?? 1,

    useTextureColor: this.grassParams.useTextureColor ?? false,
    useBladeTexture: this.grassParams.useBladeTexture ?? true,

    lodHighDistance: this.lodDetail.high.distance,
    lodHighDensity: this.lodDetail.high.density,
    lodHighDetail: this.lodDetail.high.detail,

    lodMediumDistance: this.lodDetail.medium.distance,
    lodMediumDensity: this.lodDetail.medium.density,
    lodMediumDetail: this.lodDetail.medium.detail,

    lodLowDistance: this.lodDetail.low.distance,
    lodLowDensity: this.lodDetail.low.density,
    lodLowDetail: this.lodDetail.low.detail,

    lodVeryLowDistance: this.lodDetail.veryLow.distance,
    lodVeryLowDensity: this.lodDetail.veryLow.density,
    lodVeryLowDetail: this.lodDetail.veryLow.detail,

    lodTransitionWidth: this.lodTransitionWidth,
lodEndTransitionWidth: this.lodEndTransitionWidth,
  };


  // ============================================================
  // GRASS
  // ============================================================

  const grassFolder = gui.addFolder("Grass");

  this.guiGrassType = grassFolder
  .add(this.guiParams, "type", ["blade", "billboard"])
  .name("Grass Type")
  .onChange(async (value) => {
    await this.setGrassType(value);
    this._syncGUIParams();
    this._updateGUIForGrassType();
  });

  this.guiPreset = grassFolder
    .add(this.guiParams, "preset", presetsBladeOptions)
    .name("Preset")
    .onChange((value) => {
      this.setPreset(value);
    });

    this.guiCastShadow = grassFolder
  .add(this.guiParams, "castShadow")
  .name("Cast Shadow")
  .onChange((value) => {
    this.setCastShadow(value);
  });

this.guiReceiveShadow = grassFolder
  .add(this.guiParams, "receiveShadow")
  .name("Receive Shadow")
  .onChange((value) => {
    this.setReceiveShadow(value);
  });

  this.guiWireframe = grassFolder
  .add(this.guiParams, "wireframe")
  .name("Wireframe")
  .onChange((value) => {
    this.setWireframe(value);
  });

  


  // ============================================================
  // APPEARANCE
  // ============================================================

  const appearanceFolder = gui.addFolder("Appearance");

  this.guiBaseColor = appearanceFolder
    .addColor(this.guiParams, "baseColor")
    .name("Base Color")
    .onChange((value) => {
      this.grassParams.baseColor = value;
    });

  this.guiTipColor = appearanceFolder
    .addColor(this.guiParams, "tipColor")
    .name("Tip Color")
    .onChange((value) => {
      this.grassParams.tipColor = value;
    });

  this.guiVariationColor = appearanceFolder
    .addColor(this.guiParams, "variationColor")
    .name("Variation Color")
    .onChange((value) => {
      this.grassParams.variationColor = value;
    });

  this.guiSheen = appearanceFolder
    .add(this.guiParams, "sheen", 0, 1, 0.01)
    .name("Sheen")
    .onChange((value) => {
      this.grassParams.sheen = value;
    });

  this.guiAOIntensity = appearanceFolder
    .add(this.guiParams, "aoIntensity", 0, 1, 0.01)
    .name("AO Intensity")
    .onChange((value) => {
      this.grassParams.aoIntensity = value;
    });


  // ============================================================
  // BLADE
  // ============================================================

  const bladeFolder = gui.addFolder("Blade");

  this.guiBladeWidth = bladeFolder
    .add(this.guiParams, "bladeWidth", 0.01, 5, 0.01)
    .name("Width")
    .onChange((value) => {
      this.grassParams.bladeWidth = value;
    });

  this.guiBladeHeight = bladeFolder
    .add(this.guiParams, "bladeHeight", 0.01, 10, 0.01)
    .name("Height")
    .onChange((value) => {
      this.grassParams.bladeHeight = value;
    });

  this.guiBladeStiffness = bladeFolder
    .add(this.guiParams, "bladeStiffness", 0, 5, 0.01)
    .name("Stiffness")
    .onChange((value) => {
      this.grassParams.bladeStiffness = value;
    });

  this.guiBaseBend = bladeFolder
    .add(this.guiParams, "baseBend", 0, 1, 0.01)
    .name("Base Bend")
    .onChange((value) => {
      this.grassParams.baseBend = value;
    });

  this.guibaseBendScale = bladeFolder
    .add(this.guiParams, "baseBendScale", 0, 2, 0.01)
    .name("Base Bend Scale")
    .onChange((value) => {
      this.grassParams.baseBendScale = value;
    });

  this.guiUseBladeTexture = bladeFolder
    .add(this.guiParams, "useBladeTexture")
    .name("Use Blade Texture")
    .onChange((value) => {
      this.grassParams.useBladeTexture = value;
    });


  // ============================================================
  // WIND & SIMULATION
  // ============================================================

  const windFolder = gui.addFolder("Wind & Simulation");

  this.guiWindIntensity = windFolder
    .add(this.guiParams, "windIntensity", 0, 10, 0.01)
    .name("Intensity")
    .onChange((value) => {
      this.grassParams.windIntensity = value;
    });

  this.guiWindDirection = windFolder
    .add(this.guiParams, "windDirection", -Math.PI, Math.PI, 0.01)
    .name("Direction")
    .onChange((value) => {
      this.grassParams.windDirection = value;
    });

  this.guiWindNoiseScale = windFolder
    .add(this.guiParams, "windNoiseScale", 0, 2, 0.01)
    .name("Noise Scale")
    .onChange((value) => {
      this.grassParams.windNoiseScale = value;
    });

  this.guiSimulationSpeed = windFolder
    .add(this.guiParams, "simulationSpeed", 0, 5, 0.01)
    .name("Simulation Speed")
    .onChange((value) => {
      this.grassParams.simulationSpeed = value;
    });


  // ============================================================
  // VARIATION
  // ============================================================

  const variationFolder = gui.addFolder("Variation");

  this.guiHeightVariationIntensity = variationFolder
    .add(this.guiParams, "heightVariationIntensity", 0, 3, 0.01)
    .name("Height")
    .onChange((value) => {
      this.grassParams.heightVariationIntensity = value;
    });

  this.guiWidthVariationIntensity = variationFolder
    .add(this.guiParams, "widthVariationIntensity", 0, 3, 0.01)
    .name("Width")
    .onChange((value) => {
      this.grassParams.widthVariationIntensity = value;
    });

  this.guiColorVariationIntensity = variationFolder
    .add(this.guiParams, "colorVariationIntensity", 0, 3, 0.01)
    .name("Color")
    .onChange((value) => {
      this.grassParams.colorVariationIntensity = value;
    });

  this.guiColorNoiseScale = variationFolder
    .add(this.guiParams, "colorNoiseScale", 0, 3, 0.01)
    .name("Color Noise Scale")
    .onChange((value) => {
      this.grassParams.colorNoiseScale = value;
    });

  this.guiUseTextureColor = variationFolder
    .add(this.guiParams, "useTextureColor")
    .name("Use Texture Color")
    .onChange((value) => {
      this.grassParams.useTextureColor = value;
    });


  // ============================================================
  // INTERACTION
  // ============================================================

  const interactionFolder = gui.addFolder("Interaction");

  this.guiInteractionWorldSize = interactionFolder
    .add(this.guiParams, "interactionWorldSize", 5, 1000, 1)
    .name("World Size")
    .onChange((value) => {
      this.setInfluenceWorldSize(value);
    });

  this.guiInteractionResolution = interactionFolder
    .add(this.guiParams, "interactionResolution", 32, 1024, 32)
    .name("Resolution")
    .onChange(async (value) => {
      await this.setInfluenceResolution(value);
    });

  this.guiInfluenceRecoverySpeed = interactionFolder
    .add(this.guiParams, "influenceRecoverySpeed", 0, 1, 0.001)
    .name("Recovery Speed")
    .onChange((value) => {
      this.setInfluenceRecoverySpeed(value);
    });

  this.guiInfluenceDebugPlaneVisible = interactionFolder
    .add(this.guiParams, "influenceDebugPlaneVisible")
    .name("Debug Plane")
    .onChange((value) => {
      this.setInfluenceDebugPlaneVisible(value);
    });


  // ============================================================
  // LOD & TILING
  // ============================================================
  const lodFolder = gui.addFolder("LOD & Tiling");

  this.guiTileSize = lodFolder
    .add(this.guiParams, "tileSize", 2, 50, 1)
    .name("Tile Size")
    .onChange((value) => {
      this.setTileSize(value);
    });
  
  this.guiMaxDistance = lodFolder
    .add(this.guiParams, "maxDistance", 10, 250, 1)
    .name("Max Distance")
    .onChange((value) => {
      this.setMaxDistance(value);
    });

    this.guiLODTransitionWidth = lodFolder
  .add(
    this.guiParams,
    "lodTransitionWidth",
    0,
    0.2,
    0.001
  )
  .name("Transition Width")
  .onChange((value) => {
    this.setLODTransitionWidth(value);
  });

this.guiLODEndTransitionWidth = lodFolder
  .add(
    this.guiParams,
    "lodEndTransitionWidth",
    0,
    0.25,
    0.001
  )
  .name("End Transition Width")
  .onChange((value) => {
    this.setLODEndTransitionWidth(value);
  });
  
  this.guiDebugBoxes = lodFolder
    .add(this.guiParams, "debugBoxes")
    .name("Debug Tiles")
    .onChange((value) => {
      this.setDebugBoxes(value);
    });

  // ============================================================
  // LOD LEVELS
  // ============================================================

  const highFolder = lodFolder.addFolder("High");
  highFolder.close();

  this.guiLODHighDistance = highFolder
    .add(this.guiParams, "lodHighDistance", 0, 1, 0.01)
    .name("Distance")
    .onChange((value) => {
      this.setLOD("high", { distance: value });
    });

  this.guiLODHighDensity = highFolder
    .add(this.guiParams, "lodHighDensity", 1, 10, 0.01)
    .name("Density")
    .onChange((value) => {
      this.setLOD("high", { density: value });
    });

  this.guiLODHighDetail = highFolder
    .add(this.guiParams, "lodHighDetail", 1, 10, 1)
    .name("Detail")
    .onChange((value) => {
      this.setLOD("high", { detail: value });
    });


  const mediumFolder = lodFolder.addFolder("Medium");
  mediumFolder.close();

  this.guiLODMediumDistance = mediumFolder
    .add(this.guiParams, "lodMediumDistance", 0, 1, 0.01)
    .name("Distance")
    .onChange((value) => {
      this.setLOD("medium", { distance: value });
    });

  this.guiLODMediumDensity = mediumFolder
    .add(this.guiParams, "lodMediumDensity", 1, 10, 0.01)
    .name("Density")
    .onChange((value) => {
      this.setLOD("medium", { density: value });
    });

  this.guiLODMediumDetail = mediumFolder
    .add(this.guiParams, "lodMediumDetail", 1, 10, 1)
    .name("Detail")
    .onChange((value) => {
      this.setLOD("medium", { detail: value });
    });


  const lowFolder = lodFolder.addFolder("Low");
  lowFolder.close();

  this.guiLODLowDistance = lowFolder
    .add(this.guiParams, "lodLowDistance", 0, 1, 0.01)
    .name("Distance")
    .onChange((value) => {
      this.setLOD("low", { distance: value });
    });

  this.guiLODLowDensity = lowFolder
    .add(this.guiParams, "lodLowDensity", 1, 10, 0.01)
    .name("Density")
    .onChange((value) => {
      this.setLOD("low", { density: value });
    });

  this.guiLODLowDetail = lowFolder
    .add(this.guiParams, "lodLowDetail", 1, 10, 1)
    .name("Detail")
    .onChange((value) => {
      this.setLOD("low", { detail: value });
    });


  const veryLowFolder = lodFolder.addFolder("Very Low");
  veryLowFolder.close();

  this.guiLODVeryLowDistance = veryLowFolder
    .add(this.guiParams, "lodVeryLowDistance", 0, 1, 0.01)
    .name("Distance")
    .onChange((value) => {
      this.setLOD("veryLow", { distance: value });
    });

  this.guiLODVeryLowDensity = veryLowFolder
    .add(this.guiParams, "lodVeryLowDensity", 1, 10, 0.01)
    .name("Density")
    .onChange((value) => {
      this.setLOD("veryLow", { density: value });
    });

  this.guiLODVeryLowDetail = veryLowFolder
    .add(this.guiParams, "lodVeryLowDetail", 1, 10, 1)
    .name("Detail")
    .onChange((value) => {
      this.setLOD("veryLow", { detail: value });
    });


  // ============================================================
  // FINAL GUI STATE
  // ============================================================

  this._updateGUIForGrassType();

  return gui;
}

_syncLODGUI(name) {
  if (!this.guiParams) return;

  const lod = this.lodDetail[name];

  if (!lod) return;

  if (name === "high") {
    this.guiParams.lodHighDistance = lod.distance;
    this.guiParams.lodHighDensity = lod.density;
    this.guiParams.lodHighDetail = lod.detail;

    this.guiLODHighDistance?.updateDisplay?.();
    this.guiLODHighDensity?.updateDisplay?.();
    this.guiLODHighDetail?.updateDisplay?.();
  }

  if (name === "medium") {
    this.guiParams.lodMediumDistance = lod.distance;
    this.guiParams.lodMediumDensity = lod.density;
    this.guiParams.lodMediumDetail = lod.detail;

    this.guiLODMediumDistance?.updateDisplay?.();
    this.guiLODMediumDensity?.updateDisplay?.();
    this.guiLODMediumDetail?.updateDisplay?.();
  }

  if (name === "low") {
    this.guiParams.lodLowDistance = lod.distance;
    this.guiParams.lodLowDensity = lod.density;
    this.guiParams.lodLowDetail = lod.detail;

    this.guiLODLowDistance?.updateDisplay?.();
    this.guiLODLowDensity?.updateDisplay?.();
    this.guiLODLowDetail?.updateDisplay?.();
  }

  if (name === "veryLow") {
    this.guiParams.lodVeryLowDistance = lod.distance;
    this.guiParams.lodVeryLowDensity = lod.density;
    this.guiParams.lodVeryLowDetail = lod.detail;

    this.guiLODVeryLowDistance?.updateDisplay?.();
    this.guiLODVeryLowDensity?.updateDisplay?.();
    this.guiLODVeryLowDetail?.updateDisplay?.();
  }
}

_syncAllLODGUI() {
  this._syncLODGUI("high");
  this._syncLODGUI("medium");
  this._syncLODGUI("low");
  this._syncLODGUI("veryLow");
}


_syncGUIParams() {
  if (!this.guiParams) return;

  const params = this.grassParams;

  this.guiParams.preset = this.getPreset();
  this.guiParams.type = this.grassType;

  this.guiParams.tileSize = this.tileSize;
  this.guiParams.maxDistance = this.maxDistance;
  this.guiParams.lodTransitionWidth =
  this.lodTransitionWidth;

this.guiParams.lodEndTransitionWidth =
  this.lodEndTransitionWidth;
  this.guiParams.debugBoxes = this.debugBoxes;
this.guiDebugBoxes?.updateDisplay?.();

this.guiParams.wireframe = this.wireframe;
this.guiWireframe?.updateDisplay?.();

  this.guiParams.interactionWorldSize = this.influenceWorldSize;
this.guiParams.interactionResolution = this.influenceResolution;
this.guiInteractionWorldSize?.updateDisplay?.();
this.guiInteractionResolution?.updateDisplay?.();

  this.guiParams.influenceRecoverySpeed = this.influenceRecoverySpeed;
this.guiParams.influenceDebugPlaneVisible = this.influenceDebugPlaneVisible;
this.guiInfluenceRecoverySpeed?.updateDisplay?.();
this.guiInfluenceDebugPlaneVisible?.updateDisplay?.();

  this.guiParams.baseColor = params.baseColor ?? this.guiParams.baseColor;
  this.guiParams.tipColor = params.tipColor ?? this.guiParams.tipColor;
  this.guiParams.bladeWidth = params.bladeWidth ?? this.guiParams.bladeWidth;
  this.guiParams.bladeHeight = params.bladeHeight ?? this.guiParams.bladeHeight;
  this.guiParams.bladeStiffness = params.bladeStiffness ?? this.guiParams.bladeStiffness;

  this.guiParams.windIntensity = params.windIntensity ?? this.guiParams.windIntensity;
  this.guiParams.windDirection = params.windDirection ?? this.guiParams.windDirection;
  this.guiParams.windNoiseScale = params.windNoiseScale ?? this.guiParams.windNoiseScale;
  this.guiParams.simulationSpeed = params.simulationSpeed ?? this.guiParams.simulationSpeed;

  this.guiParams.baseBend = params.baseBend ?? this.guiParams.baseBend;
  this.guiParams.baseBendScale = params.baseBendScale ?? this.guiParams.baseBendScale;
  this.guiParams.sheen = params.sheen ?? this.guiParams.sheen;
  this.guiParams.aoIntensity = params.aoIntensity ?? this.guiParams.aoIntensity;

  this.guiParams.heightVariationIntensity = params.heightVariationIntensity ?? this.guiParams.heightVariationIntensity;
  this.guiParams.widthVariationIntensity = params.widthVariationIntensity ?? this.guiParams.widthVariationIntensity;
  this.guiParams.colorVariationIntensity = params.colorVariationIntensity ?? this.guiParams.colorVariationIntensity;

  this.guiParams.variationColor = params.variationColor ?? this.guiParams.variationColor;
  this.guiParams.colorNoiseScale = params.colorNoiseScale ?? this.guiParams.colorNoiseScale;

  this.guiParams.useTextureColor = params.useTextureColor ?? this.guiParams.useTextureColor;
  this.guiParams.useBladeTexture = params.useBladeTexture ?? this.guiParams.useBladeTexture;

  // Refresh every GUI controller
  this.guiPreset?.updateDisplay?.();
  this.guiTileSize?.updateDisplay?.();
  this.guiMaxDistance?.updateDisplay?.();

  this.guiBaseColor?.updateDisplay?.();
  this.guiTipColor?.updateDisplay?.();
  this.guiVariationColor?.updateDisplay?.();

  this.guiBladeWidth?.updateDisplay?.();
  this.guiBladeHeight?.updateDisplay?.();
  this.guiBladeStiffness?.updateDisplay?.();

  this.guiWindIntensity?.updateDisplay?.();
  this.guiWindDirection?.updateDisplay?.();
  this.guiWindNoiseScale?.updateDisplay?.();
  this.guiSimulationSpeed?.updateDisplay?.();

  this.guiBaseBend?.updateDisplay?.();
  this.guibaseBendScale?.updateDisplay?.();
  this.guiSheen?.updateDisplay?.();
  this.guiAOIntensity?.updateDisplay?.();

  this.guiHeightVariationIntensity?.updateDisplay?.();
  this.guiWidthVariationIntensity?.updateDisplay?.();
  this.guiColorVariationIntensity?.updateDisplay?.();
  this.guiColorNoiseScale?.updateDisplay?.();

  this.guiUseTextureColor?.updateDisplay?.();
  this.guiUseBladeTexture?.updateDisplay?.();

  this.guiLODTransitionWidth?.updateDisplay?.();
this.guiLODEndTransitionWidth?.updateDisplay?.();

  this._syncAllLODGUI();
}


_updateGUIForGrassType() {
  if (!this.gui) return;

  const isBlade = this.grassType === "blade";

  const setControllerVisible = (controller, visible) => {
    if (!controller) return;
  
    controller.domElement.style.display =
      visible ? "" : "none";
  };

  setControllerVisible(
    this.guiBladeStiffness,
    isBlade
  );

  setControllerVisible(
    this.guiBaseBend,
    isBlade
  );

  setControllerVisible(
    this.guibaseBendScale,
    isBlade
  );

  setControllerVisible(
    this.guiUseTextureColor,
    !isBlade
  );

  setControllerVisible(
    this.guiUseBladeTexture,
    isBlade
  );

  setControllerVisible(this.guiPreset, isBlade);

  if (this.guiPreset) {
    this.guiPreset.options?.(this.getPresets());
    this.guiParams.preset = this.getPreset();
    this.guiPreset.updateDisplay?.();
  }
}


setCamera(camera) {
  if (!(camera instanceof THREE.Camera)) {
    throw new Error("Grassworks: camera must be a THREE.Camera.");
  }

  if (camera === this.camera) return this;

  this.camera = camera;
  this.gameCamera = camera;

  for (const entry of this.grassTiles) {
    entry.tile.camera = camera;
  }

  if (this.orbitCamera) {
    this.orbitCamera.position.copy(camera.position);
    this.orbitCamera.quaternion.copy(camera.quaternion);
    this.orbitCamera.updateMatrixWorld();
  }

  this.updateTileVisibilityAndLOD(camera);

  return this;
}


setVisible(visible) {
  this.visible = Boolean(visible);

  for (const entry of this.grassTiles) {
    entry.tile.mesh.visible = this.visible;
    entry.tile.tempMesh.visible = this.visible && this.painterEnabled;
  }

  return this;
}


setEnabled(enabled) {
  if (this._disposed && enabled) {
    throw new Error("Grassworks: cannot enable a disposed system.");
  }

  this.enabled = Boolean(enabled);

  return this;
}


setCastShadow(enabled) {
  this.castShadow = Boolean(enabled);

  for (const entry of this.grassTiles) {
    const mesh = entry.tile.getMesh();

    if (mesh) {
      mesh.castShadow = this.castShadow;
    }
  }

  if (this.guiParams) {
    this.guiParams.castShadow = this.castShadow;
    this.guiCastShadow?.updateDisplay?.();
  }

  return this;
}

setReceiveShadow(enabled) {
  this.receiveShadow = Boolean(enabled);

  for (const entry of this.grassTiles) {
    const mesh = entry.tile.getMesh();

    if (mesh) {
      mesh.receiveShadow = this.receiveShadow;
    }
  }

  if (this.guiParams) {
    this.guiParams.receiveShadow = this.receiveShadow;
    this.guiReceiveShadow?.updateDisplay?.();
  }

  return this;
}


setWireframe(enabled) {
  this.wireframe = Boolean(enabled);

  for (const entry of this.grassTiles) {
    const mesh = entry.tile.getMesh();

    if (mesh?.material) {
      mesh.material.wireframe = this.wireframe;
      mesh.material.needsUpdate = true;
    }

    if (entry.tile.tempMaterial) {
      entry.tile.tempMaterial.wireframe = this.wireframe;
      entry.tile.tempMaterial.needsUpdate = true;
    }
  }

  if (this.guiParams) {
    this.guiParams.wireframe = this.wireframe;
    this.guiWireframe?.updateDisplay?.();
  }

  return this;
}

toggleWireframe() {
  return this.setWireframe(!this.wireframe);
}



dispose() {
  if (this._disposed) return;
  this._emit("dispose", this);
  this.setEnabled(false);

  const canvas = this.renderer?.domElement;

  // Remove event listeners
  if (canvas && this._onPointerDownCapture) {
    canvas.removeEventListener("pointerdown", this._onPointerDownCapture, true);
    this._onPointerDownCapture = null;
  }

  if (canvas && this._onContextMenu) {
    canvas.removeEventListener("contextmenu", this._onContextMenu);
    this._onContextMenu = null;
  }

  // Restore pointer lock
  if (canvas && this._origCanvasRPL) {
    canvas.requestPointerLock = this._origCanvasRPL;
    this._origCanvasRPL = null;
  }

  if (this._origDocRPL) {
    document.requestPointerLock = this._origDocRPL;
    this._origDocRPL = null;
  }

  // Remove and dispose grass tiles
  this.debugBoxGroup.clear();
  this.debugBoxGroup.parent?.remove(this.debugBoxGroup);
  this.debugBoxGroup = null;

  this.grassTiles.length = 0;

  // Dispose shared geometries
  this.geometries?.high?.dispose();
  this.geometries?.medium?.dispose();
  this.geometries?.low?.dispose();
  this.geometries?.veryLow?.dispose();

  this.geometries = null;

  // Remove influence debug object
  this.influenceMap?.debugPlane?.parent?.remove(this.influenceMap.debugPlane);
  this.influenceMap?.dispose?.();
  this.influenceMap = null;

  // Remove painter cursor
  this.painter?.brushCursor?.parent?.remove(this.painter.brushCursor);
  this.painter?.dispose?.();
  this.painter = null;

  // Controls
  this.orbitControls?.dispose?.();
  this.orbitControls = null;

  // GUI
  this.gui?.destroy?.();
  this.gui = null;

  this.influenceSpheres.length = 0;
  this.emptyGrassTiles.clear();

  this.terrainData = null;
  this.grassMap = null;

  this._disposed = true;

  this._events.clear();
}





}