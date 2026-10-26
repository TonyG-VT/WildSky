import * as THREE from "three";

import {
    sqrt,
    float,
    vec2,
    vec3,
    vec4,
    uv,
    floor,
    fract,
    positionLocal,
    uniform,
    attribute,
    add,
    mul,
    max,
    sub,
    sin,
    cos,
    abs,
    pow,
    clamp,
    mix,
    modelWorldMatrix,
    dot,
    Fn,
    If,
    Loop,
    smoothstep,
    cameraPosition,
    uniformArray,
    oneMinus,
    texture,
    positionWorld,
    materialOpacity,
    Discard,
    normalLocal,
    normalize,
    normalWorld,
    select
} from "three/tsl";

import { MeshStandardNodeMaterial } from 'three/webgpu'


const WIND_NOISE_BASE64 = "data:image/octet-stream;base64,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";

function textureFromBase64(base64, { colorSpace = THREE.NoColorSpace } = {}) {
    const texture = new THREE.TextureLoader().load(base64);
    texture.colorSpace = colorSpace;
    return texture;
}

const windNoiseTexture = textureFromBase64(WIND_NOISE_BASE64);

windNoiseTexture.wrapS = THREE.RepeatWrapping;
windNoiseTexture.wrapT = THREE.RepeatWrapping;
windNoiseTexture.minFilter = THREE.LinearFilter;
windNoiseTexture.magFilter = THREE.LinearFilter;
windNoiseTexture.generateMipmaps = true;
windNoiseTexture.colorSpace = THREE.NoColorSpace;

let template = null;

export function createBillboardGrassMaterial(config) {
    if (!template) {
        template = buildGrassMaterial(config);
    }

    const clone = template.clone();

    clone.userData = {
        ...template.userData
    };

    return clone;
}

function buildGrassMaterial(config) {

    const material = new MeshStandardNodeMaterial();

    const tex = new THREE.TextureLoader().load(
        config.grassAtlas,
        () => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.flipY = true;
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            tex.generateMipmaps = true;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.needsUpdate = true;
        }
    );
    const grassTexture = texture(tex);
    const painterEnabled = config.painterEnabled;
    const time = uniform(0);
const sheen = uniform(config.sheen ?? 0.5);
const bladeWidth = uniform(config.bladeWidth ?? 1.5);
const bladeHeight = uniform(config.bladeHeight ?? 1);
const windIntensity = uniform(config.windIntensity ?? 1);
const simulationSpeed = uniform(config.simulationSpeed ?? 1);
const maxDistance = uniform(config.maxDistance ?? 150);
const windDirection = uniform(config.windDirection ?? 0);
const windNoiseScale = uniform(config.windNoiseScale ?? 0.3);
const aoIntensity = uniform(config.aoIntensity ?? 0.6);
const heightVariationIntensity = uniform(config.heightVariationIntensity ?? 0.6);
const widthVariationIntensity = uniform(config.widthVariationIntensity ?? 0.5);
const colorVariationIntensity = uniform(config.colorVariationIntensity ?? 0.4);
const variationColor = uniform(new THREE.Color(config.variationColor ?? "#a88c00"));
const colorNoiseScale = uniform(config.colorNoiseScale ?? 1);

    const cameraPos = uniform(new THREE.Vector3())

    const useTextureColor = uniform(config.useTextureColor ?? false);
    const atlasColumns = uniform(config.atlasColumns ?? 2);
const atlasRows = uniform(config.atlasRows ?? 2);


    const influenceTex   = texture(config.influenceMap.texture);
    const influenceCenter = uniform(config.influenceMap.center);
    const influenceSize   = uniform(config.influenceMap.worldSize);

    const viewProjection = uniform(new THREE.Matrix4());

    const baseColor = uniform(
        new THREE.Color(config.baseColor)
    );
    const tipColor = uniform(
        new THREE.Color(config.tipColor)
    );

    const dummyTexture = new THREE.DataTexture(new Uint8Array([255]), 0, 0, THREE.RedFormat);
    dummyTexture.needsUpdate = true;
    const grassMap = texture(dummyTexture);

    const dummyRT = new THREE.RenderTarget(1, 1);
    const heightTexture = texture(dummyRT.texture);
    const terrainMin = uniform(new THREE.Vector3());
    const terrainMax = uniform(new THREE.Vector3());
    const terrainSize = uniform(new THREE.Vector3(1, 1, 1));
    const minHeight = uniform(0);
    const maxHeight = uniform(0);


    const instancePosition = attribute("instancePosition", "vec3");
    const instanceRotation = attribute("instanceRotation", "vec2");
    const instanceData = attribute("instanceData", "vec4");
    const bladeSide = attribute("bladeSide", "float");

    const colorRandomness = instanceData.z;
    const lodLevel = instanceData.w;
    const lodRandomness = instanceData.x;

    const lodHighDistance = uniform(
        config.lodHighDistance ?? 0.4
    );

    const lodMediumDistance = uniform(
        config.lodMediumDistance ?? 0.55
    );

    const lodLowDistance = uniform(
        config.lodLowDistance ?? 0.9
    );

    const lodTransitionWidth = uniform(
        config.lodTransitionWidth ?? 0.01
    );

    // Final radial fade at maxDistance.
    // Independent from the LOD transition width so the outer edge
    // can be made smoother without widening every LOD transition.
    const lodEndTransitionWidth = uniform(
        config.lodEndTransitionWidth ?? 0.08
    );
    const windNoiseTex = texture(windNoiseTexture);

    const bladeUV = uv();

    // const noise2D = Fn(([p]) => {
    //     const i = floor(p).toVar();
    //     const f = fract(p).toVar();
    //     const u = f.mul(f).mul(float(3).sub(f.mul(2)));

    //     const a00 = fract(sin(dot(i, vec2(127.1, 311.7))).mul(43758.5453)).mul(Math.PI * 2);
    //     const a10 = fract(sin(dot(i.add(vec2(1, 0)), vec2(127.1, 311.7))).mul(43758.5453)).mul(Math.PI * 2);
    //     const a01 = fract(sin(dot(i.add(vec2(0, 1)), vec2(127.1, 311.7))).mul(43758.5453)).mul(Math.PI * 2);
    //     const a11 = fract(sin(dot(i.add(vec2(1, 1)), vec2(127.1, 311.7))).mul(43758.5453)).mul(Math.PI * 2);

    //     const d00 = cos(a00).mul(f.x).add(sin(a00).mul(f.y));
    //     const d10 = cos(a10).mul(f.x.sub(1)).add(sin(a10).mul(f.y));
    //     const d01 = cos(a01).mul(f.x).add(sin(a01).mul(f.y.sub(1)));
    //     const d11 = cos(a11).mul(f.x.sub(1)).add(sin(a11).mul(f.y.sub(1)));

    //     return mix(mix(d00, d10, u.x), mix(d01, d11, u.x), u.y).add(0.5);
    // });

    const worldXZ = instancePosition.xz;
    const _piHalf = Math.PI * 0.5;
    const bladeCenter = modelWorldMatrix
    .mul(vec4(instancePosition, 1.0))
    .xyz;

    const bladePosition = Fn(() => {
        const local = positionLocal.toVar();
     
        const margin = 10;


        const terrainWorldXZ = bladeCenter.xz;
        const terrainU = clamp(
            terrainWorldXZ.x.sub(terrainMin.x).div(terrainSize.x),
            0.0,
            1.0
        );
        const terrainV = clamp(
            terrainWorldXZ.y.sub(terrainMin.z).div(terrainSize.z),
            0.0,
            1.0
        );
        const terrainUV = vec2(terrainU, terrainV);

        const h = heightTexture.sample(terrainUV).r;
        const terrainHeight = mix(minHeight, maxHeight, h);

        const cullingCenter = vec3(bladeCenter.x,terrainHeight,bladeCenter.z)

        const clip = viewProjection.mul(vec4(cullingCenter, 1.0));
        const w = clip.w.add(margin);
        const w2 = clip.w.add(2);

        const insideBounds =
            bladeCenter.x.greaterThanEqual(terrainMin.x)
                .and(bladeCenter.x.lessThanEqual(terrainMax.x))
                .and(bladeCenter.z.greaterThanEqual(terrainMin.z))
                .and(bladeCenter.z.lessThanEqual(terrainMax.z));

                const dx = bladeCenter.x.sub(cameraPos.x);
                const dz = bladeCenter.z.sub(cameraPos.z);
                
                const distance = dx.mul(dx)
                    .add(dz.mul(dz))
                    .sqrt();
                
                        const frustumInside =
                        abs(clip.x).lessThanEqual(w2)
                            .and(abs(clip.y).lessThanEqual(w))
                            .and(clip.z.greaterThanEqual(0))
                            .and(clip.z.lessThanEqual(w2));
                    
                            const withinDistance = distance.lessThanEqual(maxDistance);



                
                          // ---------------------------------------------------------
        // INSTANCE-LEVEL LOD HANDOFF
        // ---------------------------------------------------------
        //
        // Each lower LOD is a deterministic subset of the previous
        // one. We progressively cull only the instances that belong
        // to the next LOD before the CPU swaps geometry.
        //

        const normalizedDistance =
            distance.div(maxDistance);

        const highTransitionStart =
            lodHighDistance.sub(lodTransitionWidth);

        const mediumTransitionStart =
            lodMediumDistance.sub(lodTransitionWidth);

        const lowTransitionStart =
            lodLowDistance.sub(lodTransitionWidth);

        const highProgress =
            smoothstep(
                highTransitionStart,
                lodHighDistance,
                normalizedDistance
            );

        const mediumProgress =
            smoothstep(
                mediumTransitionStart,
                lodMediumDistance,
                normalizedDistance
            );

        const lowProgress =
            smoothstep(
                lowTransitionStart,
                lodLowDistance,
                normalizedDistance
            );

        // ---------------------------------------------------------
        // FINAL MAX-DISTANCE FADE
        //
        // Keep the tile alive slightly beyond maxDistance, but
        // remove instances progressively in a radial pattern.
        // This makes the outer edge circular instead of exposing
        // the square tile boundaries.
        // ---------------------------------------------------------

        const endTransitionStart =
            max(
                float(0.0),
                float(1.0).sub(lodEndTransitionWidth)
            );

        const endProgress =
            smoothstep(
                endTransitionStart,
                float(1.0),
                normalizedDistance
            );

        // At the start of the fade: all instances visible.
        // At maxDistance: no instances visible.
        const endVisible =
            lodRandomness.greaterThan(endProgress);

        // Deterministic population ratios:
        // HIGH     = 1.0
        // MEDIUM   = 0.6
        // LOW      = 0.4
        // VERY LOW = 0.2

        const highVisibleThreshold =
            mix(
                float(1.0),
                float(0.6),
                highProgress
            );

        const mediumVisibleThreshold =
            mix(
                float(0.6),
                float(0.4),
                mediumProgress
            );

        const lowVisibleThreshold =
            mix(
                float(0.4),
                float(0.2),
                lowProgress
            );

        const highVisible =
            lodRandomness.lessThan(
                highVisibleThreshold
            );

        const mediumVisible =
            lodRandomness.lessThan(
                mediumVisibleThreshold
            );

        const lowVisible =
            lodRandomness.lessThan(
                lowVisibleThreshold
            );

        const lodVisible =
            select(
                lodLevel.lessThan(0.5),
                highVisible,

                select(
                    lodLevel.lessThan(1.5),
                    mediumVisible,

                    select(
                        lodLevel.lessThan(2.5),
                        lowVisible,
                        float(1.0).greaterThan(0.0)
                    )
                )
            );

        const finalVisible =
            lodVisible.and(endVisible);

        const inside = config.painterEnabled
            ? finalVisible
            : insideBounds
                .and(frustumInside)
                .and(withinDistance)
                .and(finalVisible);


                            
                            If(
                                inside.not(),
                                () => {
                                    local.assign(vec3(1e9));
                                }
                            );

        If(inside, () => {
             // --- ACCUMULATED INFLUENCE DEFORMATION ---
            // Skip expensive influence loop for far-away blades
            const totalBendAngle = float(0).toVar();
            const pushDirX = float(0).toVar();
            const pushDirZ = float(0).toVar();
            const pushWeight = float(0).toVar();

            const influenceUV = bladeCenter.xz
            .sub(influenceCenter)
            .div(influenceSize)
            .add(0.5);

            const insideInfluence =
    influenceUV.x.greaterThanEqual(0.0)
        .and(influenceUV.x.lessThanEqual(1.0))
        .and(influenceUV.y.greaterThanEqual(0.0))
        .and(influenceUV.y.lessThanEqual(1.0));

        // Clamp UV to avoid sampling outside [0,1] which wraps/clamps
        const clampedUV = clamp(influenceUV, 0.0, 1.0);
        const influence = float(0.0).toVar();

        If(insideInfluence, () => {
            influence.assign(
                influenceTex.sample(clampedUV).r
            );
        });

        // Smooth threshold to avoid hard pixel-edge popping
        const smoothInfluence = smoothstep(0.0, 0.15, influence);

        If(smoothInfluence.greaterThan(0.0), () => {

         
            // Stable direction from blade's own hash (not texture center)
            // This prevents jitter when texture re-centers
           // Direction away from influence center
const awayX = bladeCenter.x.sub(influenceCenter.x);
const awayZ = bladeCenter.z.sub(influenceCenter.y);

const awayLength = sqrt(
    awayX.mul(awayX).add(
        awayZ.mul(awayZ)
    )
);

const safeAwayLength = max(awayLength, 0.0001);

pushDirX.assign(
    awayX.div(safeAwayLength)
);

pushDirZ.assign(
    awayZ.div(safeAwayLength)
);

totalBendAngle.assign(
    smoothInfluence.mul(_piHalf).mul(0.45)
);
                })
 
             const grassMask = grassMap.sample(terrainUV).r;
             const grassHeight = oneMinus(grassMask);
             const grassWidth = sqrt(grassHeight)

            // Normalize push direction
            const pushLen = sqrt(pushDirX.mul(pushDirX).add(pushDirZ.mul(pushDirZ)));
            const safePushLen = max(pushLen, 0.0001);
            pushDirX.divAssign(safePushLen);
            pushDirZ.divAssign(safePushLen);

            // Apply arc deformation
            const heightNorm = clamp(local.y.div(bladeHeight), 0.0, 1.0);
            const bend = totalBendAngle.mul(2)

            const arcSin = sin(bend.mul(heightNorm));
            const arcCos = cos(bend.mul(heightNorm));

            // Horizontal: push outward, proportional to height (0 at root)
            const horizontal = bladeHeight.mul(arcSin).mul(heightNorm);
            local.x.addAssign(pushDirX.mul(horizontal));
            local.z.addAssign(pushDirZ.mul(horizontal));

            // Vertical: tip goes down, root stays fixed
            const straightY = local.y;
            const arcedY = straightY.mul(arcCos);
            local.y.assign(arcedY);



            const s = instanceRotation.x;
            const c = instanceRotation.y;
            
            const rotatedX = local.x.mul(c).sub(local.z.mul(s));
            const rotatedZ = local.x.mul(s).add(local.z.mul(c));

            const widthRandom = fract(sin(dot(bladeCenter.xz, vec2(419.2, 173.7))).mul(43758.5453));
const widthVariationFactor = widthVariationIntensity.mul(2);
const widthVariation = mix(float(1.0).sub(widthVariationFactor), float(1.0).add(widthVariationFactor), widthRandom);
const finalGrassWidth = grassWidth.mul(max(widthVariation, 0.7));

local.assign(
    vec3(
        rotatedX.mul(bladeWidth).mul(finalGrassWidth),
        local.y.mul(bladeHeight),
        rotatedZ.mul(bladeWidth).mul(finalGrassWidth)
    )
);
         


          

            // Position on terrain
            local.x.addAssign(worldXZ.x);
            local.z.addAssign(worldXZ.y);

           
            local.y.addAssign(terrainHeight);

            // Height variation
            const heightVariation = float(1.0).toVar();

           
                const patchCoord = worldXZ.mul(0.15);
                const patchHash = fract(
                    sin(dot(patchCoord, vec2(12.9898, 78.233))).mul(43758.5453)
                );
                const fineHash = fract(
                    sin(dot(worldXZ, vec2(39.3468, 11.1357))).mul(24634.6345)
                );
                const combined = patchHash.mul(0.7).add(fineHash.mul(0.3));
                const biased = pow(combined, heightVariationIntensity);
                heightVariation.assign(mix(0.1, 1.8, biased));
          


            const baseY = terrainHeight;
            const offsetFromBase = local.y.sub(baseY);
            local.y.assign(
                baseY.add(offsetFromBase.mul(heightVariation).mul(grassHeight))
            )
            If(grassHeight.lessThan(0.05), () => {
                local.assign(vec3(1e9));
            });

            // --- WIND (skip if influenced) ---
                const windScale = grassHeight;
                const yNorm = clamp(bladeUV.y, 0.0, 1.0);
                
                const windDirX = float(0).toVar();
                const windDirZ = float(0).toVar();
                const windBendAngle = float(0).toVar();
                
                const windTime = float(time.mul(simulationSpeed));
                
                // --- 2D NOISE FIELD for direction + strength ---
                const noiseUV = bladeCenter.xz
                .mul(windNoiseScale)
                .add(vec2(windTime, windTime))
                .div(10);
        
                const windNoise = windNoiseTex.sample(noiseUV);
                
                const rawWindX = windNoise.r.sub(0.5).mul(2.0);
                const rawWindZ = windNoise.g.sub(0.5).mul(2.0);
                
                const windCoss = cos(windDirection);
const windSins = sin(windDirection);

const windOffsetX =
    windTime.mul(windCoss);

const windOffsetZ =
    windTime.mul(windSins);

const alignedWindX =
    rawWindX.mul(windCoss)
        .sub(rawWindZ.mul(windSins));

const alignedWindZ =
    rawWindX.mul(windSins)
        .add(rawWindZ.mul(windCoss));
                
                // Wind strength
                const windStrength = sqrt(
                    alignedWindX.mul(alignedWindX).add(alignedWindZ.mul(alignedWindZ))
                );
                
                // Mix global direction with per-blade micro variation
                const microVar = float(0.2);
                const bladeCos = instanceRotation.y;
                const bladeSin = instanceRotation.x;
                
                const mixedDirX = mix(
                    alignedWindX.div(max(windStrength, 0.001)),
                    bladeCos,
                    microVar
                );
                
                const mixedDirZ = mix(
                    alignedWindZ.div(max(windStrength, 0.001)),
                    bladeSin,
                    microVar
                );
                
                const dirLen = sqrt(
                    mixedDirX.mul(mixedDirX).add(mixedDirZ.mul(mixedDirZ))
                );
                
                const safeLen = max(dirLen, 0.001);
                
                windDirX.assign(
                    mixedDirX.div(safeLen)
                );
                
                windDirZ.assign(
                    mixedDirZ.div(safeLen)
                );

                windBendAngle.assign(
                    windStrength
                        .mul(0.3)
                        .mul(windIntensity)
                        .mul(windScale)
                        .mul(_piHalf)
                );
                
                const bendAngle = windStrength
                    .mul(0.3)
                    .mul(windIntensity)
                    .mul(windScale)
                    .mul(_piHalf);
                
                const stiffness = float(3.0);
                const tipFactor = pow(yNorm, stiffness);
                
                const windAngleAtHeight =
    windBendAngle.mul(tipFactor);

const windSin =
    sin(windAngleAtHeight);

const windCos =
    cos(windAngleAtHeight).sub(1.0);

const windHorizontal =
    bladeHeight
        .mul(windSin)
        .mul(yNorm);

local.x.addAssign(
    windDirX.mul(windHorizontal)
);

local.z.addAssign(
    windDirZ.mul(windHorizontal)
);

local.y.subAssign(
    bladeHeight
        .mul(windCos)
        .mul(yNorm)
        .abs()
);

           

            const root = vec3(
                local.x,
                terrainHeight,
                local.z
            );

            local.assign(
                mix(root, local, materialOpacity)
            );
        });

        return local;
    });

  
    const bladeNormal = Fn(() => {

        const side = bladeSide.clamp(-1.0, 1.0);
    
        const s = instanceRotation.y;
        const c = instanceRotation.x;
    
        const right = vec3(
            c,
            0.0,
            s.negate()
        );
    
        const forward = vec3(
            s,
            0.0,
            c
        );
    
        // Very gentle curvature.
        const rounded = right
            .mul(side)
            .mul(0.12);
    
        return normalize(
            vec3(0.0, 1.0, 0.0)
                .add(rounded)
                .add(forward.mul(0.15))
        );
    });

    // Position
    material.positionNode = bladePosition();

    material.normalNode = bladeNormal()

    

    

    
    // ============================================================
    // ATLAS SAMPLE
    // Alpha is needed in BOTH modes
    // ============================================================
    const bladeVariant = instanceData.y;
    
    const atlasX = bladeVariant.mod(atlasColumns);
    const atlasY = floor(bladeVariant.div(atlasColumns));
    
    const cellSize = vec2(
        float(1.0).div(atlasColumns),
        float(1.0).div(atlasRows)
    );
    
    const padding = 0.03;
    
    const atlasUV = bladeUV
        .mul(cellSize.sub(padding * 2))
        .add(
            vec2(
                atlasX.mul(cellSize.x).add(padding),
                atlasY.mul(cellSize.y).add(padding)
            )
        );
    
    const grassSample = grassTexture.sample(atlasUV);


// ============================================================
// COLOR
// ============================================================

// ========================================================
// SHARED AO
// ========================================================

const aoBase = oneMinus(bladeUV.y);

const aoCurve = pow(
    aoBase,
    1.8
);

const ao = oneMinus(
    aoCurve.mul(aoIntensity)
);

const edgeAO = smoothstep(
    0.0,
    0.08,
    bladeUV.y
);

const finalAO = ao.mul(
    edgeAO.mul(0.7).add(0.3)
);


// ========================================================
// SHARED SHEEN
// ========================================================

const viewDir = cameraPosition
    .sub(positionWorld)
    .normalize();

const fresnel = pow(
    oneMinus(
        clamp(
            dot(
                normalWorld.normalize(),
                viewDir
            ),
            0.0,
            1.0
        )
    ),
    5.0
);

const tipMask = smoothstep(
    0.7,
    1.0,
    bladeUV.y
);

const sheenFactor = fresnel
    .mul(tipMask)
    .mul(sheen);


// ========================================================
// COLOR
// ========================================================

const textureAlbedo = grassSample.rgb;

const colorNoiseUV = bladeCenter.xz
.mul(0.3)
.div(colorNoiseScale.mul(10));
const colorNoise = windNoiseTex.sample(colorNoiseUV).r;

const patchVariation = mix(
    0.8,
    1.2,
    colorNoise
);

const colorRandom = fract(sin(dot(bladeCenter.xz, vec2(157.3, 291.7))).mul(43758.5453));
const variationFactor = pow(colorRandomness, float(1.0).div(colorVariationIntensity.add(0.001)));

const variedBaseColor = mix(baseColor, variationColor, variationFactor.mul(0.35));
const variedTipColor = mix(tipColor, variationColor, variationFactor);

const gradient = clamp(bladeUV.y.add(colorNoise.sub(0.5).mul(0.35)));
const tipGradient = pow(gradient, 3.0);

const base = variedBaseColor.mul(patchVariation);
const tip = variedTipColor.mul(mix(0.98, 1.02, colorNoise));

const proceduralAlbedo = mix(base, tip, tipGradient);

const rawAlbedo = mix(proceduralAlbedo, textureAlbedo, useTextureColor);




// ========================================================
// FINAL COLOR — SAME TREATMENT FOR BOTH
// ========================================================

material.colorNode = rawAlbedo
    .mul(finalAO)
    .add(sheenFactor);


// ============================================================
// ALPHA — ALWAYS FROM TEXTURE
// ============================================================

material.opacityNode = grassSample.a;



    material.alphaTestNode = 0.5

    material.side = THREE.DoubleSide;
    material.transparent = false;
    material.depthWrite = true;

    material.userData = {
        time,
        viewProjection,
        baseColor,
        // ADD THESE:
        useTextureColor,
        bladeWidth,
        bladeHeight,
        windIntensity,
        windDirection,
        windNoiseScale,
        simulationSpeed,
        painterEnabled,
        maxDistance,
        tipColor,
        cameraPos,
        aoIntensity,
        heightVariationIntensity,
        widthVariationIntensity,
        colorVariationIntensity,
        variationColor,
        colorNoiseScale,
        sheen,

        influenceSize,
        influenceCenter,

        setInfluenceTex(texture){
            influenceTex.value = texture
        },

        setTerrainData(terrainData) {
            heightTexture.value = terrainData.heightTexture.texture;

            terrainMin.value.copy(terrainData.bounds.min);
            terrainMax.value.copy(terrainData.bounds.max);
            terrainSize.value.copy(
                terrainData.bounds.getSize(new THREE.Vector3())
            );

            minHeight.value = terrainData.minHeight;
            maxHeight.value = terrainData.maxHeight;
        },
        setGrassMap(map) {
            grassMap.value = map
        }
    };

    return material;
}