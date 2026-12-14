// spots.mjs: every named spot the demo walks to, where it is, which way someone there faces, and which moves reach
// it (the Movement gate: "a bot reaches every intended spot with each verb that place needs"). Island spots are in
// the island's frame; ferry spots in the ferry's own frame (FERRY_SPOTS). Headings are walker degrees (0 faces +Z,
// 90 faces +X). `who` marks where a character stands (a spot for the scene director, not a walk goal).
import { groundHeight, WAY, PIER, HOUSES, houseDoor, MILL, HILL, TOWER, MAPROOM, BEA } from './layout.mjs';
import { FERRY_SPOTS } from './ferry.mjs';

const g = (x, z, lift = 0) => [x, groundHeight(x, z) + lift, z];

export function spotsOf(built) {
    const S = {};
    const add = (name, pos, yaw, moves, what, extra = {}) => { S[name] = { pos, yaw, frame: 'world', moves, what, ...extra }; };
    // the ferry
    for (const [k, v] of Object.entries(FERRY_SPOTS)) S[k] = { ...v, frame: 'ferry' };
    // the dock and the way in
    add('dock.gate', [30.0, PIER.top, 12.3], 180, ['walk'], 'on the pier, off the ferry\'s gate');
    add('dock.land-end', [25.5, PIER.top, 12.05], -90, ['walk'], 'the pier\'s land end, at the top of its stairs');
    add('dock.barrel-push', [25.48, PIER.top, 13.042], 90, ['push'], 'behind the barrel, pushing it along the pier', { push: { dir: [1, 0, 0], metres: 1.0 } });
    add('dock.spur', [22.6, 0, 13.0], -90, ['walk'], 'the dock\'s spur, at the foot of the pier\'s stairs');
    add('way.boardwalk-east', [21.3, 0, 13.0], -90, ['walk'], 'the boardwalk\'s spur end, before the gap');
    add('way.boardwalk-west', [18.9, 0, 13.0], -90, ['jump'], 'over the plank gap');
    add('way.landing', [17.2, 0, 13.0], -90, ['walk'], 'the landing at the foot of the crates');
    WAY.crates.forEach((c, i) => add(`way.crate-${i + 1}`, [(c.x0 + c.x1) / 2, c.top, 13.0], -90, ['mantle'], `on crate step ${i + 1} (${c.top} m up)`));
    add('way.rise-top', [(WAY.rise.x0 + WAY.rise.x1) / 2, WAY.rise.top, 13.0], -90, ['walk'], 'the top of the rise');
    add('way.bank-foot', [WAY.bank.x0 - 1.2, 0, 13.0], -90, ['slide'], 'the foot of the grassy bank, slid down');
    // the roost corner
    add('roost.front', [0, 0, 1.8], 180, ['walk'], 'in front of the roost, facing it');
    add('roost.plaza', [-2.5, 0, 3.4], 180, ['walk'], 'the roost\'s plaza');
    add('roost.rafi', [2.6, 0, 0.6], 180, [], 'where Rafi stands (the built piece\'s anchor.rafi)', { who: 'rafi' });
    add('roost.chalk-board', [3.34, 0, 1.17], 165, ['walk'], 'in front of Rafi\'s chalk board');
    for (const [k, p] of [['07', [-2.5, -17.5]], ['08', [1.5, -17.0]], ['09', [2.0, -21.0]], ['10', [-1.5, -21.5]]]) add(`grass.gearling-${k}`, g(p[0], p[1]), 0, ['walk'], `in the long grass, where Gearling ${k} hides`);
    add('grass.far-side', g(0, -27.0), 180, ['walk'], 'the long grass\'s far side');
    // the bakery, its trellis and roof
    add('bakery.yard-gate', [-17.2, 0.03, 0], -90, ['walk'], 'the yard\'s gate');
    add('bakery.door-out', [-20.35, 0.15, 0.35], -90, ['walk'], 'outside the bakery\'s door, on its step, facing it (the door faces the roost)');
    add('bakery.inside', [-22.84, 0.15, 0.35], -90, ['walk'], 'inside the bakery (walked into), past the door\'s swing');
    add('bakery.oven-front', [-26.8, 0.15, 2.6], -90, ['walk'], 'in front of the cold oven, on the back wall');
    add('bakery.trellis-foot', [-20.79 + 0.42, 0.03, -2.6], -90, ['walk'], 'the trellis\'s foot in the yard');
    add('bakery.roof', [-21.25, 3.611, -2.6], -90, ['climb'], 'the stone top, up the trellis');
    add('bakery.trellis-top', [-21.255, 3.611, -2.6], 90, ['walk'], 'on the stone top at the trellis, facing the edge to climb down');
    add('bakery.gearling-04', [-21.535, 3.611, -1.75], 90, ['walk'], 'where Gearling 04 waits on the roof');
    add('bakery.gearling-05', [-21.335, 3.611, -3.4], 90, ['walk'], 'where Gearling 05 waits on the roof');
    add('bakery.plum', [-19.6, 0.03, 3.95], 90, [], 'where Plum stands, by her bread window in the yard, facing the yard and the roost', { who: 'plum' });
    add('bakery.shop-front', [-18.2, 0.03, 3.95], -90, ['walk'], 'in front of the bakery\'s bread window, before Plum');
    // walls and gates
    add('gate.south', [0, 0, 20.3], 0, ['walk'], 'the south gate');
    add('gate.west', [-38.3, 0, 9.5], -90, ['walk'], 'the west gate, toward the square');
    // the square, Bea's scale, the well, the clock tower, the map room
    add('square.middle', [-64, 0, 12], 180, ['walk', 'run'], 'the middle of the square');
    add('square.bea', BEA.spot, -135, [], 'where Bea stands, at her scale', { who: 'bea' });
    add('square.scale-front', [-64, 0, 5.2], 180, ['walk'], 'in front of Bea\'s scale');
    add('square.well', [-56, 0, 18.6], 180, ['walk'], 'beside the well');
    add('tower.door', [TOWER.c[0] + TOWER.w / 2 + 1.2, 0, TOWER.c[1]], -90, ['walk'], 'in front of the clock tower\'s shut door');
    add('tower.orin', [TOWER.c[0] + TOWER.w / 2 + 1.8, 0, TOWER.c[1] + 2.2], 90, [], 'where Orin stands, by the tower and his cart of bells', { who: 'orin' });
    add('maproom.door', [MAPROOM.c[0], 0, MAPROOM.c[1] - MAPROOM.d / 2 - 1.2], 0, ['walk'], 'in front of the map room\'s shut door');
    // the houses' doors (shut)
    for (const H of HOUSES) { const d = houseDoor(H); add(`${H.id}.door`, g(d.front[0], d.front[2]), d.yaw, ['walk'], `in front of ${H.id}'s shut door`); }
    // the windmill's hill
    add('hill.path', g(-73.2, -29.6), -45, ['walk'], 'halfway up the hill\'s path');
    add('mill.door', [MILL.c[0], HILL.h, MILL.c[1] + MILL.r0 + 1.2], 180, ['walk'], 'in front of the windmill\'s shut door, on the hilltop');
    add('mill.scaffold-foot', g(MILL.scaffold.x0 - 1.4, MILL.c[1]), 90, ['walk'], 'beside Mara\'s scaffold');
    add('mill.mara', [(MILL.scaffold.x0 + MILL.scaffold.x1) / 2, HILL.h + MILL.scaffold.decks[1], MILL.c[1]], 90, [], 'where Mara works, on the scaffold\'s upper deck', { who: 'mara' });
    add('mill.wheel-view', g(MILL.c[0] + 8.5, MILL.c[1] + 4.0), -90, ['walk'], 'beside the water wheel');
    add('mill.spring-view', g(MILL.c[0] + 1.0, MILL.c[1] - 8.5), 90, ['walk'], 'below the spring\'s mound');
    // The meadow bends toward the waterfall rim at (-29.81, -74.26); stand on the dry bank.
    add('water.channel-side', g(-41, -60), 180, ['walk'], 'on the south bank, looking across the meadow reach');
    add('water.fall-rim', g(-31, -69), 167, ['walk'], 'on the bank above the waterfall lip');
    // the west rim and the south-east
    add('bridge.footing-front', g(-112.6, 1.6), -90, ['walk'], 'in front of the bridge\'s stone footing (the bridge is a later copy)');
    add('orchard', g(9, 30.2), 0, ['walk'], 'in the orchard');
    add('old-tree', g(17.5, -27), 90, ['walk'], 'by the bench at the rim');
    // Only turf and yard destinations follow the terrain. Raised walkable targets such as the
    // crates, bakery roof, market paving and dock deck keep their own local marker elevations.
    for (const [name, y] of Object.entries(built?.collision?.islandTiers?.[built.tier ?? 'high']?.spotFloors ?? {})) {
        if (/^(grass\.|gate\.|hill\.|water\.|house\.|mill\.(wheel-view|spring-view)|bridge\.|orchard$|old-tree$|roost\.|way\.bank-foot$)/.test(name)) S[name].pos[1] = y;
    }
    return S;
}
