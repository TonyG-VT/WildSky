import * as THREE from "three/webgpu";
import { positionWorld, uniform, vec3, uv, float } from "three/tsl";

export function createGrassGeometry({
    config,
    detail,
    density,
    maxDensity,
    size,
    type,
    lodLevel
}) {
    if (type === "blade") {
        return createBladeGrassGeometry({
            config,
            detail,
            density,
            maxDensity,
            size,
            lodLevel
        });
    }

    if (type === "billboard") {
        return createGrassBillBoardGeometry({
            config,
            detail,
            density,
            maxDensity,
            size,
            lodLevel
        });
    }
}

export function createGrassBillBoardGeometry({
    config,
    detail,
    density,
    maxDensity,
    size,
    lodLevel
}) {

    const billboardGeometry = new THREE.BufferGeometry();
    const positions = [];
    const uvs = [];
    const indices = [];
    const normals = [];

    const width = 1;
    const height = 1;

    let vertex = 0;

    function addQuad(angle) {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const hx = c * width * 0.5;
        const hz = s * width * 0.5;

        positions.push(-hx, 0, -hz, hx, 0, hz, -hx, height, -hz, hx, height, hz);
        uvs.push(0, 0, 1, 0, 0, 1, 1, 1);

        const nx = s;
        const nz = c;

        for (let i = 0; i < 4; i++) { normals.push(nx, 0, nz); }

        indices.push(vertex + 0, vertex + 1, vertex + 2, vertex + 2, vertex + 1, vertex + 3);
        vertex += 4;
    }

    if (detail === 1) {
        addQuad(0);
    } else if (detail > 1) {
        addQuad(0);
    }

    billboardGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    billboardGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    billboardGeometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    billboardGeometry.setIndex(indices);

    const count = Math.floor(size * maxDensity);

    const instancePositions = [];
    const instanceRotations = [];
    const instanceData = [];
    const bladeSide = [];
    
    const densityRatio = density / maxDensity;
    const keepProbability = densityRatio;
    
    for (let x = 0; x < count; x++) {
        for (let z = 0; z < count; z++) {
    
            // Deterministically decide whether this grass instance
            // belongs to this LOD.
            const keep = random2(x + 3000, z + 4000);
    
            if (keep > keepProbability) {
                continue;
            }
    
            // IMPORTANT:
            // Position is always calculated using maxDensity.
            // This makes the world position identical across LODs.
            const rx = random2(x, z);
            const rz = random2(x + 1000, z);
            const rr = random2(x + 2000, z);
            
            const totalAtlasCells =
    (config.atlasColumns ?? 2) *
    (config.atlasRows ?? 2);

const atlasVariant = Math.min(
    totalAtlasCells - 1,
    Math.floor(rr * totalAtlasCells)
);
    
            const px = -size * 0.5 + (x + rx) / maxDensity;
            const pz = -size * 0.5 + (z + rz) / maxDensity;
    
            const angle = rr * Math.PI * 2;
    
            instancePositions.push(px, 0, pz);
            instanceRotations.push(Math.sin(angle), Math.cos(angle));
    
            const colorRandom = fract(
                Math.sin(px * 157.3 + pz * 291.7) * 43758.5453
            );
    
            const lodRandom =
            random2(x + 3000, z + 4000);
        
        instanceData.push(
            lodRandom,
            atlasVariant,
            colorRandom,
            lodLevel
        );
            bladeSide.push(-1, 1, -1, 1);
        }
    }

    const geometry = new THREE.InstancedBufferGeometry();

    geometry.index = billboardGeometry.index;
    geometry.attributes.position = billboardGeometry.attributes.position;
    geometry.attributes.normal = billboardGeometry.attributes.normal;
    geometry.attributes.uv = billboardGeometry.attributes.uv;
    geometry.instanceCount = instanceData.length / 4;

    geometry.setAttribute("instancePosition", new THREE.StorageInstancedBufferAttribute(new Float32Array(instancePositions), 3));
    geometry.setAttribute("instanceRotation", new THREE.StorageInstancedBufferAttribute(new Float32Array(instanceRotations), 2));
    geometry.setAttribute("instanceData", new THREE.StorageInstancedBufferAttribute(new Float32Array(instanceData), 4));
    geometry.setAttribute("bladeSide", new THREE.Float32BufferAttribute(bladeSide, 1));

    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-size * 0.5, 0, -size * 0.5), new THREE.Vector3(size * 0.5, config.bladeHeight, size * 0.5));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, config.bladeHeight * 0.5, 0), Math.sqrt(size * size * 2) * 0.5 + config.bladeHeight);

    return geometry;
}

export function createBladeGrassGeometry({
    config,
    detail,
    density,
    maxDensity,
    size,
    lodLevel
}) {

    const bladeGeometry = new THREE.BufferGeometry();
    const positions = [];
    const uvs = [];
    const indices = [];

    let vertex = 0;

    for (let i = 0; i < detail; i++) {
        const y0 = i / detail;
        const y1 = (i + 1) / detail;
        const w0 = 1 - y0;
        const w1 = 1 - y1;

        positions.push(-w0 * 0.5, y0, 0, w0 * 0.5, y0, 0, -w1 * 0.5, y1, 0);
        uvs.push(0, y0, 1, y0, 0, y1);

        if (i < detail - 1) {
            positions.push(w1 * 0.5, y1, 0);
            uvs.push(1, y1);
            indices.push(vertex + 0, vertex + 1, vertex + 2, vertex + 2, vertex + 1, vertex + 3);
            vertex += 4;
        } else {
            indices.push(vertex + 0, vertex + 1, vertex + 2);
            vertex += 3;
        }
    }

    bladeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    bladeGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    bladeGeometry.setIndex(indices);
    bladeGeometry.computeVertexNormals();

    const count = Math.floor(size * maxDensity);

    const instancePositions = [];
    const instanceRotations = [];
    const instanceData = [];
    const bladeSide = [];
    
    const densityRatio =
    density / maxDensity;

const keepProbability =
    densityRatio;
    
    for (let x = 0; x < count; x++) {
        for (let z = 0; z < count; z++) {
    
            const lodRandom =
            random2(x + 3000, z + 4000);

        if (lodRandom > keepProbability) {
            continue;
        }

        const rx =
            random2(x, z);

        const rz =
            random2(x + 1000, z);

        const rr =
            random2(x + 2000, z);

        // Same world position for every LOD.
        const px =
            -size * 0.5 +
            (x + rx) / maxDensity;

        const pz =
            -size * 0.5 +
            (z + rz) / maxDensity;
    
            instancePositions.push(px, 0, pz);
    
            const angle = rr * Math.PI * 2;
    
            instanceRotations.push(
                Math.sin(angle),
                Math.cos(angle)
            );
    
            const colorRandom = fract(
                Math.sin(px * 157.3 + pz * 291.7) * 43758.5453
            );
    
            instanceData.push(
                lodRandom,
                0,
                colorRandom,
                lodLevel
            );
            bladeSide.push(-1, 1, -1, 1);
        }
    }

    const geometry = new THREE.InstancedBufferGeometry();

    geometry.index = bladeGeometry.index;
    geometry.attributes.position = bladeGeometry.attributes.position;
    geometry.attributes.normal = bladeGeometry.attributes.normal;
    geometry.attributes.uv = bladeGeometry.attributes.uv;
    geometry.instanceCount = instanceData.length / 4;

    geometry.setAttribute("instancePosition", new THREE.StorageInstancedBufferAttribute(new Float32Array(instancePositions), 3));
    geometry.setAttribute("instanceRotation", new THREE.StorageInstancedBufferAttribute(new Float32Array(instanceRotations), 2));
    geometry.setAttribute("instanceData", new THREE.StorageInstancedBufferAttribute(new Float32Array(instanceData), 4));
    geometry.setAttribute("bladeSide", new THREE.Float32BufferAttribute(bladeSide, 1));

    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-size * 0.5, 0, -size * 0.5), new THREE.Vector3(size * 0.5, config.bladeHeight, size * 0.5));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, config.bladeHeight * 0.5, 0), Math.sqrt(size * size * 2) * 0.5 + config.bladeHeight);

    return geometry;
}

export async function bakeTerrain({ renderer, terrain, resolution = 2048 }) {
    if (!terrain) {
        throw new Error("No terrain mesh provided.");
    }

    terrain.updateWorldMatrix(true, true);

    const bounds = new THREE.Box3().setFromObject(terrain);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    bounds.getSize(size);
    bounds.getCenter(center);

    const minHeight = bounds.min.y;
    const maxHeight = bounds.max.y;

    const heightTexture = new THREE.RenderTarget(resolution, resolution, { depthBuffer: false, stencilBuffer: false });
    heightTexture.texture.colorSpace = THREE.NoColorSpace;

    const camera = new THREE.OrthographicCamera(-size.x * 0.5, size.x * 0.5, size.z * 0.5, -size.z * 0.5, 0.01, size.y + 10);
    camera.position.set(center.x, bounds.max.y + 5, center.z);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    const minY = uniform(minHeight);
    const maxY = uniform(maxHeight);
    const height = positionWorld.y.sub(minY).div(maxY.sub(minY));

    const heightMaterial = new THREE.MeshBasicNodeMaterial();
    heightMaterial.colorNode = vec3(height);

    const bakeScene = new THREE.Scene();
    const bakeMesh = new THREE.Mesh(terrain.geometry, heightMaterial);

    bakeMesh.position.copy(terrain.position);
    bakeMesh.quaternion.copy(terrain.quaternion);
    bakeMesh.scale.copy(terrain.scale);
    bakeMesh.updateMatrix();
    bakeMesh.updateMatrixWorld(true);

    bakeScene.add(bakeMesh);

    const oldTarget = renderer.getRenderTarget();

    renderer.setRenderTarget(heightTexture);
    renderer.clear();

    await renderer.renderAsync(bakeScene, camera);

    renderer.setRenderTarget(oldTarget);

    return { mesh: terrain, heightTexture, bounds, minHeight, maxHeight };
}

export function random2(x, z) {
    return fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453123);
}

function fract(x) {
    return x - Math.floor(x);
}

function randomGradient(x, y) {
    const angle = fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453) * Math.PI * 2;
    return { x: Math.cos(angle), y: Math.sin(angle) };
}

export function noise2D(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);

    const g00 = randomGradient(ix, iy);
    const g10 = randomGradient(ix + 1, iy);
    const g01 = randomGradient(ix, iy + 1);
    const g11 = randomGradient(ix + 1, iy + 1);

    const d00 = g00.x * fx + g00.y * fy;
    const d10 = g10.x * (fx - 1) + g10.y * fy;
    const d01 = g01.x * fx + g01.y * (fy - 1);
    const d11 = g11.x * (fx - 1) + g11.y * (fy - 1);

    const nx0 = d00 * (1 - ux) + d10 * ux;
    const nx1 = d01 * (1 - ux) + d11 * ux;

    return nx0 * (1 - uy) + nx1 * uy + 0.5;
}