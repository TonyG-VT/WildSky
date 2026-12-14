// Market square v38. The GLB, walk JSON and this module travel together.
// Use mountMarket(app, containerResource, walk, () => clock.timeState()).
// The GLB carries the original PBR materials as its default. All adjustments
// here are on installed instances. No camera, scene light or post effect changes.
// scripts/town_r4_terrain_seam.mjs
function fitMarketGround(app, boundaryLoops) {
	const loop = boundaryLoops[0];
	if (boundaryLoops.length !== 1 || loop.length < 4) throw Error("Expected one closed market boundary");
	const horizontal = [];
	for (let i = 1; i < loop.length; i++) {
		const [a, b] = [loop[i - 1], loop[i]];
		if (Math.abs(a[2] - b[2]) < 1e-5 && Math.abs(a[0] - b[0]) > 1e-5) horizontal.push([
			Math.min(a[0], b[0]),
			Math.max(a[0], b[0]),
			a[2]
		]);
		else if (Math.abs(a[0] - b[0]) > 1e-5) throw Error("Unexpected diagonal floor boundary");
	}
	const xs = [...new Set(loop.map((q) => q[0]))].sort((a, b) => a - b);
	const rects = [];
	for (let i = 1; i < xs.length; i++) {
		const mid = (xs[i] + xs[i - 1]) * .5;
		const zs = horizontal.filter((q) => q[0] < mid && mid < q[1]).map((q) => q[2]).sort((a, b) => a - b);
		if (zs.length % 2) throw Error("Open paving boundary");
		for (let j = 0; j < zs.length; j += 2) {
			const prev = rects.findLast((r) => r[1] === xs[i - 1] && r[2] === zs[j] && r[3] === zs[j + 1]);
			if (prev) prev[1] = xs[i];
			else rects.push([
				xs[i - 1],
				xs[i],
				zs[j],
				zs[j + 1]
			]);
		}
	}
	const area = (p) => Math.abs(p.reduce((a, v, i) => {
		const q = p[(i + 1) % p.length];
		return a + v.x * q.z - q.x * v.z;
	}, 0)) * .5;
	function split(poly, key, limit, sign) {
		const inside = [], outside = [];
		let a = poly.at(-1), da = sign * (a[key] - limit);
		for (const b of poly) {
			const db = sign * (b[key] - limit);
			if (da * db < 0) {
				const t = da / (da - db), v = {
					x: a.x + (b.x - a.x) * t,
					z: a.z + (b.z - a.z) * t,
					index: -1,
					values: a.values.map((n, i) => n + (b.values[i] - n) * t)
				};
				inside.push(v);
				outside.push(v);
			}
			if (db >= 0) inside.push(b);
			if (db <= 0) outside.push(b);
			a = b;
			da = db;
		}
		return [inside, outside];
	}
	const receipt = [];
	const ground = app.root.find((n) => /^(?:island|haven)\.ground(?:\.\d+)?$/.test(n.name));
	const seen = /* @__PURE__ */ new Set();
	for (const entity of ground) for (const render of entity.findComponents("render")) for (const mi of render.meshInstances) {
		if (seen.has(mi)) continue;
		seen.add(mi);
		const mesh = mi.mesh, attr = [], source = [], offsets = [];
		let size = 0;
		for (const el of mesh.vertexBuffer.format.elements) {
			const data = [];
			mesh.getVertexStream(el.name, data);
			attr.push(el);
			source.push(data);
			offsets.push(size);
			size += el.numComponents;
		}
		const pos = attr.findIndex((e) => e.name === "POSITION");
		if (pos === -1) continue;
		const orig = source[pos], mat = mi.node.getWorldTransform().data;
		const indices = [];
		mesh.getIndices(indices);
		const outIndices = [], streams = source.map((a) => a.slice());
		let changed = 0, cutArea = 0;
		const verts = /* @__PURE__ */ new Map();
		function point(i) {
			if (verts.has(i)) return verts.get(i);
			const lx = orig[3 * i], ly = orig[3 * i + 1], lz = orig[3 * i + 2];
			const v = {
				index: i,
				x: lx * mat[0] + ly * mat[4] + lz * mat[8] + mat[12],
				y: lx * mat[1] + ly * mat[5] + lz * mat[9] + mat[13],
				z: lx * mat[2] + ly * mat[6] + lz * mat[10] + mat[14]
			};
			verts.set(i, v);
			return v;
		}
		function materialize(v) {
			if (!v.values) v.values = attr.flatMap((e, j) => source[j].slice(v.index * e.numComponents, (v.index + 1) * e.numComponents));
			return v;
		}
		function id(v) {
			if (v.index >= 0) return v.index;
			v.index = streams[pos].length / 3;
			for (let j = 0; j < attr.length; j++) streams[j].push(...v.values.slice(offsets[j], offsets[j] + attr[j].numComponents));
			return v.index;
		}
		const extent = (poly) => [
			Math.min(...poly.map((v) => v.x)),
			Math.max(...poly.map((v) => v.x)),
			Math.min(...poly.map((v) => v.z)),
			Math.max(...poly.map((v) => v.z))
		];
		const overlaps = (a, b) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
		for (let k = 0; k < indices.length; k += 3) {
			const tri = indices.slice(k, k + 3), points = tri.map(point);
			const bb = extent(points), hits = rects.filter((r) => overlaps(bb, r));
			if (!hits.length || points.every((v) => v.y > .25)) {
				outIndices.push(...tri);
				continue;
			}
			let parts = [points.map(materialize)];
			for (const r of hits) {
				const next = [];
				for (const poly of parts) {
					if (!overlaps(extent(poly), r)) {
						next.push(poly);
						continue;
					}
					let inside = poly;
					for (const [key, limit, s] of [
						[
							"x",
							r[0],
							1
						],
						[
							"x",
							r[1],
							-1
						],
						[
							"z",
							r[2],
							1
						],
						[
							"z",
							r[3],
							-1
						]
					]) {
						if (inside.length < 3) break;
						const [keep, remainder] = split(inside, key, limit, s);
						if (remainder.length > 2 && area(remainder) > 1e-8) next.push(remainder);
						inside = keep;
					}
				}
				parts = next;
			}
			const removed = area(points) - parts.reduce((a, p) => a + area(p), 0);
			if (removed <= 1e-7) {
				outIndices.push(...tri);
				continue;
			}
			changed++;
			cutArea += removed;
			for (const poly of parts) for (let j = 1; j + 1 < poly.length; j++) {
				const face = [
					poly[0],
					poly[j],
					poly[j + 1]
				];
				if (area(face) > 1e-8) outIndices.push(...face.map(id));
			}
		}
		if (!changed) continue;
		const dst = new mesh.constructor(app.graphicsDevice);
		for (const [j, el] of attr.entries()) dst.setVertexStream(el.name, streams[j], el.numComponents, void 0, el.dataType, el.normalize, el.asInt);
		dst.setIndices(outIndices);
		dst.update();
		mi.mesh = dst;
		receipt.push({
			terrain: entity.name,
			changed_triangles: changed,
			removed_projected_m2: cutArea,
			source_triangles: indices.length / 3,
			retained_triangles: outIndices.length / 3
		});
	}
	return {
		rectangles: rects.length,
		surfaces: receipt
	};
}
// scripts/town_r4_surface_filter.mjs
function setMarketPavingFilter(entity, device) {
	const textures = /* @__PURE__ */ new Set();
	for (const render of entity.findComponents("render")) for (const mesh of render.meshInstances) {
		const material = mesh.material;
		if (!render.entity.name.startsWith("SQ_paving_")) continue;
		for (const texture of [material.diffuseMap, material.normalMap, material.glossMap]) if (texture) textures.add(texture);
	}
	const limit = Math.min(8, device.maxAnisotropy || 1);
	const result = [];
	for (const texture of textures) {
		const before = texture.anisotropy;
		texture.anisotropy = limit;
		result.push({
			texture: texture.name,
			restore: () => { texture.anisotropy = before; },
			before,
			after: texture.anisotropy
		});
	}
	return result;
}
// scripts/town_r5_register.mjs
const marketInstances = /* @__PURE__ */ new WeakMap();
function marketMaterialKind(name) {
	if (/^SQ_paving_/.test(name) && !/sprig|tuft|grass/.test(name)) return name==="SQ_paving_cobble" ? "cobble" : name==="SQ_paving_sand" ? "sand" : "stone";
	if (/^SQ_(scale_|.*balance)/.test(name)) return "scale";
	if (name === "SQ_dressing_cloth") return "flag";
	if (name.endsWith("_awning") && name !== "SQ_bea_stall_awning") return "cloth";
    if (name === "SQ_bea_stall_earth") return "mortar";
    if (name === "SQ_bea_stall_stone") return "pier";
    if (/^SQ_well_/.test(name)) return "well";
    if (/^SQ_stall_(cloth|flower)_/.test(name)) return "side";
    if (/^SQ_market_/.test(name)) return "market";
    if (name === "SQ_bea_stall_awning") return "canopy";
	if (/^SQ_bea_stall_wood/.test(name)) return "timber";
	if (/^SQ_bea_stall_/.test(name)) return "stall";
	return null;
}
// Keep the shared camera, fog and tone mapper. Recover the local light falloff
// on worn edges where the page's ambient light washes out the stone bevels.
// x = contrast, y = exposure, z = edge falloff, w = skylight colour mix.
function fitSurface(material, kind) {
    for (const lang of ["wgsl","glsl"]) {
        const wg = lang === "wgsl", shader = material.getShaderChunks(lang);
        const value = wg ? "uniform.marketResponse" : "marketResponse";
        const vec = wg ? "vec3f" : "vec3";
        shader.set("litUserDeclarationPS", wg ? "uniform marketResponse: vec4f;\nuniform marketDawn: f32;" : "uniform vec4 marketResponse;\nuniform float marketDawn;");
        const paving = kind === "cobble";
        shader.set("endPS", `
            ${wg?"var surfaceRgb: vec3f":"vec3 surfaceRgb"} = combineColor(litArgs_albedo, litArgs_sheen_specularity, litArgs_clearcoat_specularity) + litArgs_emission;
            ${wg?"let energy: f32":"float energy"} = dot(surfaceRgb, ${vec}(0.2126,0.7152,0.0722));
            ${wg?"let relief: f32":"float relief"} = smoothstep(0.015,0.55,1.0-abs(dVertexNormalW.y));
            ${wg?"let response: f32":"float response"} = pow(clamp(energy / 0.215,0.19,1.85),${value}.x);
            surfaceRgb = surfaceRgb * (response * ${value}.y * (1.0 - relief * ${value}.z));
            surfaceRgb = surfaceRgb * mix(${vec}(1.0),${vec}(0.925,1.015,1.13),${value}.w);
            ${paving?`
            // Adjust grazing-angle sky reflection on the stone tops and keep
            // the shaded lips legible when several stones share a pixel.
            ${wg?"let grazing: f32":"float grazing"} = pow(1.0-abs(dViewDirW.y),8.0);
            surfaceRgb = surfaceRgb * (1.0 + grazing * mix(0.225 - 0.345 * relief, 0.63 - 1.18 * relief, ${wg?"uniform.":""}marketDawn));
            `:kind==="sand"?`
            // Shallow rays into the recessed soil receive less of the low sky.
            surfaceRgb = surfaceRgb * (1.0 - 0.79 * ${wg?"uniform.":""}marketDawn * pow(1.0-abs(dViewDirW.y),8.0));
            `:""}
            surfaceRgb = gammaCorrectOutput(toneMap(addFog(surfaceRgb)));
            ${wg?"output.color = vec4f(surfaceRgb, output.color.a);":"gl_FragColor.rgb = surfaceRgb;"}
        `);
    }
}
const skyResponse = {
    // Daylight and dawn, interpolated continuously by the town clock
    cobble: [[.06,1.07,.15,.47],[.165,.99,.4,.9]],
    sand:   [[.04,.98,0,.27],[.06,.97,0,.79]],
    pier:   [[.135,1.11,0,1.05],[.135,.977,0,.55]],
    mortar: [[.26,.87,0,.6],[.22,.85,0,.24]],
    stall:  [[.18,1.14,0,.67],[.155,1.06,0,.49]],
    timber: [[.22,.795,0,.4],[.14,.94,0,.2]],
    canopy: [[.055,.981,0,.245],[.09,.934,0,.1]],
    cloth:  [[.02,1.0,0,.32],[.015,1,0,.08]],
    side:   [[.06,1.085,0,.56],[.11,1.08,0,.28]],
    market: [[.06,1.04,0,.45],[.06,1.0,0,.3]],
    well:   [[.045,1.036,0,.48],[.15,1.03,0,.16]],
    scale:  [[.15,1.285,0,.44],[.14,1.18,0,.18]]
};
function prepareMarketReceivers(entity) {
	const groups = /* @__PURE__ */ new Map();
	const receivers = [];
	for (const render of entity.findComponents("render")) {
		const kind = marketMaterialKind(render.entity.name);
		if (!kind || render.entity.name.endsWith(".collision")) continue;
		for (const instance of render.meshInstances) {
			const original = instance.material;
			const key = kind + original.id;
			let entry = groups.get(key);
			if (!entry) {
				entry = {
					kind,
					original,
					material: original.clone(),
					instances: []
				};
				if (skyResponse[kind]) fitSurface(entry.material, kind);
                groups.set(key, entry);
				receivers.push(entry);
			}
			entry.instances.push(instance);
			instance.material = entry.material;
		}
	}
	return receivers;
}
function shadeMarket(receivers, weight, settings) {
	for (const { kind, original, material } of receivers) {
		const bounce = weight * (settings[kind] ?? settings.stall);
        if (skyResponse[kind]) {
            const [day, dawn] = skyResponse[kind];
            if (kind === "cobble" || kind === "sand") material.setParameter("marketDawn", weight);
            material.setParameter("marketResponse", new Float32Array(day.map((v,i)=>v + weight*(dawn[i]-v))));
        }
		material.diffuse.copy(original.diffuse);
		const woodOrStock = kind === "timber" || kind === "stall" || kind === "canopy";
		const reflectedFraction = (settings.directFraction ?? 1) * (woodOrStock ? settings.stockDirect ?? 1 : kind === "flag" ? settings.flagDirect ?? 1 : 1);
		if (reflectedFraction !== 1) material.diffuse.mulScalar(Math.pow(reflectedFraction, 1 / 2.2));
		material.emissive.copy(original.emissive);
		material.emissiveIntensity = original.emissiveIntensity;
		material.emissiveMap = original.emissiveMap;
		material.emissiveVertexColor = original.emissiveVertexColor;
		if (bounce > 0) {
			material.emissiveMap = original.diffuseMap;
			material.emissiveMapUv = original.diffuseMapUv;
			material.emissiveMapTiling.copy(original.diffuseMapTiling);
			material.emissiveMapOffset.copy(original.diffuseMapOffset);
			material.emissiveVertexColor = original.diffuseVertexColor;
			material.emissiveVertexColorChannel = "rgb";
			material.emissive.set(original.diffuse.r, original.diffuse.g, original.diffuse.b);
			material.emissiveIntensity = bounce;
		}
		material.update();
	}
}
function registerMarket(app, entity, walk, readTime, settings = {
	stone: .34,
    cobble: .34,
    sand: .34,
	stall: .26,
    pier: .26,
    mortar: .19,
    cloth: .29,
    side: .19,
    market: .12,
    well: .26,
	timber: .01,
	scale: .17,
	canopy: .275,
	stockDirect: .94,
	flag: 0,
	flagDirect: .6
}) {
	if (marketInstances.has(entity)) return marketInstances.get(entity);
	const samplers = setMarketPavingFilter(entity, app.graphicsDevice);
	const previous = /* @__PURE__ */ new Map();
	for (const render of app.root.findComponents("render")) for (const instance of render.meshInstances) previous.set(instance, instance.mesh);
	const cut = fitMarketGround(app, walk.floor.boundary_paths_xyz);
	const changed = [...previous].filter(([instance, old]) => instance.mesh !== old).map(([instance, old]) => [
		instance,
		old,
		instance.mesh
	]);
	const receivers = prepareMarketReceivers(entity);
	let last = -1;
	function update() {
		const { position } = readTime();
		const low = Math.max(0, Math.min(1, 1 - position));
		const weight = low * low * (3 - 2 * low);
		if (Math.abs(last - weight) < .002 && !(weight === 0 && last !== 0)) return;
		shadeMarket(receivers, weight, settings);
		last = weight;
	}
	update();
	app.on("update", update);
	function dispose() {
		if (!marketInstances.delete(entity)) return;
		app.off("update", update);
		for (const sampler of samplers) sampler.restore();
		for (const { original, material, instances } of receivers) {
			for (const i of instances) if (i.material === material) i.material = original;
			material.destroy();
		}
		for (const [instance, old, fit] of changed) {
			if (instance.mesh === fit) instance.mesh = old;
			fit.destroy();
		}
	}
	const handle = {
		cut,
		samplers,
		update,
		dispose,
		receivers
	};
	marketInstances.set(entity, handle);
	entity.once("destroy", dispose);
	return handle;
}
// scripts/town_r5_loader.mjs
const activeMarket = /* @__PURE__ */ new WeakMap();
function attachMarket(app, entity, walk, readTime, container) {
	if (!app?.root || !entity || !Array.isArray(walk?.floor?.boundary_paths_xyz) || typeof readTime !== "function") throw Error("Market installation needs an app, a loaded entity, its walking description and the town clock.");
	const existing = activeMarket.get(app);
	if (existing?.entity === entity) return existing;
	if (existing) existing.dispose();
	const replacements = app.root.findByName("haven-greybox")?.find((node) => /^(square(\.|$)|tower\.bell-cart(\.|$))/.test(node.name)) ?? [];
	const originalStates = replacements.map((node) => [node, node.enabled]);
	const colliders = [];
	const stack = [entity];
	while (stack.length) {
		const current = stack.pop();
		if (/\.collision(\.\d+)?$/.test(current.name) && current.enabled) colliders.push(current);
		stack.push(...current.children);
	}
	const materialState = [];
	for (const render of entity.findComponents("render")) for (const instance of render.meshInstances) materialState.push([instance, instance.material]);
	const portable = materialState.some(([, material]) => material.name.endsWith(" · baked sky"));
	if (portable) {
		if (!container?.getMaterialVariants().includes("Town clock")) throw Error("Pass the loaded market container resource to select its authored clock variant.");
		container.applyMaterialVariant(entity, "Town clock");
	}
	let registration;
	try {
		registration = registerMarket(app, entity, walk, readTime);
	} catch (error) {
		for (const [instance, original] of materialState) instance.material = original;
		throw error;
	}
	for (const node of colliders) node.enabled = false;
	for (const [node] of originalStates) node.enabled = false;
	function dispose() {
		if (activeMarket.get(app) !== result) return;
		activeMarket.delete(app);
		registration.dispose();
		for (const [instance, original] of materialState) instance.material = original;
		for (const node of colliders) node.enabled = true;
		for (const [node, enabled] of originalStates) node.enabled = enabled;
		entity.off("destroy", dispose);
	}
	const result = {
		entity,
		cut: registration.cut,
		samplers: registration.samplers.map(({texture, before, after}) => ({texture, before, after})),
		hiddenStandins: replacements.length,
		hiddenColliders: colliders.length,
		liveSkyVariant: portable,
		dispose
	};
	activeMarket.set(app, result);
	entity.once("destroy", dispose);
	return result;
}
function mountMarket(app, container, walk, readTime) {
	const entity = container.instantiateRenderEntity();
	app.root.addChild(entity);
	try {
		return attachMarket(app, entity, walk, readTime, container);
	} catch (error) {
		entity.destroy();
		throw error;
	}
}
export { attachMarket, mountMarket };
