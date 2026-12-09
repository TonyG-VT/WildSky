import fs from 'node:fs';
const built = JSON.parse(fs.readFileSync(new URL('../data/built-pieces.json', import.meta.url)));
export default { ...built, collisionBytes: fs.readFileSync(new URL('../../../art/3d/greybox/' + built.collision.file, import.meta.url)) };
