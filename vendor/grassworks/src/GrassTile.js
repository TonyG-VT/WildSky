import * as THREE from "three/webgpu";
import { createGrassMaterial } from "./GrassMaterial.js";
import { createBillboardGrassMaterial } from "./GrassMaterialBillboard.js";

export default class GrassTile {
    constructor(config) {
        this.position = config.position;
        this.grid = config.grid;
        this.camera = config.camera;
        this.gridSize = config.gridSize;
        this.maxDistance = config.maxDistance;
        this.terrainData = config.terrainData;
        this.influenceMap = config.influenceMap;
        this.grassMap = config.grassMap;
        this.grassType = config.grassType;
        this.painterEnabled = config.painterEnabled;
        this.preset = config.preset;
        this.geometries = config.geometries;
        this.grassAtlas = config.grassAtlas;

        this.lodDetail = config.lodDetail;
this.lodTransitionWidth =
    config.lodTransitionWidth ?? 0.01;

this.lodEndTransitionWidth =
    config.lodEndTransitionWidth ?? 0.08;

        this.vpMat = new THREE.Matrix4();

        // ------------------------------------------------------------
        // Spatial LOD state
        // ------------------------------------------------------------

        this.spatialTransitioning = false;
        this.spatialMainLOD = null;
        this.spatialSecondaryLOD = null;

        // ------------------------------------------------------------
        // Create initial materials
        // ------------------------------------------------------------

        const materials = this.createMaterials(this.grassType);

        this.material = materials.material;
        this.tempMaterial = materials.tempMaterial;

        // ------------------------------------------------------------
        // Initial geometry
        // ------------------------------------------------------------

        this.geometry = this.geometries.veryLow;

        this.mesh = new THREE.Mesh(
            this.geometry,
            this.material
        );

        this.mesh.position.copy(this.position);

        this.mesh.userData = {
            grid: this.grid,
            tileX: this.grid[0] - Math.floor(this.gridSize / 2),
            tileZ: this.grid[1] - Math.floor(this.gridSize / 2),
            currentLOD: "veryLow",
            spatialLODActive: false,
            spatialSecondaryLOD: null
        };

        this.mesh.frustumCulled = false;
        this.mesh.receiveShadow = true;
        this.mesh.castShadow = true;

        // ------------------------------------------------------------
        // Temp mesh
        // ------------------------------------------------------------

        this.tempMesh = new THREE.Mesh(
            this.geometry,
            this.tempMaterial
        );

        this.tempMesh.userData = {
            grid: this.grid
        };

        this.tempMesh.position.copy(this.position);

        this.tempMesh.frustumCulled = false;
        this.tempMesh.receiveShadow = true;
        this.tempMesh.castShadow = false;

        // Hidden until a spatial LOD transition is needed.
        this.tempMesh.visible = false;
    }


    createMaterials(type) {
        let material;
        let tempMaterial;

        if (type === "blade") {
            const params = {
                ...this.preset,
                painterEnabled: this.painterEnabled,
                maxDistance: this.maxDistance,
                influenceMap: this.influenceMap,
                lodHighDistance:
                this.lodDetail?.high?.distance ?? 0.4,
        
            lodMediumDistance:
                this.lodDetail?.medium?.distance ?? 0.55,
        
            lodLowDistance:
                this.lodDetail?.low?.distance ?? 0.9,
        
            lodTransitionWidth:
                this.lodTransitionWidth,
        
            lodEndTransitionWidth:
                this.lodEndTransitionWidth,
            };

            material = createGrassMaterial(params);
            tempMaterial = createGrassMaterial(params);

        } else if (type === "billboard") {
            const params = {
                ...this.preset,
                painterEnabled: this.painterEnabled,
                maxDistance: this.maxDistance,
                influenceMap: this.influenceMap,
                grassAtlas: this.grassAtlas,
                lodHighDistance:
                this.lodDetail?.high?.distance ?? 0.4,
        
            lodMediumDistance:
                this.lodDetail?.medium?.distance ?? 0.55,
        
            lodLowDistance:
                this.lodDetail?.low?.distance ?? 0.9,
        
            lodTransitionWidth:
                this.lodTransitionWidth,
        
            lodEndTransitionWidth:
                this.lodEndTransitionWidth,
                
            };

            material = createBillboardGrassMaterial(params);
            tempMaterial = createBillboardGrassMaterial(params);
        }

        // ------------------------------------------------------------
        // Shared material setup
        // ------------------------------------------------------------

        material.userData.setTerrainData(this.terrainData);

        if (this.grassMap?.isTexture) {
            material.userData.setGrassMap(this.grassMap);
        }

        // material.alphaHash = true;
        material.opacity = 1;

        tempMaterial.userData.setTerrainData(this.terrainData);

        if (this.grassMap?.isTexture) {
            tempMaterial.userData.setGrassMap(this.grassMap);
        }

        // tempMaterial.alphaHash = true;
        tempMaterial.opacity = 1;

        return {
            material,
            tempMaterial
        };
    }


    setLODShaderParams(
        lodDetail,
        transitionWidth = 0.01,
        endTransitionWidth = 0.08
    ) {
        this.lodDetail = lodDetail;
        this.lodTransitionWidth = transitionWidth;
        this.lodEndTransitionWidth = endTransitionWidth;
    
        const updateMaterial = (material) => {
            const userData = material?.userData;
    
            if (!userData) return;
    
            if (userData.lodHighDistance) {
                userData.lodHighDistance.value =
                    lodDetail.high.distance;
            }
    
            if (userData.lodMediumDistance) {
                userData.lodMediumDistance.value =
                    lodDetail.medium.distance;
            }
    
            if (userData.lodLowDistance) {
                userData.lodLowDistance.value =
                    lodDetail.low.distance;
            }
    
            if (userData.lodTransitionWidth) {
                userData.lodTransitionWidth.value =
                    transitionWidth;
            }
    
            if (userData.lodEndTransitionWidth) {
                userData.lodEndTransitionWidth.value =
                    endTransitionWidth;
            }
        };
    
        updateMaterial(this.material);
        updateMaterial(this.tempMaterial);
    }


    // ------------------------------------------------------------
    // Switch blade <-> billboard
    // ------------------------------------------------------------

    setGrassType(type, geometries) {
        if (this.grassType === type) return;

        const currentLOD =
            this.mesh.userData.currentLOD || "veryLow";

        // ------------------------------------------------------------
        // Reset spatial LOD state
        // ------------------------------------------------------------

        this.spatialTransitioning = false;
        this.spatialMainLOD = null;
        this.spatialSecondaryLOD = null;

        this.mesh.userData.spatialLODActive = false;
        this.mesh.userData.spatialSecondaryLOD = null;

        this.tempMesh.visible = false;

        // ------------------------------------------------------------
        // Create NEW materials
        // ------------------------------------------------------------

        const materials = this.createMaterials(type);

        const oldMaterial = this.material;
        const oldTempMaterial = this.tempMaterial;

        // ------------------------------------------------------------
        // Swap materials
        // ------------------------------------------------------------

        this.material = materials.material;
        this.tempMaterial = materials.tempMaterial;

        this.mesh.material = this.material;
        this.tempMesh.material = this.tempMaterial;

        // ------------------------------------------------------------
        // Swap geometry set
        // ------------------------------------------------------------

        this.geometries = geometries;

        const newGeometry =
            geometries[currentLOD] || geometries.veryLow;

        this.geometry = newGeometry;

        this.mesh.geometry = newGeometry;
        this.tempMesh.geometry = newGeometry;

        // ------------------------------------------------------------
        // Update type
        // ------------------------------------------------------------

        this.grassType = type;

        // ------------------------------------------------------------
        // Dispose OLD materials
        // ------------------------------------------------------------

        oldMaterial?.dispose();
        oldTempMaterial?.dispose();

        // ------------------------------------------------------------
        // Restore material state
        // ------------------------------------------------------------

        this.material.opacity = 1;
        this.tempMaterial.opacity = 1;

        // ------------------------------------------------------------
        // Preserve LOD
        // ------------------------------------------------------------

        this.mesh.userData.currentLOD = currentLOD;
    }


    update(clock) {
        const elapsed = clock.getElapsed();

        // ------------------------------------------------------------
        // Update shader time
        // ------------------------------------------------------------

        if (this.material?.userData?.time) {
            this.material.userData.time.value = elapsed;
        }

        if (this.tempMaterial?.userData?.time) {
            this.tempMaterial.userData.time.value = elapsed;
        }

        // ------------------------------------------------------------
        // Camera-dependent shader data
        // ------------------------------------------------------------

        if (this.camera) {
            this.vpMat.multiplyMatrices(
                this.camera.projectionMatrix,
                this.camera.matrixWorldInverse
            );

            this.camera.getWorldPosition(
                this.material.userData.cameraPos.value
            );

            this.camera.getWorldPosition(
                this.tempMaterial.userData.cameraPos.value
            );

            const vpValue =
                this.material.userData.viewProjection.value;

            const tempVpValue =
                this.tempMaterial.userData.viewProjection.value;

            if (vpValue.copy && tempVpValue.copy) {
                vpValue.copy(this.vpMat);
                tempVpValue.copy(this.vpMat);
            } else {
                const src = this.vpMat.elements;

                for (let i = 0; i < 16; i++) {
                    vpValue[i] = src[i];
                    tempVpValue[i] = src[i];
                }
            }
        }
    }


    getBoundingBox() {
        return this.mesh.geometry.boundingBox;
    }


    // ------------------------------------------------------------
    // Spatial LOD transition
    // ------------------------------------------------------------

    setSpatialLODPair(
        mainGeometry,
        mainLOD,
        secondaryGeometry,
        secondaryLOD
    ) {
        if (!mainGeometry || !secondaryGeometry) {
            return;
        }

        // Already rendering this exact pair.
        if (
            this.spatialTransitioning &&
            this.spatialMainLOD === mainLOD &&
            this.spatialSecondaryLOD === secondaryLOD
        ) {
            return;
        }

        // ------------------------------------------------------------
        // Main LOD
        // ------------------------------------------------------------

        this.mesh.geometry = mainGeometry;
        this.geometry = mainGeometry;

        this.mesh.userData.currentLOD = mainLOD;

        // ------------------------------------------------------------
        // Secondary LOD
        // ------------------------------------------------------------

        this.tempMesh.geometry = secondaryGeometry;
        this.tempMesh.visible = true;

        // ------------------------------------------------------------
        // Both materials remain fully opaque.
        // The shader's spatial dither handles visibility.
        // ------------------------------------------------------------

        this.material.opacity = 1;
        this.tempMaterial.opacity = 1;

        // ------------------------------------------------------------
        // Store state
        // ------------------------------------------------------------

        this.spatialTransitioning = true;
        this.spatialMainLOD = mainLOD;
        this.spatialSecondaryLOD = secondaryLOD;

        this.mesh.userData.spatialLODActive = true;
        this.mesh.userData.spatialSecondaryLOD = secondaryLOD;
    }


    // ------------------------------------------------------------
    // Immediate geometry swap
    // ------------------------------------------------------------

    setGeometry(geo, type) {
        if (!geo) return;

        if (
            this.mesh.userData.currentLOD === type &&
            !this.spatialTransitioning
        ) {
            return;
        }

        this.mesh.geometry = geo;
        this.tempMesh.geometry = geo;

        this.geometry = geo;

        // Spatial transition is no longer needed.
        this.tempMesh.visible = false;

        this.spatialTransitioning = false;
        this.spatialMainLOD = null;
        this.spatialSecondaryLOD = null;

        this.mesh.userData.currentLOD = type;
        this.mesh.userData.spatialLODActive = false;
        this.mesh.userData.spatialSecondaryLOD = null;

        this.material.opacity = 1;
        this.tempMaterial.opacity = 1;
    }


    setPositionX(value) {
        this.mesh.position.x = value;
        this.tempMesh.position.x = value;
    }


    setPositionZ(value) {
        this.mesh.position.z = value;
        this.tempMesh.position.z = value;
    }


    getMesh() {
        return this.mesh;
    }


    getTempMesh() {
        return this.tempMesh;
    }


    setGrassMap(texture) {
        if (texture) {
            this.grassMap = texture;

            this.material.userData.setGrassMap(texture);
            this.tempMaterial.userData.setGrassMap(texture);
        }
    }


    setInfluenceTex(texture) {
        if (texture) {
            this.material.userData.setInfluenceTex(texture);
            this.tempMaterial.userData.setInfluenceTex(texture);
        }
    }


    setVisible(v, source) {
        if (this.mesh.visible !== v) {
            this.mesh.visible = v;
        }

        if (!v) {
            this.tempMesh.visible = false;
        }
    }


    dispose() {
        if (this.mesh?.parent) {
            this.mesh.parent.remove(this.mesh);
        }

        if (this.tempMesh?.parent) {
            this.tempMesh.parent.remove(this.tempMesh);
        }

        this.material?.dispose();
        this.tempMaterial?.dispose();

        this.mesh = null;
        this.tempMesh = null;

        this.material = null;
        this.tempMaterial = null;

        this.geometry = null;
        this.geometries = null;

        this.camera = null;
        this.terrainData = null;
        this.influenceMap = null;
        this.grassMap = null;

        this.vpMat = null;
    }
}