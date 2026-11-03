"""Recover the closed region whose oriented surface winding is greater than one half."""
import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from .geom import MeshData, triangle_contacts

WELD_M = 1e-6


class SolidError(RuntimeError):
    """The input could not be resolved without accepting an open or invalid result."""


def _setting(cfg, key, default):
    if cfg is None:
        return default
    try:
        return cfg[key]
    except (KeyError, TypeError):
        return default


def _mesh_data(V, T, owner, cfg):
    return MeshData(V, T, owner=owner,
                    query_max_margin=_setting(cfg, "query_max_margin_mm", 10.0) / 1000.0,
                    ray_skip_min_epsilon=_setting(cfg, "ray_skip_min_epsilon_mm", 0.0001) / 1000.0,
                    ray_skip_relative_epsilon=_setting(cfg, "ray_skip_relative_epsilon", 1e-7))


def _arrays(bm):
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    V = np.array([v.co[:] for v in bm.verts], dtype=float).reshape(-1, 3)
    T = np.array([[v.index for v in f.verts] for f in bm.faces], dtype=np.int64).reshape(-1, 3)
    return V, T


def _weld_arrays(V, T):
    # Weld a vertex-only BMesh so coincident faces survive for explicit orientation reduction.
    bm = bmesh.new()
    try:
        for point in V:
            bm.verts.new(tuple(point))
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=WELD_M)
        representatives = np.array([v.co[:] for v in bm.verts], dtype=float).reshape(-1, 3)
    finally:
        bm.free()
    tree = KDTree(len(representatives))
    for i, point in enumerate(representatives):
        tree.insert(point, i)
    tree.balance()
    mapping = np.array([tree.find(point)[1] for point in V], dtype=np.int64)
    used, inverse = np.unique(mapping, return_inverse=True)
    return representatives[used], inverse[mapping[T]]


def _reduce_coincident_faces(T):
    groups = {}
    for tri in T:
        key = tuple(sorted(int(i) for i in tri))
        order = [key.index(int(i)) for i in tri]
        inversions = sum(order[a] > order[b] for a in range(3) for b in range(a + 1, 3))
        groups.setdefault(key, []).append((tri, -1 if inversions % 2 else 1))
    faces = []
    for entries in groups.values():
        # Repeats add no new region at the one-half threshold; opposite repeats cancel.
        winding = sum(sign for _tri, sign in entries)
        if winding:
            tri, sign = entries[0]
            faces.append(tri if sign * winding > 0 else tri[::-1])
    if not faces:
        return np.zeros((0, 3), dtype=np.int64)
    return np.asarray(faces, dtype=np.int64).reshape(-1, 3)


def _bmesh(V, T):
    bm = bmesh.new()
    verts = [bm.verts.new(tuple(p)) for p in V]
    for tri in T:
        try:
            bm.faces.new([verts[int(i)] for i in tri])
        except ValueError:
            pass
    bm.normal_update()
    return bm


def _signed_volume(V, T):
    if not len(T):
        return 0.0
    origin = (V.min(axis=0) + V.max(axis=0)) / 2.0
    a, b, c = V[T[:, 0]] - origin, V[T[:, 1]] - origin, V[T[:, 2]] - origin
    return float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0)


def _topology(T):
    if not len(T):
        return 0, 0, False
    directed = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    edges = np.sort(directed, axis=1)
    unique, inverse, counts = np.unique(edges, axis=0, return_inverse=True, return_counts=True)
    signs = np.where(directed[:, 0] < directed[:, 1], 1, -1)
    sums = np.zeros(len(unique), dtype=np.int64)
    np.add.at(sums, inverse, signs)
    return int(np.count_nonzero(counts == 1)), int(np.count_nonzero(counts > 2)), bool(
        np.any((counts == 2) & (sums != 0)))


def _closed_problem(V, T):
    boundary, nonmanifold, inconsistent = _topology(T)
    if not len(T):
        return "empty mesh"
    if boundary or nonmanifold or inconsistent:
        return (f"{boundary} boundary edges, {nonmanifold} edges with more than two faces, "
                f"winding consistent={not inconsistent}")
    volume = _signed_volume(V, T)
    if volume <= 0.0:
        return f"signed volume is {volume:.12g} m3"
    return None


def _incident_edges(T):
    incident = {}
    for face, tri in enumerate(T):
        for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])):
            key = (min(int(a), int(b)), max(int(a), int(b)))
            incident.setdefault(key, []).append((face, 1 if a < b else -1))
    return incident


def _orient_patch(V, T, owner, index):
    adjacent = [[] for _ in T]
    for entries in _incident_edges(T).values():
        if len(entries) == 2:
            (a, sa), (b, sb) = entries
            adjacent[a].append((b, sa, sb))
            adjacent[b].append((a, sb, sa))
    flipped = [None] * len(T)
    components = []
    for seed in range(len(T)):
        if flipped[seed] is not None:
            continue
        flipped[seed] = False
        stack, faces = [seed], [seed]
        while stack:
            face = stack.pop()
            for other, sa, sb in adjacent[face]:
                wanted = flipped[face] if sa != sb else not flipped[face]
                if flipped[other] is None:
                    flipped[other] = wanted
                    stack.append(other)
                    faces.append(other)
                elif flipped[other] != wanted:
                    raise SolidError(f"{owner}: patch {index} is not orientable")
        components.append(faces)
    oriented = T.copy()
    for face, flip in enumerate(flipped):
        if flip:
            oriented[face] = oriented[face, ::-1]
    for faces in components:
        before = _signed_volume(V, T[faces])
        after = _signed_volume(V, oriented[faces])
        if before * after < 0.0:
            oriented[faces] = oriented[faces, ::-1]
    return oriented


def _connected_patches(V, T):
    adjacent = [set() for _ in T]
    for entries in _incident_edges(T).values():
        if len(entries) == 2:
            a, b = entries[0][0], entries[1][0]
            adjacent[a].add(b)
            adjacent[b].add(a)
    unseen = set(range(len(T)))
    patches = []
    while unseen:
        seed = unseen.pop()
        stack, faces = [seed], [seed]
        while stack:
            face = stack.pop()
            for other in adjacent[face]:
                if other in unseen:
                    unseen.remove(other)
                    stack.append(other)
                    faces.append(other)
        used = sorted(set(T[faces].reshape(-1).tolist()))
        remap = {old: new for new, old in enumerate(used)}
        patches.append((V[used], np.array([[remap[v] for v in T[f]] for f in faces], dtype=np.int64)))
    return patches


def _detach_nonmanifold(V, T):
    normals = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    normals /= np.maximum(np.linalg.norm(normals, axis=1), 1e-30)[:, None]
    V = V.copy()
    T = T.copy()
    while True:
        bad = [(edge, entries) for edge, entries in _incident_edges(T).items() if len(entries) > 2]
        if not bad:
            return V, T
        (a, b), entries = min(bad)
        best = None
        for i in range(len(entries)):
            for j in range(i + 1, len(entries)):
                if entries[i][1] == entries[j][1]:
                    continue
                score = float(np.dot(normals[entries[i][0]], normals[entries[j][0]]))
                candidate = (-score, i, j)
                if best is None or candidate < best:
                    best = candidate
        keep = set(best[1:]) if best is not None else {0, 1}
        for i, (face, _direction) in enumerate(entries):
            if i in keep:
                continue
            new_a, new_b = len(V), len(V) + 1
            V = np.concatenate([V, V[[a, b]]])
            T[face, T[face] == a] = new_a
            T[face, T[face] == b] = new_b


def _detach_orientation_conflicts(V, T):
    V = V.copy()
    T = T.copy()
    while True:
        adjacent = [[] for _ in T]
        for edge, entries in _incident_edges(T).items():
            if len(entries) == 2:
                (a, sa), (b, sb) = entries
                adjacent[a].append((b, sa, sb, edge))
                adjacent[b].append((a, sb, sa, edge))
        flipped = [None] * len(T)
        conflict = None
        for seed in range(len(T)):
            if flipped[seed] is not None:
                continue
            flipped[seed] = False
            stack = [seed]
            while stack and conflict is None:
                face = stack.pop()
                for other, sa, sb, edge in adjacent[face]:
                    wanted = flipped[face] if sa != sb else not flipped[face]
                    if flipped[other] is None:
                        flipped[other] = wanted
                        stack.append(other)
                    elif flipped[other] != wanted:
                        conflict = (edge, other)
                        break
            if conflict is not None:
                break
        if conflict is None:
            return V, T
        (a, b), face = conflict
        new_a, new_b = len(V), len(V) + 1
        V = np.concatenate([V, V[[a, b]]])
        T[face, T[face] == a] = new_a
        T[face, T[face] == b] = new_b


def _face_patches(V, T):
    patches = []
    for pv, pt in _connected_patches(V, T):
        pv, pt = _detach_nonmanifold(pv, pt)
        for cv, ct in _connected_patches(pv, pt):
            cv, ct = _detach_orientation_conflicts(cv, ct)
            patches.extend(_connected_patches(cv, ct))
    return patches


def _cap_boundaries(bm, owner, index):
    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    neighbours = {}
    directed = {}
    for face in bm.faces:
        for loop in face.loops:
            if loop.edge.is_boundary:
                a, b = loop.vert.index, loop.link_loop_next.vert.index
                key = (min(a, b), max(a, b))
                neighbours.setdefault(a, []).append(b)
                neighbours.setdefault(b, []).append(a)
                directed[key] = (a, b)
    unused = set(directed)
    points = np.array([v.co[:] for v in bm.verts], dtype=float)
    caps = []
    while unused:
        start = directed[min(unused)][0]
        path, current = [start], start
        while True:
            candidates = [v for v in neighbours[current]
                          if (min(current, v), max(current, v)) in unused and
                          directed[(min(current, v), max(current, v))] == (current, v)]
            if not candidates:
                if current != start or len(path) != 1:
                    raise SolidError(f"{owner}: patch {index} has an unpaired directed boundary")
                break
            if len(path) > 1:
                incoming = points[current] - points[path[-2]]
                incoming /= max(np.linalg.norm(incoming), 1e-30)
                def straightness(vertex):
                    direction = points[vertex] - points[current]
                    direction /= max(np.linalg.norm(direction), 1e-30)
                    return float(np.dot(incoming, direction))
                candidates.sort(key=straightness, reverse=True)
            following = candidates[0]
            unused.remove((min(current, following), max(current, following)))
            if following in path:
                repeated = path.index(following)
                polygon = path[repeated:]
                if len(polygon) < 3:
                    raise SolidError(f"{owner}: patch {index} has a degenerate two-edge boundary")
                caps.append(polygon)
                path = path[:repeated + 1]
            else:
                path.append(following)
            current = following
    original_verts = [v for v in bm.verts]
    for polygon in caps:
        polygon = polygon[::-1]
        cap = bmesh.new()
        try:
            cap_verts = [cap.verts.new(tuple(points[i])) for i in polygon]
            cap_face = cap.faces.new(cap_verts)
            bmesh.ops.triangulate(cap, faces=[cap_face])
            cap.verts.index_update()
            cap_triangles = [[v.index for v in face.verts] for face in cap.faces]
        finally:
            cap.free()
        polygon_edges = {(min(polygon[k], polygon[(k + 1) % len(polygon)]),
                          max(polygon[k], polygon[(k + 1) % len(polygon)])) for k in range(len(polygon))}
        # New midpoint/centre edges keep cap diagonals from becoming a third face on an existing edge.
        midpoints = {}
        try:
            for triangle in cap_triangles:
                ids = [polygon[i] for i in triangle]
                centre = bm.verts.new(sum((points[i] for i in ids)) / 3.0)
                for k in range(3):
                    a, b = ids[k], ids[(k + 1) % 3]
                    key = (min(a, b), max(a, b))
                    if key in polygon_edges:
                        bm.faces.new((original_verts[a], original_verts[b], centre))
                    else:
                        if key not in midpoints:
                            midpoints[key] = bm.verts.new((points[a] + points[b]) / 2.0)
                        midpoint = midpoints[key]
                        bm.faces.new((original_verts[a], midpoint, centre))
                        bm.faces.new((midpoint, original_verts[b], centre))
        except ValueError as exc:
            raise SolidError(f"{owner}: patch {index} cap duplicates an existing face") from exc


def _cap_patch(V, T, index, owner, min_volume):
    if len(T) == 1:
        return None
    raw_volume = _signed_volume(V, T)
    if _topology(T)[2]:
        T = _orient_patch(V, T, owner, index)
    bm = _bmesh(V, T)
    try:
        if any(edge.is_boundary for edge in bm.edges):
            _cap_boundaries(bm, owner, index)
        V, T = _arrays(bm)
        boundary, nonmanifold, inconsistent = _topology(T)
        if boundary or nonmanifold:
            raise SolidError(f"{owner}: patch {index} could not be capped "
                             f"({boundary} boundary and {nonmanifold} non-manifold edges remain)")
        if inconsistent:
            T = _orient_patch(V, T, owner, index)
        volume = _signed_volume(V, T)
        if raw_volume * volume < 0.0:
            T = T[:, ::-1]
            volume = -volume
        if abs(volume) <= min_volume:
            return None
        boundary, nonmanifold, inconsistent = _topology(T)
        if boundary or nonmanifold or inconsistent:
            raise SolidError(f"{owner}: patch {index} has invalid closed orientation after capping")
        return {"V": V, "T": T, "volume": volume, "index": index}
    finally:
        bm.free()


def _strictly_inside(inner, outer):
    if (np.any(inner["V"].min(axis=0) < outer["V"].min(axis=0) - WELD_M) or
            np.any(inner["V"].max(axis=0) > outer["V"].max(axis=0) + WELD_M)):
        return False
    md = outer["mesh"]
    inside = md.contains_points(inner["V"])
    if outer["tree"] is None:
        outer["tree"] = BVHTree.FromPolygons(outer["V"].tolist(), outer["T"].tolist(), all_triangles=True)
    if inner["tree"] is None:
        inner["tree"] = BVHTree.FromPolygons(inner["V"].tolist(), inner["T"].tolist(), all_triangles=True)
    contact = bool(inner["tree"].overlap(outer["tree"]))
    if not contact:
        return bool(np.all(inside))

    # On-contact vertices are ambiguous to parity rays. Offset towards the inner volume,
    # relative to shell size, and require the unambiguous samples to stay inside both shells.
    mesh = inner["mesh"]
    normals, _edge_normals, _edges = mesh._pseudo_normals()
    lengths = np.linalg.norm(normals, axis=1)
    normals = normals / np.maximum(lengths, 1e-30)[:, None]
    inward = -1.0 if inner["volume"] > 0.0 else 1.0
    extent = float(np.max(mesh.hi - mesh.lo))
    for factor in (1e-8, 1e-7, 1e-6):
        P = inner["V"] + normals * (inward * extent * factor)
        valid = mesh.contains_points(P)
        if np.count_nonzero(valid) < max(1, len(P) // 2):
            continue
        if np.all(md.contains_points(P[valid])):
            return True
    return False


def _repair_boolean(V, T, index):
    before = _signed_volume(V, T)
    Vs, Ts = [], []
    base = 0
    for patch_index, (pv, pt) in enumerate(_face_patches(V, T)):
        shell = _cap_patch(pv, pt, patch_index, f"boolean patch {index}", 1e-12)
        if shell is not None:
            Vs.append(shell["V"])
            Ts.append(shell["T"] + base)
            base += len(shell["V"])
    if not Vs:
        raise SolidError(f"boolean patch {index}: manifold repair discarded all volume")
    V = np.concatenate(Vs)
    T = np.concatenate(Ts)
    boundary, nonmanifold, inconsistent = _topology(T)
    if boundary or nonmanifold or inconsistent:
        raise SolidError(f"boolean patch {index}: manifold repair left {boundary} boundary, "
                         f"{nonmanifold} non-manifold edges, inconsistent={inconsistent}")
    after = _signed_volume(V, T)
    if abs(after - before) > max(1e-9, abs(before) * 1e-6):
        raise SolidError(f"boolean patch {index}: manifold repair changed volume {before} -> {after}")
    return V, T


def _object(name, V, T, collection):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(V.tolist(), [], T.tolist())
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def _boolean(V, T, shell, operation, collection):
    if not len(T):
        return (shell["V"].copy(), shell["T"].copy()) if operation == "UNION" else (V, T)
    target = operand = None
    previous_active = bpy.context.view_layer.objects.active
    try:
        target = _object("worldcheck solid", V, T, collection)
        # Boolean operands describe geometry, not signed winding: subtraction needs an outward solid.
        operand_T = shell["T"] if shell["volume"] > 0.0 else shell["T"][:, ::-1]
        operand = _object("worldcheck operand", shell["V"], operand_T, collection)
        modifier = target.modifiers.new("worldcheck exact", "BOOLEAN")
        modifier.operation = operation
        modifier.solver = "MANIFOLD"
        modifier.use_self = True
        modifier.use_hole_tolerant = True
        modifier.object = operand
        bpy.context.view_layer.objects.active = target
        target.select_set(True)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bm = bmesh.new()
        try:
            bm.from_mesh(target.data)
            bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=WELD_M)
            V, T = _arrays(bm)
            if any(_topology(T)):
                return _repair_boolean(V, T, shell["index"])
            return V, T
        finally:
            bm.free()
    except Exception as exc:
        raise SolidError(f"exact {operation.lower()} failed on patch {shell['index']}: {exc}") from exc
    finally:
        if target is not None:
            mesh = target.data
            bpy.data.objects.remove(target, do_unlink=True)
            if mesh.users == 0:
                bpy.data.meshes.remove(mesh)
        if operand is not None:
            mesh = operand.data
            bpy.data.objects.remove(operand, do_unlink=True)
            if mesh.users == 0:
                bpy.data.meshes.remove(mesh)
        if previous_active is not None and previous_active.name in bpy.data.objects:
            bpy.context.view_layer.objects.active = previous_active


def _centred_boolean(V, T, shell, operation, collection):
    lo = np.minimum(V.min(axis=0), shell["V"].min(axis=0))
    hi = np.maximum(V.max(axis=0), shell["V"].max(axis=0))
    origin = (lo + hi) / 2.0
    shifted = dict(shell)
    shifted["V"] = shell["V"] - origin
    outV, outT = _boolean(V - origin, T, shifted, operation, collection)
    return outV + origin, outT


def _clip_crossing_cavities(result, cfg):
    infos = [{"V": shell.V.copy(), "T": shell.T.copy(), "mesh": shell, "tree": None,
              "volume": shell.signed_volume(), "index": i} for i, shell in enumerate(result.shell_meshes())]
    positive = [info for info in infos if info["volume"] > 0.0]
    discard = set()
    collection = bpy.data.collections.new("worldcheck cavity clipping temporary")
    bpy.context.scene.collection.children.link(collection)
    min_volume = float(_setting(cfg, "mesh_min_volume_m3", 1e-12))
    try:
        for i, info in enumerate(infos):
            if info["volume"] >= 0.0 or any(_strictly_inside(info, other) for other in positive):
                continue
            targets = [other for other in positive
                       if any(proper for _a, _b, proper in triangle_contacts(info["mesh"], other["mesh"], 1e-9))]
            if not targets:
                continue
            for other in targets:
                if not len(other["T"]):
                    continue
                qv, qt = _centred_boolean(other["V"], other["T"], info, "INTERSECT", collection)
                qvolume = _signed_volume(qv, qt)
                if qvolume < 0.0:
                    qt = qt[:, ::-1]
                    qvolume = -qvolume
                if qvolume <= min_volume:
                    continue
                cutter = {"V": qv, "T": qt, "volume": qvolume, "index": info["index"]}
                other["V"], other["T"] = _centred_boolean(other["V"], other["T"], cutter, "DIFFERENCE", collection)
                other["volume"] = _signed_volume(other["V"], other["T"])
                other["mesh"] = _mesh_data(other["V"], other["T"], result.owner, cfg)
                other["tree"] = None
            # The original cutter is replaced by its exact positive-volume intersection above.
            discard.add(i)
    finally:
        bpy.data.collections.remove(collection)
    if not discard:
        return result
    Vs, Ts = [], []
    base = 0
    for i, info in enumerate(infos):
        if i in discard or not len(info["T"]):
            continue
        Vs.append(info["V"])
        Ts.append(info["T"] + base)
        base += len(info["V"])
    if not Vs:
        return _mesh_data(np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), result.owner, cfg)
    return _mesh_data(np.concatenate(Vs), np.concatenate(Ts), result.owner, cfg)


def _discard_contained_positive(result, cfg):
    infos = [{"V": shell.V, "T": shell.T, "mesh": shell, "tree": None,
              "volume": shell.signed_volume(), "index": i} for i, shell in enumerate(result.shell_meshes())]
    positive = [info for info in infos if info["volume"] > 0.0]
    if len(positive) < 2:
        return result
    min_volume = float(_setting(cfg, "mesh_min_volume_m3", 1e-12))
    discard = set()
    collection = bpy.data.collections.new("worldcheck positive nesting temporary")
    bpy.context.scene.collection.children.link(collection)
    try:
        for inner in positive:
            for outer in positive:
                if inner is outer:
                    continue
                if outer["volume"] < inner["volume"] or (outer["volume"] == inner["volume"] and
                                                         outer["index"] > inner["index"]):
                    continue
                if (np.any(inner["V"].min(axis=0) < outer["V"].min(axis=0) - WELD_M) or
                        np.any(inner["V"].max(axis=0) > outer["V"].max(axis=0) + WELD_M)):
                    continue
                contained = _strictly_inside(inner, outer)
                if not contained:
                    cutter = {"V": inner["V"], "T": inner["T"], "volume": inner["volume"],
                              "index": inner["index"]}
                    qv, qt = _centred_boolean(outer["V"], outer["T"], cutter, "INTERSECT", collection)
                    overlap = abs(_signed_volume(qv, qt))
                    contained = abs(overlap - inner["volume"]) <= max(min_volume, inner["volume"] * 1e-6)
                if contained:
                    # P union Q == Q when P is wholly inside Q; no positive region is removed.
                    discard.add(inner["index"])
                    break
    finally:
        bpy.data.collections.remove(collection)
    if not discard:
        return result
    Vs, Ts = [], []
    base = 0
    for info in infos:
        if info["index"] in discard:
            continue
        Vs.append(info["V"])
        Ts.append(info["T"] + base)
        base += len(info["V"])
    return _mesh_data(np.concatenate(Vs), np.concatenate(Ts), result.owner, cfg)


def _discard_external_negative(result, cfg):
    shells = result.shell_meshes()
    if len(shells) < 2:
        return result
    min_volume = float(_setting(cfg, "mesh_min_volume_m3", 1e-12))
    infos = [{"V": shell.V, "T": shell.T, "mesh": shell, "tree": None,
              "volume": shell.signed_volume()} for shell in shells]
    discard = {i for i, info in enumerate(infos) if abs(info["volume"]) <= min_volume}
    positive = [info for i, info in enumerate(infos) if i not in discard and info["volume"] > 0.0]
    for i, info in enumerate(infos):
        if i in discard or info["volume"] >= 0.0:
            continue
        substantive = False
        for other in positive:
            if _strictly_inside(info, other):
                substantive = True
                break
            if info["tree"] is None:
                info["tree"] = BVHTree.FromPolygons(info["V"].tolist(), info["T"].tolist(), all_triangles=True)
            if other["tree"] is None:
                other["tree"] = BVHTree.FromPolygons(other["V"].tolist(), other["T"].tolist(), all_triangles=True)
            if not info["tree"].overlap(other["tree"]):
                continue
            if any(proper for _a, _b, proper in triangle_contacts(info["mesh"], other["mesh"], 1e-9)):
                substantive = True
                break
        # Exterior/tangent inward shells subtract from empty space, never from bearing material.
        if not substantive:
            discard.add(i)
    if not discard:
        return result
    Vs, Ts = [], []
    base = 0
    for i, shell in enumerate(shells):
        if i in discard:
            continue
        Vs.append(shell.V)
        Ts.append(shell.T + base)
        base += len(shell.V)
    if not Vs:
        return _mesh_data(np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), result.owner, cfg)
    return _mesh_data(np.concatenate(Vs), np.concatenate(Ts), result.owner, cfg)


def _contact_depths(infos, collection):
    min_volume = 1e-12
    depths = []
    for inner in infos:
        depth = 0
        for outer in infos:
            if inner is outer:
                continue
            if (np.any(inner["V"].min(axis=0) < outer["V"].min(axis=0) - WELD_M) or
                    np.any(inner["V"].max(axis=0) > outer["V"].max(axis=0) + WELD_M)):
                continue
            if _strictly_inside(inner, outer):
                depth += 1
                continue
            outer_T = outer["T"] if outer["volume"] > 0.0 else outer["T"][:, ::-1]
            inner_T = inner["T"] if inner["volume"] > 0.0 else inner["T"][:, ::-1]
            cutter = {"V": inner["V"], "T": inner_T, "volume": abs(inner["volume"]),
                      "index": inner["index"]}
            qv, qt = _centred_boolean(outer["V"], outer_T, cutter, "INTERSECT", collection)
            overlap = abs(_signed_volume(qv, qt))
            if abs(overlap - abs(inner["volume"])) <= max(min_volume, abs(inner["volume"]) * 1e-6):
                depth += 1
        depths.append(depth)
    return depths


def _shell_infos(result):
    return [{"V": shell.V, "T": shell.T, "mesh": shell, "tree": None,
             "volume": shell.signed_volume(), "index": i} for i, shell in enumerate(result.shell_meshes())]


def _contact_nesting_mass(result, cfg):
    """Cache exact mass when contact-tolerant containment proves nesting and orientation parity."""
    infos = _shell_infos(result)
    min_volume = float(_setting(cfg, "mesh_min_volume_m3", 1e-12))
    collection = bpy.data.collections.new("worldcheck contact nesting temporary")
    bpy.context.scene.collection.children.link(collection)
    try:
        depths = _contact_depths(infos, collection)
    finally:
        bpy.data.collections.remove(collection)
    if any((info["volume"] > 0.0) != (depth % 2 == 0) for info, depth in zip(infos, depths)):
        return False
    V = result.V - result.origin
    a, b, c = V[result.T[:, 0]], V[result.T[:, 1]], V[result.T[:, 2]]
    v6 = np.einsum("ij,ij->i", a, np.cross(b, c))
    volume = float(v6.sum() / 6.0)
    if volume <= min_volume:
        return False
    com = (v6[:, None] * (a + b + c)).sum(axis=0) / (4.0 * v6.sum()) + result.origin
    result._mass = (volume, com)
    return True


def _orient_nested_inserts(result, cfg):
    infos = _shell_infos(result)
    collection = bpy.data.collections.new("worldcheck insert orientation temporary")
    bpy.context.scene.collection.children.link(collection)
    try:
        depths = _contact_depths(infos, collection)
    finally:
        bpy.data.collections.remove(collection)
    flip = {info["index"] for info, depth in zip(infos, depths)
            if info["volume"] < 0.0 and depth > 0 and depth % 2 == 0}
    if not flip:
        return result
    Vs, Ts = [], []
    base = 0
    for info in infos:
        # An inward shell at even nonzero depth is a solid insert inside a cavity, not an exterior cutter.
        triangles = info["T"][:, ::-1] if info["index"] in flip else info["T"]
        Vs.append(info["V"])
        Ts.append(triangles + base)
        base += len(info["V"])
    return _mesh_data(np.concatenate(Vs), np.concatenate(Ts), result.owner, cfg)


def _resolve(V, T, owner, cfg):
    owner = owner or "mesh"
    V = np.asarray(V, dtype=float).reshape(-1, 3)
    T = np.asarray(T, dtype=np.int64).reshape(-1, 3)
    if not len(T):
        return _mesh_data(np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), owner, cfg)
    if not np.all(np.isfinite(V)):
        raise SolidError(f"{owner}: non-finite vertex coordinates")
    if np.any(T < 0) or np.any(T >= len(V)):
        raise SolidError(f"{owner}: triangle index outside the vertex array")
    tri = V[T]
    keep = (np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) > 1e-14)
    T = T[keep]
    if not len(T):
        return _mesh_data(np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), owner, cfg)
    origin = (V.min(axis=0) + V.max(axis=0)) / 2.0
    V = V - origin
    min_volume = float(_setting(cfg, "mesh_min_volume_m3", 1e-12))
    V, T = _weld_arrays(V, T)
    tri = V[T]
    keep = (np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) > 1e-14)
    T = _reduce_coincident_faces(T[keep])
    if not len(T):
        return _mesh_data(np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), owner, cfg)
    patches = _face_patches(V, T)

    shells = []
    for index, (pv, pt) in enumerate(patches):
        shell = _cap_patch(pv, pt, index, owner, min_volume)
        if shell is not None:
            shell["mesh"] = _mesh_data(shell["V"], shell["T"], owner, cfg)
            shell["tree"] = None
            shells.append(shell)
    if not shells:
        return _mesh_data(np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), owner, cfg)

    depths = [sum(_strictly_inside(shell, other) for other in shells if other is not shell)
              for shell in shells]
    # Outer-to-inner gives +outer/-cavity/+insert; equal-depth P then N implements P\N for winding > 1/2.
    order = sorted(range(len(shells)),
                   key=lambda i: (depths[i], 0 if shells[i]["volume"] > 0.0 else 1,
                                  -abs(shells[i]["volume"]), shells[i]["index"]))
    collection = bpy.data.collections.new("worldcheck solid temporary")
    bpy.context.scene.collection.children.link(collection)
    V, T = np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64)
    try:
        for i in order:
            shell = shells[i]
            operation = "UNION" if shell["volume"] > 0.0 else "DIFFERENCE"
            V, T = _boolean(V, T, shell, operation, collection)
    finally:
        bpy.data.collections.remove(collection)
    if not len(T):
        return _mesh_data(np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), owner, cfg)

    result = _mesh_data(V + origin, T, owner, cfg)
    if not len(result.T):
        return result
    problem = _closed_problem(result.V, result.T)
    if problem is not None:
        raise SolidError(f"{owner}: refusing invalid resolved surface: {problem}")
    result = _discard_external_negative(result, cfg)
    result = _clip_crossing_cavities(result, cfg)
    if not len(result.T):
        return result
    problem = _closed_problem(result.V, result.T)
    if problem is not None:
        raise SolidError(f"{owner}: cavity clipping produced an invalid surface: {problem}")
    if result.mass_props() is None and not _contact_nesting_mass(result, cfg):
        united = _discard_contained_positive(result, cfg)
        if united is not result:
            result = _clip_crossing_cavities(united, cfg)
            if not len(result.T):
                return result
            problem = _closed_problem(result.V, result.T)
            if problem is not None:
                raise SolidError(f"{owner}: positive-shell union produced an invalid surface: {problem}")
            _contact_nesting_mass(result, cfg)
        if result.mass_props() is None:
            oriented = _orient_nested_inserts(result, cfg)
            if oriented is not result:
                result = oriented
                problem = _closed_problem(result.V, result.T)
                if problem is not None:
                    raise SolidError(f"{owner}: insert orientation produced an invalid surface: {problem}")
                _contact_nesting_mass(result, cfg)
    if result.mass_props() is None:
        validity = result.validity
        raise SolidError(f"{owner}: resolved surface is not a measurable positive solid "
                         f"({validity['nesting_problem'] or 'invalid shell nesting'})")
    return result


def solid_from_arrays(V, T, owner=None, cfg=None):
    """Return one closed MeshData for the winding > 1/2 region.

    An empty MeshData means that no positive region exists. SolidError is a precise
    failure, never an open result. Raw validity remains the caller's separate finding.
    """
    return _resolve(V, T, owner, cfg)
