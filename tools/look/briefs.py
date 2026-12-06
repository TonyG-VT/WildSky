#!/usr/bin/env python3
"""Writes the picture briefs for look checkpoint 1 (style frames and cast) as plain text files.

  briefs.py OUT_DIR

Each brief is what the image model gets, word for word. The shared blocks below hold the look in the plan's
own words, so every picture is asked for the same way. Characters that already have original design pictures
(the boy, Rafi, Tassel, the ten Gearlings) are never described from the 3D models: their originals are attached
as reference pictures by the job that runs the brief (see jobs.json, written beside the briefs).
"""
import json
import os
import sys

LOOK = (
    "THE LOOK. Aetherwild is a 3D adventure game for first graders. Its look is a naturalistic world (real light, "
    "stone, brass, wool, wood, clouds) with storybook-shaped characters: large heads, big expressive eyes, simple "
    "rounded forms, clear silhouettes. The finish is that of a polished 3D animated feature film: physically "
    "believable light, soft natural shadows, big calm shapes and restrained surface detail. Materials are matte or "
    "satin and look hand-made and a little worn: knitted wool, woven cloth, waxed canvas, leather, weathered oak, "
    "lichened stone, aged satin brass. NOT ALLOWED anywhere: mushy or melted faces, busy noise detail or clutter, "
    "plastic or glossy toy sheen, goggles or glasses, glowing magic sparkles, lens flare, any writing or numbers "
    "(unless this brief asks for them), logos, watermark, border or frame."
)

EYES = (
    "EYES. Every person has real, deep eyes exactly like the reference children: round eyeballs set into the "
    "sockets, a coloured iris, a dark pupil, a small wet highlight, and upper and lower eyelids with thickness. "
    "Never flat, painted-on or sticker eyes."
)

SHEET = (
    "THE PICTURE. One full-body character design picture, portrait format 2:3, in exactly the same style, rendering "
    "and finish as the attached reference pictures of the two children (same kind of face, same eye style, same "
    "materials, same soft even studio light from the front). The background is perfectly plain flat light grey "
    "(#DCDCDC) right up to the silhouette: no floor, no horizon, no gradient, no cast shadow. Front view, camera "
    "level with the chest, long lens (almost no perspective). The character stands straight and relaxed, feet "
    "about hip-width apart and flat on the ground, arms hanging a little away from the body, hands open and "
    "relaxed with five natural, gently curled fingers each. The whole figure is in frame, from the very top of "
    "the head, hair or hat down to the soles, with a clear margin all round. One character only. Not photoreal, "
    "not anime, not flat 2D."
)

ADULT = (
    "PROPORTIONS. This is an adult of the same storybook world as the reference children. The children are "
    "about four heads tall. This adult is about five heads tall: taller than the children, with longer legs, but "
    "drawn with the same charm: the same large expressive eyes, soft simplified features, rosy cheeks, slightly "
    "large hands and feet, and only a few clean, simple wrinkles if the person is old. The face is as stylised as "
    "the children's faces, never a realistic human face."
)

CHILD = (
    "PROPORTIONS. Exactly the same body, height, proportions and pose as the boy in reference 1 (about four "
    "heads tall, a child of about eight)."
)

PEOPLE = {
    "gale": {
        "kind": "adult",
        "text": (
            "WHO. A sky-ferry captain: a woman of about sixty, tall and broad-shouldered, steady as a mast. "
            "Weathered warm-tan skin with wind-reddened cheeks and deep smile lines, bright grey-green eyes, strong "
            "grey brows, and a long, thick silver-grey braid lying over her left shoulder. A warm, wry closed-mouth "
            "smile. CLOTHES. A soft dark-navy wool captain's cap with a short brown leather peak and one small plain "
            "brass badge shaped like a triangular sail. A long sea-green waxed-wool greatcoat reaching mid-calf, worn "
            "open, with a wide turned-up collar and two rows of plain brass buttons, faded pale along the seams. Under "
            "it a thick cream cable-knit fisherman's sweater. A madder-red cotton neckerchief knotted at the throat. "
            "Dark brown wool trousers tucked into tall, well-worn brown leather boots with turned-down cuffs. A wide "
            "brown leather belt with a brass buckle; a short coil of rope hangs from it at her right hip and a folded "
            "brass spyglass is tucked through it at her left hip. Big, strong, bare hands. SILHOUETTE. A tall "
            "rectangle: long coat, cap and braid."
        ),
    },
    "mara": {
        "kind": "adult",
        "text": (
            "WHO. The town's engineer: a woman of about thirty-five, medium height, with strong arms and shoulders "
            "and an easy, confident stance. Deep brown skin, dark brown eyes, a wide friendly closed-mouth smile. "
            "Black coily hair gathered into a high round bun, wrapped with a rust-red cotton headscarf tied in a small "
            "knot at the front. A carpenter's pencil is tucked behind her right ear. CLOTHES. A cream linen work shirt "
            "with the sleeves rolled above the elbows and the collar open. A heavy tan leather tool belt slung low on "
            "the hips, with leather pouches and loops holding a wooden mallet, a brass spanner and a folded wooden "
            "rule, and a neat coil of cream cord hanging from a brass hook at her left hip. Dark teal canvas work "
            "trousers with rust-orange stitched knee patches and the cuffs rolled over sturdy brown leather work "
            "boots. A plain brown leather cuff on each wrist. Bare hands with a smudge of grease on one forearm. "
            "SILHOUETTE. A high bun, square shoulders and a wide tool belt."
        ),
    },
    "plum": {
        "kind": "adult",
        "text": (
            "WHO. A village baker: a man of about forty-five, short and very round, soft as a bread roll, with a "
            "round belly, round cheeks and thick forearms. Fair, rosy skin with a light dusting of flour on his "
            "cheeks and forearms. Warm hazel eyes under soft brown brows, a neat chestnut-brown moustache, and short "
            "curly chestnut hair showing under a soft, floppy cream linen baker's cap. A gentle, slightly worried "
            "closed-mouth smile. CLOTHES. A cream linen shirt with the sleeves rolled to the elbows. A long bib apron "
            "in cream cloth with thin madder-red stripes, tied at the waist, with a faint floury handprint on it; a "
            "wooden rolling pin stands in its front pocket and a folded oven cloth lies over his left shoulder. Soft "
            "brown wool trousers and sturdy brown leather clogs. Bare hands. SILHOUETTE. A circle: the roundest "
            "person in town."
        ),
    },
    "orin": {
        "kind": "adult",
        "text": (
            "WHO. A clockmaker: a man of about seventy, tall, thin and a little stooped, with long limbs and long, "
            "careful fingers. Warm brown skin with fine wrinkles, kind dark brown eyes under bushy white eyebrows, a "
            "neat pointed white beard, and wispy white hair standing up in soft tufts round a bald crown. A small, "
            "thoughtful closed-mouth smile. Nothing on his face: no glasses, no monocle, no goggles. CLOTHES. A long, "
            "slim walnut-brown wool waistcoat reaching to mid-thigh, with a row of small brass buttons and several "
            "little pockets. A soft grey-blue linen shirt with full sleeves held above the elbows by brass sleeve "
            "garters. A dusty-rose cravat. Narrow charcoal-grey wool trousers and soft brown leather shoes. A brass "
            "pocket watch on a chain across the waistcoat. A small brass magnifying loupe hangs on a ribbon and rests "
            "on his chest. Tucked through his belt at his left hip is one big, plain brass clock-winding key as long "
            "as his forearm, with a simple oval ring for a handle. SILHOUETTE. A tall, narrow line, like a clock hand."
        ),
    },
    "bea": {
        "kind": "adult",
        "text": (
            "WHO. A market keeper: a woman of about fifty, short and sturdy, with strong shoulders and capable hands. "
            "Golden-tan skin, East Asian features, dark eyes with smile lines, and black hair streaked with grey in a "
            "low bun. A bright, no-nonsense closed-mouth smile. CLOTHES. A wide, flat-brimmed straw sun hat with a "
            "plain indigo ribbon. A deep indigo-blue wool jacket with wooden toggles, the sleeves pushed up to the "
            "elbows. Over it a long moss-green canvas apron with two big front pockets. A calf-length warm-grey wool "
            "skirt, cream knitted stockings and sturdy brown leather clogs. A small brass hand balance (two little "
            "pans folded together on fine chains) hangs from her belt at her right hip. Bare hands. SILHOUETTE. A "
            "bell: the wide hat brim above and the skirt and apron below."
        ),
    },
    "trader": {
        "kind": "adult",
        "text": (
            "WHO. A travelling trader: a wiry man of about thirty with warm brown skin, a short black beard, dark "
            "eyes and a cheerful closed-mouth grin. CLOTHES. A wide-brimmed, sun-faded olive felt hat. A rust-brown "
            "wool poncho over a cream shirt, moss-green trousers and tall, dusty brown leather boots. On his back a "
            "tall wooden pack frame carrying three small wooden crates stacked one above another and a rolled cream "
            "blanket on top, all tied with rope; the load rises above his head. Bare hands; his arms hang relaxed at his "
            "sides. SILHOUETTE. Top-heavy: the "
            "tall pack above a small wiry figure."
        ),
    },
    "passenger-elder": {
        "kind": "adult",
        "text": (
            "WHO. A ferry passenger: an old woman of about seventy-five, very small and round, with pale skin, a rosy "
            "nose, twinkling blue eyes and white hair in a neat bun on top of her head. A sweet closed-mouth smile. "
            "CLOTHES. A big heather-grey knitted wool shawl with a cream fringe, wrapped round her shoulders and "
            "pinned with a plain brass pin, over a long slate-blue wool dress that reaches her ankles; small brown "
            "leather boots. A round wicker basket of cream and rust-coloured balls of wool hangs on her left forearm "
            "and a small patterned carpet bag stands on the ground beside her right foot. SILHOUETTE. A small, soft "
            "triangle. She is noticeably shorter than the other adults: about four and a half heads tall."
        ),
    },
    "passenger-youth": {
        "kind": "adult",
        "text": (
            "WHO. A ferry passenger: a tall, gangly teenage boy of about sixteen with dark brown skin, bright dark "
            "eyes, a shy closed-mouth smile and short black twisted curls. CLOTHES. A moss-green hooded canvas "
            "anorak with a big front pocket, a cream scarf, sand-coloured trousers rolled at the ankles and scuffed "
            "brown leather boots that look a size too big. A long rolled bundle of cream sailcloth tied with rope is "
            "slung across his back on a leather strap, its two ends showing above his right shoulder and below his "
            "left hip. Bare hands. SILHOUETTE. Tall, thin and loose-limbed, with the diagonal roll across his back. "
            "He is a little slimmer and shorter than a full-grown adult: about five heads tall."
        ),
    },
}

# The three new Skywright looks: the boy in reference 1 is look A. Same body, pose, outfit design and gear;
# each has its own face, hair, skin tone and colours.
LOOKS = {
    "skywright-b": (
        "WHO. A girl of about eight. Deep brown skin, big dark brown eyes, a bright, bold closed-mouth smile with "
        "dimples, and black coily hair in two high round puffs, each tied with a small cream cloth band. "
        "COLOURS. Her hooded wool jacket is coral red (a warm madder red), with the same brown leather toggle loops, "
        "brass toggles and cream patterned sleeve lining. Her long fringed scarf is striped teal, cream and mustard. "
        "Her cargo trousers are slate blue with cream stitched knee patches and cream rolled cuffs."
    ),
    "skywright-c": (
        "WHO. A girl of about eight. Light golden-tan skin, East Asian features, big dark eyes, a calm, curious "
        "closed-mouth smile, and straight, glossy black hair cut in a chin-length bob with a blunt fringe, one side "
        "tucked behind her ear. COLOURS. Her hooded wool jacket is moss green, with the same brown leather toggle "
        "loops, brass toggles and cream patterned sleeve lining. Her long fringed scarf is striped cream, rose pink "
        "and rust-orange. Her cargo trousers are warm stone grey with moss-green stitched knee patches and cream "
        "rolled cuffs."
    ),
    "skywright-d": (
        "WHO. A boy of about eight. Medium brown skin, South Asian features, big warm dark-brown eyes with long "
        "lashes, thick brows, a friendly lopsided closed-mouth smile, and thick, wavy black hair, short at the "
        "sides and longer on top, swept to one side. COLOURS. His hooded wool jacket is saffron yellow (a warm, "
        "soft golden yellow), with the same brown leather toggle loops, brass toggles and cream patterned sleeve "
        "lining. His long fringed scarf is striped indigo blue, cream and rust-orange. His cargo trousers are "
        "chestnut brown with indigo-blue stitched knee patches and cream rolled cuffs."
    ),
}

LOOK_SHARED = (
    "THE PICTURE. Make a new character design picture that matches reference 1 (the boy) exactly in everything "
    "except what this brief changes: the same portrait 2:3 format, the same plain flat light-grey background, the "
    "same front view, pose, body, height and proportions, the same soft even studio light, the same style and "
    "finish, and the same outfit design piece for piece: a textured wool jacket with a hood, three brown leather "
    "toggle loops with brass toggles and sleeves rolled to the elbow showing a cream patterned lining; a long "
    "woven fringed scarf wrapped once round the neck with one long end hanging down the front to the thigh; brown "
    "leather fingerless gloves; a brown leather satchel at the right hip on a strap across the chest; a brown belt "
    "with a brass buckle and a brass ring-shaped hook tool hanging at the left hip; cargo trousers with one cargo "
    "pocket, stitched knee patches and cream rolled cuffs; cream knitted socks; brown leather lace-up boots with "
    "chunky soles. Five fingers on each hand. This is a different child: a different face, hair and skin tone, and "
    "different colours for the jacket, scarf and trousers, as described next. One character only."
)


def person_brief(key):
    p = PEOPLE[key]
    return "\n\n".join([
        SHEET, LOOK, EYES, ADULT, p["text"],
        "REFERENCES. Reference 1 and reference 2 are the two children already designed for this game. Use them "
        "only for the style, finish, light, background and eye style. Do not copy their faces, hair or clothes.",
    ])


def look_brief(key):
    return "\n\n".join([
        LOOK_SHARED, LOOKS[key], LOOK, EYES,
        "REFERENCES. Reference 1 is the boy this picture must match in style, pose, body and outfit design. "
        "Reference 2 is another child from the same game, for style only.",
    ])


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    jobs = {}
    for key in PEOPLE:
        with open(os.path.join(out, f"{key}.txt"), "w") as f:
            f.write(person_brief(key) + "\n")
        jobs[key] = {"brief": f"{key}.txt", "refs": ["boy-front-ref.png", "rafi-front-ref.png"]}
    for key in LOOKS:
        with open(os.path.join(out, f"{key}.txt"), "w") as f:
            f.write(look_brief(key) + "\n")
        jobs[key] = {"brief": f"{key}.txt", "refs": ["boy-front-ref.png", "rafi-front-ref.png"]}
    with open(os.path.join(out, "jobs.json"), "w") as f:
        json.dump(jobs, f, indent=1)
    print("wrote", len(jobs), "briefs to", out)


if __name__ == "__main__":
    main()
