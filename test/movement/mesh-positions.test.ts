import { Mesh, NullGraphicsDevice, PRIMITIVE_TRIANGLES, SEMANTIC_POSITION, TYPE_INT16, TYPE_UINT16 } from 'playcanvas';
import { expect, it } from 'vitest';
import { meshPositions } from '../../src/game/morning/mesh-positions.ts';

it('reads XYZ from padded house vertices and normalizes signed bakery vertices like their shader', () => {
    const device = new NullGraphicsDevice();
    const sign = new Mesh(device);
    const bakery = new Mesh(device);
    try {
        sign.setVertexStream(SEMANTIC_POSITION, new Uint16Array([120, 30, 24, 0, 130, 34, 29, 0]), 4, 2, TYPE_UINT16);
        sign.update(PRIMITIVE_TRIANGLES, false);
        expect(meshPositions(sign)).toEqual([120, 30, 24, 130, 34, 29]);

        bakery.setVertexStream(SEMANTIC_POSITION, new Int16Array([-32768, 0, 32767, 0, 0, 16384, -8192, 0]), 4, 2, TYPE_INT16, true);
        bakery.update(PRIMITIVE_TRIANGLES, false);
        expect(meshPositions(bakery)).toEqual([-1, 0, 1, 0, 16384 / 32767, -8192 / 32767]);
    } finally {
        sign.destroy();
        bakery.destroy();
        device.destroy();
    }
});
