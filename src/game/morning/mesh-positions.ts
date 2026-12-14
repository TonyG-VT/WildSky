import { SEMANTIC_POSITION, TYPE_INT8, TYPE_UINT8, TYPE_INT16, TYPE_UINT16, type Mesh } from 'playcanvas';

const normalizedLimits: Readonly<Record<number, number>> = {
    [TYPE_INT8]: 127,
    [TYPE_UINT8]: 255,
    [TYPE_INT16]: 32767,
    [TYPE_UINT16]: 65535,
};

/** XYZ coordinates exactly as the GPU reads them, before the model's node transform. */
export function meshPositions(mesh: Mesh) {
    const positions: number[] = [];
    const count = mesh.getPositions(positions);
    if (!count) return positions;
    const stride = positions.length / count;
    const element = mesh.vertexBuffer?.format.elements.find((e) => e.name === SEMANTIC_POSITION);
    const limit = element?.normalize ? normalizedLimits[element.dataType] : undefined;
    if (stride === 3 && !limit) return positions;
    // WebGPU pads short vec3 attributes to four components. The fourth value
    // belongs to this vertex and must never become the next vertex's X.
    for (let i = 0; i < count; i++) {
        for (let axis = 0; axis < 3; axis++) {
            const value = positions[i * stride + axis];
            positions[3 * i + axis] = limit ? Math.max(-1, value / limit) : value;
        }
    }
    positions.length = 3 * count;
    return positions;
}
