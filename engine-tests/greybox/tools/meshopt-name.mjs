// The places' slim files pack their shapes with meshopt's newer codec, which glTF names KHR_meshopt_compression.
// glTF-Transform 4.5.1 knows only the older name, EXT_meshopt_compression. Both have the same fields and the same
// decoder reads both, so a reader gets a copy of the file with the older name in its JSON (both names are 23 letters).
const NEW = '"KHR_meshopt_compression"', OLD = '"EXT_meshopt_compression"';
export function olderMeshoptName(bytes) {
    const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = 20 + file.readUInt32LE(12), json = file.toString('latin1', 20, end);
    if (!json.includes(NEW)) return bytes;
    const copy = Buffer.from(file);
    copy.write(json.replaceAll(NEW, OLD), 20, 'latin1');
    return copy;
}
