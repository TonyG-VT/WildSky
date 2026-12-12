import type { GraphicsDevice, Entity } from 'playcanvas';
import type { Grass } from '../../world/grass/index.ts';

export function installHavenGL(device: GraphicsDevice, root: Entity, grass: Grass): Record<string, number> | undefined;
