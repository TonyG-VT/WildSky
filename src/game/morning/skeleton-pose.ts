import { type GraphNode, Quat, Vec3 } from 'playcanvas';

export function skeletonPose(root: GraphNode) {
    const bones = root.find(() => true);
    const snapshot = () => bones.map(bone => ({
        position: bone.getLocalPosition().clone(),
        rotation: bone.getLocalRotation().clone(),
        scale: bone.getLocalScale().clone(),
    }));
    let previous = snapshot(), current = snapshot(), interpolated = false;
    const position = new Vec3(), rotation = new Quat(), scale = new Vec3();
    return {
        capture() {
            [previous, current] = [current, previous];
            bones.forEach((bone, i) => {
                current[i].position.copy(bone.getLocalPosition());
                current[i].rotation.copy(bone.getLocalRotation());
                current[i].scale.copy(bone.getLocalScale());
            });
        },
        draw(fraction: number) {
            const t = Math.min(1, Math.max(0, fraction));
            bones.forEach((bone, i) => {
                const a = previous[i], b = current[i];
                bone.setLocalPosition(position.lerp(a.position, b.position, t));
                bone.setLocalRotation(rotation.slerp(a.rotation, b.rotation, t));
                bone.setLocalScale(scale.lerp(a.scale, b.scale, t));
            });
            interpolated = true;
        },
        restore() {
            if (!interpolated) return;
            bones.forEach((bone, i) => {
                bone.setLocalPosition(current[i].position);
                bone.setLocalRotation(current[i].rotation);
                bone.setLocalScale(current[i].scale);
            });
            interpolated = false;
        },
    };
}
