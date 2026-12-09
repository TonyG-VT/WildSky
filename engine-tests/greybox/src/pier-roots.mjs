// Seat the three collars in the cove turf. These roots and their ivy are drawn
// in island space, with their lowest tips about 15 m below the ground plane.
export const ROOT_HEIGHT_SCALE = 0.97;
export const ROOT_Y_OFFSET = -0.46;

export function seatRootCollision(positions) {
    const seated = positions.slice();
    for (let i = 1; i < seated.length; i += 3) {
        seated[i] = seated[i] * ROOT_HEIGHT_SCALE + ROOT_Y_OFFSET;
    }
    return seated;
}
