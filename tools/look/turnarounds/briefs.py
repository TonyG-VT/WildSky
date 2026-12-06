#!/usr/bin/env python3
"""Write the picture briefs for the turnaround sheets and close-ups (look checkpoint 1, job 9b).

  python3 tools/look/turnarounds/briefs.py OUT_DIR

One plain-text brief per picture, named PIECE.KIND.txt. Each brief says which reference picture is which;
the caller attaches them in that order (Gemini's image tool takes at most three). The look is the plan's:
"a naturalistic world (real light, stone, brass, wool, clouds) with storybook-shaped characters", and its
banned list: "mushy faces, noise detail, plastic sheen, goggles on everyone".

Nothing here names anyone the story room has not named, and nothing here redraws the first Skywright look
(the boy): his passed sheets are used as they are, only as the pattern the other looks follow.
"""
import os
import sys

STYLE = (
    "Style: the same polished 3D animated-feature look as the references: a storybook-shaped character, "
    "tangible materials (wool, woven fabric, leather, brass), a crisp expressive face with real, deep eyes "
    "(eyeballs with an iris and a pupil, upper and lower lids, eyebrows), a clean readable silhouette and "
    "restrained surface detail. No mushy faces, no noisy fake detail, no plastic sheen, no goggles or glasses. "
    "Not photoreal, not anime, not flat 2D."
)
PLATE = (
    "Background: one perfectly uniform light grey, #DCDCDC, right up to the silhouette: no gradient, vignette, "
    "floor, horizon, halo or cast shadow. Soft even studio light from the front. No text, letters, numbers, "
    "labels, arrows, colour swatches, grid lines, frames or watermark anywhere."
)

# The outfit all four Skywright looks share, piece for piece (the boy's passed sheet is the pattern).
OUTFIT = (
    "a textured wool jacket with a hood, closed with three brown leather toggle loops and brass toggles, its "
    "sleeves rolled to the elbow showing a patterned cream lining; a long woven fringed scarf wrapped once round "
    "the neck with one long end hanging down the front on {their} right side (picture-left in the front view) to "
    "the thigh; brown leather fingerless gloves; a brown leather satchel with a brass buckle at {their} right hip, "
    "on a brown strap with a brass buckle that crosses the chest from {their} left shoulder; a brown belt with a "
    "brass buckle, and a brass ring-shaped tool hanging from a clip at {their} left hip; cargo trousers with one "
    "cargo pocket on {their} left leg, stitched knee patches and cream rolled cuffs; cream knitted socks; brown "
    "leather lace-up boots with chunky soles and brass eyelets"
)

LOOKS = {
    "look-2": {
        "who": "a girl of about eight",
        "they": "she", "their": "her", "them": "her",
        "head": ("deep brown skin, dark brown eyes, soft round cheeks, a small friendly closed-mouth smile; black "
                 "coily hair parted in the middle and combed back smooth in neat rows from the forehead into two "
                 "high round puffs, one on each side of the top of the head, each tied with a cream fabric band"),
        "hair_notes": ("In the side views show how far each puff stands out from the head and where it sits. In "
                       "the back view show the back of the head with the middle parting running down it, the neat "
                       "rows of hair going up into each puff, both puffs and both cream bands from behind, and "
                       "the neat hairline at the nape"),
        "colours": ("coral-red jacket with a cream lining patterned in coral; scarf in bands of teal, cream and "
                    "mustard with a mixed fringe; slate-blue trousers with cream knee patches"),
    },
    "look-3": {
        "who": "a girl of about eight",
        "they": "she", "their": "her", "them": "her",
        "head": ("light golden-tan skin, dark brown eyes, rosy cheeks, a small friendly closed-mouth smile; "
                 "straight glossy black hair cut in a chin-length bob with a straight fringe across the forehead, "
                 "the ears covered"),
        "hair_notes": ("In the side views show the bob's straight lower edge at chin height, a little longer "
                       "toward the front, and how the fringe meets the sides. In the back view show the bob from "
                       "behind: smooth straight hair falling from the crown to one clean straight edge at the "
                       "nape, above the scarf and hood"),
        "colours": ("moss-green jacket with a cream lining patterned in moss green; scarf in bands of rose, cream "
                    "and mustard with a rust fringe; stone-grey trousers with moss-green knee patches"),
    },
    "look-4": {
        "who": "a boy of about eight",
        "they": "he", "their": "his", "them": "him",
        "head": ("medium brown skin, dark brown eyes, thick dark eyebrows, a small friendly closed-mouth smile; "
                 "thick wavy black hair, short at the sides and back, longer on top and swept up and across to "
                 "his right (picture-left in the front view) in loose waves, the ears showing"),
        "hair_notes": ("In the side views show the height of the wavy top, the short sides and the ear. In the "
                       "back view show the back of the head: short neat hair at the nape rising to the longer "
                       "wavy hair on the crown, with the swirl of the crown showing where the waves start"),
        "colours": ("saffron-yellow jacket with a cream lining patterned in saffron; scarf in bands of indigo, "
                    "cream and rust-orange with a mixed fringe; chestnut-brown trousers with indigo knee patches"),
    },
    "look-5": {
        "who": "a girl of about eight",
        "they": "she", "their": "her", "them": "her",
        "head": ("fair skin with light freckles across the nose and rosy cheeks, big blue-grey eyes, a cheerful "
                 "closed-mouth smile; light golden-blonde hair with a soft parting just off the middle and a soft "
                 "side-swept fringe framing the forehead, drawn back behind the ears (the ears showing) into two "
                 "long three-strand braids, one on each side, that hang forward over the shoulders down the front "
                 "of the chest to about the middle of the chest, each tied at the end with a small cream cloth band"),
        "hair_notes": ("In the side views show where the braid starts, just below and behind the ear, and how it "
                       "hangs forward over the shoulder and down the front of the chest, with its cream band at "
                       "the end. In the back view show the back of the head: a straight parting running down the "
                       "middle of the back of the head, the hair on each side drawn smoothly into a braid that "
                       "starts just behind each ear and goes forward over the shoulder (so from behind only the "
                       "start of each braid shows), and the neat hairline at the nape above the hood"),
        "colours": ("plum-purple jacket with a cream lining patterned in plum; scarf in bands of mustard, cream and "
                    "sky blue with a mustard and cream fringe; deep navy trousers with plum knee patches"),
    },
}

VIEWS = {
    "front": ("the FRONT view: {they} faces the viewer squarely", "front"),
    "left": ("{their} LEFT side in exact profile: {they} faces picture-left, one eye visible, the near arm is "
             "{their} left arm, the brass ring tool and the cargo pocket are on the near side, the satchel is "
             "hidden behind the body", "left side"),
    "back": ("the BACK view: seen squarely from behind, no face visible; the satchel strap runs from {their} left "
             "shoulder (picture-left from behind) down to the satchel at {their} right hip (picture-right from "
             "behind); the hood lies flat on the upper back", "back"),
    "right": ("{their} RIGHT side in exact profile: {they} faces picture-right, one eye visible, the near arm is "
              "{their} right arm, the satchel hangs on the near side at the hip, the long scarf end hangs on the "
              "near side of the chest, the brass ring tool is hidden behind the body", "right side"),
}


def look_sheet(key):
    L = LOOKS[key]
    f = lambda s: s.format(**L)  # noqa: E731
    return f"""A character turnaround sheet for a 3D animated game for young children. It is the modelling reference for this character, so the four views must agree with each other exactly.

Reference 1 is the finished, approved turnaround sheet of another child character from the same game (a boy in a sky-blue jacket). It is the pattern: copy its layout, camera, pose, body proportions, and every piece of clothing and gear, exactly.
Reference 2 is the design picture of the character to draw: {L['who']}. {L['they'].capitalize()} wears the same outfit as the boy, piece for piece, in {L['their']} own colours, and has {L['their']} own head.

Draw {L['them']} four times, standing, side by side on one wide picture, left to right exactly as in reference 1:
1. front view;
2. {L['their']} left side in exact profile, facing picture-left;
3. back view, no face visible;
4. {L['their']} right side in exact profile, facing picture-right.

Body and pose, the same in all four views and the same as reference 1: a child's body about four heads tall, the same height in every view with the feet on one shared ground line and the top of the head on one shared line; a relaxed A-pose, standing straight, feet hip-width apart and pointing forward, arms straight and held out about 45 degrees from the sides, hands open with five separate fingers; drawn with no perspective, the camera level.

The outfit, the same pieces in the same places as reference 1: {f(OUTFIT)}.
{L['their'].capitalize()} colours, as in reference 2: {L['colours']}. The gloves, satchel, belt, boots, socks and cuffs keep the same browns, brass and cream as reference 1.

{L['their'].capitalize()} head, exactly as in reference 2 (the same child, recognisably the same face): {L['head']}. {L['hair_notes']}.

{PLATE}

{STYLE}
"""


VIEW_FIXES = {
    ("look-2", "right"): "There is no cargo pocket on her right leg: the one cargo pocket is on her left leg, out of sight in this view.",
    ("look-5", "right"): "There is no cargo pocket on her right leg: the one cargo pocket is on her left leg, out of sight in this view. Her near braid hangs forward over her right shoulder and down the front of her chest, in front of the scarf's long end.",
}


def look_view(key, view):
    """One large view. References: 1 the look's design picture (its front view), 2 a small draft of this exact
    view (cut from the look's own one-picture sheet), 3 the same view of the boy from his passed sheet."""
    L = LOOKS[key]
    f = lambda s: s.format(**L)  # noqa: E731
    desc, short = VIEWS[view]
    fix = VIEW_FIXES.get((key, view), "")
    return f"""One full-body view of a character for a 3D animated game for young children: {f(desc)}. It is one of the four views of this character's modelling reference, so it must agree with the other views exactly.

Reference 1 is the character's design picture: {L['who']}, seen from the front. It fixes who {L['they']} is: the face, hair, skin, colours and materials, the body proportions and the pose.
Reference 2 is a small draft of exactly the view to draw now ({short}). Keep its pose, shapes and colours; draw the same view large, crisp and finished.
Reference 3 is the same view of another child from the same game, a boy who wears the same outfit in other colours, from his finished, approved turnaround sheet. Use it for how each piece of clothing and gear is built and where it sits when seen from this side. Do not copy his head, colours or arm position.

Draw {L['them']} once, alone, full body from the top of the hair to the soles of the boots, upright and centred, filling the height of a tall picture with a small even margin above and below: {f(desc)}.

Body and pose: the same child's body as reference 1, about four heads tall, standing straight, feet hip-width apart and pointing forward, arms straight and held a little out from the sides at the same angle as in reference 1, hands relaxed and open with five separate fingers, thumb included; drawn with no perspective, the camera level at chest height.

The outfit: {f(OUTFIT)}.
{L['their'].capitalize()} colours: {L['colours']}. The gloves, satchel, belt, boots, socks and cuffs are the same browns, brass and cream as in reference 1.
{fix}

{L['their'].capitalize()} head, the same child as in reference 1: {L['head']}. {L['hair_notes']}.

{PLATE}

{STYLE}
"""


def head_sheet(key):
    """Head close-ups: front, left profile, back. References: 1 the design picture, 2 the look's small sheet."""
    L = LOOKS[key]
    return f"""Head close-ups of one character for a 3D animated game for young children. They are the modelling reference for this character's head, face and hair, so the three views must agree with each other exactly.

Reference 1 is the character's design picture: {L['who']}. Reference 2 is {L['their']} turnaround sheet at small size. Keep exactly this child: the same face, the same hair, the same skin and eye colour.

Draw {L['their']} head three times, side by side on one wide picture, at exactly the same size and on the same level (the eyes on one line, the chin on one line), each from the top of the hair down to the scarf and hood at the shoulders, with clear space between the views:
1. FRONT: the face seen straight on, the eyes open and looking at the viewer, a calm relaxed face with the mouth closed in the faintest smile;
2. LEFT SIDE: {L['their']} left side in exact profile, facing picture-left: the line of the forehead, nose, lips and chin, the eye seen from the side, the ear, and the hair from the side;
3. BACK: the head seen squarely from behind, no face: the hair from behind, the nape of the neck and the top of the scarf and hood.

{L['their'].capitalize()} head: {L['head']}. {L['hair_notes']}.

The eyes are real, deep eyes: a round eyeball set in a socket, a dark brown iris with a darker rim, a black pupil and one small highlight, upper and lower lids with a visible lid crease and short dark lashes, and eyebrows made of fine hairs. No painted-on or flat eyes.

Drawn with no perspective, the camera level with the eyes. {PLATE}

{STYLE}
"""


RAFI_LOOK = (
    "a boy of seven, short and sturdy: warm tan skin, big brown eyes, thick dark eyebrows, freckles across the "
    "nose and cheeks, a wide friendly smile; dark brown curly hair, loose curls sticking out all round under a "
    "mustard-yellow knitted bobble hat with a big pom-pom on top; a rust-orange knitted sweater with a cream "
    "collar showing at the neck and cream ribbed cuffs, the sleeves pushed up to the elbow; faded blue denim "
    "overalls with brass buttons on the bib straps and a bib pocket; a brass whistle hanging on a cord round his "
    "neck; at his right hip a brown leather holster and a grey cloth pocket holding a wide bristle brush; at his "
    "left hip a grey cloth pocket holding sticks of chalk (two white, one orange) and a small brass cylinder "
    "lantern hanging from a clip; a tan stitched patch on his right knee, and a brown patch over a smaller grey "
    "patch on his left knee; the trouser legs rolled up to show a grey lining; brown leather lace-up boots with "
    "chunky soles"
)


def rafi_sheet():
    return f"""A character turnaround sheet for a 3D animated game for young children. It is the modelling reference for this character, so the four views must agree with each other exactly.

Reference 1 is the original front design picture of the character: Rafi, a boy of seven. Keep him identical to it: the same face, hair, hat, clothes, things he carries, colours and materials.
Reference 2 is his original concept picture, which shows him from a three-quarter view at a chalk board; use it for his proportions and the things at his hips.
Reference 3 is the finished turnaround sheet of another child from the same game. Copy only its layout, camera and pose (four views in a row on plain grey), not its character.

Draw Rafi four times, standing, side by side on one wide picture, left to right:
1. front view;
2. his left side in exact profile, facing picture-left;
3. back view, no face visible;
4. his right side in exact profile, facing picture-right.

The same in all four views: the same height with the feet on one shared ground line and the top of the pom-pom on one shared line; a relaxed A-pose, standing straight, feet hip-width apart and pointing forward, arms straight and held out about 45 degrees from the sides, hands open with five separate fingers (bare hands); drawn with no perspective, the camera level.

Rafi, as in reference 1: {RAFI_LOOK}.

In the left-side view the chalk pocket and the brass lantern are on the near side. In the right-side view the brush in its holster is on the near side. In the back view show the back of the bobble hat with the curls coming out under it all round and down to the collar, the crossed overall straps and their brass buckles on his back, the two back pockets of the overalls, and the backs of both hip pockets and the lantern.

{PLATE}

{STYLE}
"""


RAFI_VIEWS = {
    "left": ("his LEFT side in exact profile: he faces picture-left, one eye visible, the near arm is his left arm; "
             "the grey chalk pocket and the small brass lantern on its clip hang at the near hip, in front of and "
             "behind the hand so both can be seen; the whistle hangs on its cord at the chest; the brush is out of "
             "sight on the far side", "left side"),
    "back": ("the BACK view: seen squarely from behind, no face; the back of the bobble hat with the curls coming "
             "out under it all round and down to the collar; the overall straps crossing on his back with their "
             "brass buckles; the two back pockets of the overalls; the brass lantern at his left hip (picture-left "
             "from behind) and the brush in its holster at his right hip (picture-right from behind)", "back"),
    "right": ("his RIGHT side in exact profile: he faces picture-right, one eye visible, the near arm is his right "
              "arm; the brush in its leather holster and grey pocket hangs at the near hip; the whistle hangs on its "
              "cord at the chest; the chalk pocket and lantern are out of sight on the far side", "right side"),
}


def rafi_view(view):
    """One large view. References: 1 Rafi's original front design picture, 2 a small draft of this exact view."""
    desc, short = RAFI_VIEWS[view]
    return f"""One full-body view of a character for a 3D animated game for young children: {desc}. It is one of the four views of this character's modelling reference, so it must agree with the other views exactly.

Reference 1 is the original front design picture of the character: Rafi, a boy of seven. It is his front view, and it fixes everything: his face, hair, hat, clothes, the things he carries, the colours and materials, his body proportions and his pose.
Reference 2 is a small draft of exactly the view to draw now ({short}). Keep its pose and shapes; draw the same view large, crisp and finished, with every detail matching reference 1.

Draw Rafi once, alone, full body from the top of the pom-pom to the soles of the boots, upright and centred, filling the height of a tall picture with a small even margin above and below: {desc}.

Body and pose as in reference 1: a short, sturdy child's body about four heads tall, standing straight, feet hip-width apart and pointing forward, arms straight and held out from the sides at the same angle as in reference 1, bare hands relaxed and open with five separate fingers, thumb included; drawn with no perspective, the camera level at chest height.

Rafi, as in reference 1: {RAFI_LOOK}.
The hat is the one in reference 1: a soft, loosely knitted mustard-yellow hat in a chunky textured stitch, sitting back on the head, with one big fluffy pom-pom.

{PLATE}

{STYLE}
"""


def rafi_head():
    """Head close-ups. References: 1 the original front design picture, 2 the concept picture, 3 his small sheet."""
    return f"""Head close-ups of one character for a 3D animated game for young children. They are the modelling reference for this character's head, face, hair and hat, so the three views must agree with each other exactly.

Reference 1 is the original front design picture of the character: Rafi, a boy of seven. Reference 2 is his original concept picture (a three-quarter view of his face). Reference 3 is his turnaround sheet at small size. Keep exactly this child: the same face, curls, hat, skin and eye colour.

Draw his head three times, side by side on one wide picture, at exactly the same size and on the same level (the eyes on one line, the chin on one line), each from the top of the pom-pom down to the sweater collar and overall straps at the shoulders, with clear space between the views:
1. FRONT: the face seen straight on, the eyes open and looking at the viewer, a calm happy face with the mouth closed in a small smile;
2. LEFT SIDE: his left side in exact profile, facing picture-left: the line of the forehead, nose, lips and chin, the eye seen from the side, the ear among the curls, and the hat from the side;
3. BACK: the head seen squarely from behind, no face: the back of the hat and its pom-pom, the dark curls coming out under the hat all round and down to the collar.

His head: warm tan skin, big brown eyes, thick dark eyebrows, freckles across the nose and cheeks; dark brown curly hair, loose curls sticking out all round under the hat; the hat is the one in reference 1: a soft, slouchy mustard-yellow hat in a chunky cable knit, fat twisted loops of thick yarn all over it, with a thick, soft, rolled edge of the same chunky knit (no flat ribbed band and no neat folded-up cuff), sitting back on the head and leaning a little to his left, with one big shaggy pom-pom of the same yarn on top. Draw this same hat in all three views.

The eyes are real, deep eyes: a round eyeball set in a socket, a warm brown iris with a darker rim, a black pupil and one small highlight, upper and lower lids with a visible lid crease and short dark lashes, and eyebrows made of fine hairs. No painted-on or flat eyes.

Drawn with no perspective, the camera level with the eyes. {PLATE}

{STYLE}
"""


TASSEL_LOOK = (
    "Tassel is a small floating creature the size of an apple: a round bead of polished brass and glass, about as "
    "wide as it is tall, wrapped in a loose knot of thick, soft cream thread that glows faintly from within. The "
    "thread is a few fat, rope-like twisted hanks, each as thick as a finger beside the apple-sized bead; they "
    "wrap round the bead like a turban and tie in one knot low on the front, to one side of the mouth, leaving the "
    "brass face open. On the face are two very big round eyes that take up most of it, each a clear glass dome "
    "set in a thin brass rim, with a warm brown iris, a large black pupil and a bright highlight inside the glass, "
    "and below and between them a small soft smiling mouth. On top of the bead is a small brass cap shaped like "
    "a finial knob; under the bead is a small round brass foot. Low on the back a short brass collar holds the "
    "tassel tail: one bundle of cream threads with a few pale-blue strands among them, three times as long as the "
    "bead is wide"
)
TASSEL_STYLE = (
    "Style: the same polished 3D animated-feature look as reference 1: tangible materials (polished brass with "
    "soft reflections, clear glass, soft wool-like thread with a faint warm glow), crisp, distinct, warmly "
    "expressive eyes, clean readable shapes and restrained surface detail. No noisy fake detail, no plastic "
    "sheen. Not photoreal, not anime, not flat 2D."
)


def tassel_sheet():
    """References: 1 the original concept picture, 2 the 30 cm tail picture (the same design, longer tail),
    3 a first draft of this sheet."""
    return f"""A character turnaround sheet for a 3D animated game for young children. It is the modelling reference for this character, so the views must agree with each other exactly.

Reference 1 is the original concept picture of the character, Tassel. Keep Tassel identical to it: the same brass-and-glass bead, the same fat rope-like twists of cream thread and where they wrap and knot, the same big eyes and small mouth, the same brass cap, collar and foot, the same materials. Ignore its landscape and its dawn light.
Reference 2 is the same character with its tail at the right length: three times as long as the bead is wide.
Reference 3 is a first draft of this sheet. Keep its layout of four views. Fix what it got wrong: its thread is too thin and stringy (make it the fat rope-like twists of reference 1), its tail is too short, its four views are not on one level, and its front view's mouth is open.

{TASSEL_LOOK}.

Draw Tassel four times, side by side on one wide picture, the bead exactly the same size in every view and all four beads on one level line, left to right:
1. FRONT view: the face looks straight at the viewer, both eyes and the mouth seen square on; the tail hangs straight down behind the bead, so only its lower half shows below the bead;
2. LEFT SIDE view in exact profile: Tassel faces picture-left; the near eye is seen from the side as a glass dome standing out from the brass; the brass collar low on the back; the tail streams out level to picture-right at its full length, three bead-widths long;
3. BACK view: seen squarely from behind, no face; the thread twists crossing on the back, the brass collar low in the middle, and the tail hanging straight down from it;
4. TOP view: seen from straight above, the face toward the bottom of the picture; the brass cap in the middle, the thread twists round it, and the tail streaming straight toward the top of the picture at its full length, three bead-widths long.

Drawn with no perspective, as if with a very long lens. The eyes are wide open and look straight ahead; the mouth is closed in a small smile.

{PLATE}

{TASSEL_STYLE}
"""


def tassel_sheet_c():
    """A four-view sheet with one thread path. References: 1 the original concept picture, 2 the finished face
    close-up (the front), 3 the finished back view."""
    return f"""A character turnaround sheet for a 3D animated game for young children. It is the modelling reference for this character, so the four views must agree with each other exactly: they are four photographs of one and the same object, turned a quarter turn each time.

Reference 1 is the original concept picture of the character, Tassel. Reference 2 is the finished close-up of its front. Reference 3 is the finished view of its back. Draw exactly this object: the same brass-and-glass bead, the same fat cream thread, the same eyes, mouth, brass cap, collar and foot, the same materials.

{TASSEL_LOOK}.

The thread has one fixed path, the same in every view:
- a WREATH: fat twists of thread run in a ring round the face, like the frame of a mirror, with one knot at the top of the ring (at the brow, just in front of the brass cap) and one knot at the bottom of the ring (at the chin, just in front of the brass foot);
- a CROSS: behind the wreath, two more fat twists wrap round the back half of the bead and cross each other in an X on the middle of the back; the brass collar and the tail come out just below the crossing.
Polished brass shows between the wreath and the cross on each side of the bead.

Draw Tassel four times, side by side on one wide picture, the bead exactly the same size in every view and all four beads on one level line, left to right:
1. FRONT view, as reference 2: the face square on inside the wreath; the tail hangs straight down behind the bead;
2. LEFT SIDE view in exact profile, facing picture-left: at the front edge, the wreath is seen from the side as one fat upright band of thread with the near glass eye dome standing out in front of it; in the middle, a patch of bare polished brass; at the back edge, the cross is seen from the side as a second band; the brass collar low on the back; the tail hangs down from it;
3. BACK view, as reference 3: the X of the cross on the middle of the back, the wreath's outer edge showing all round as a rim, the collar below the crossing, the tail hanging straight down;
4. TOP view, from straight above, the face toward the bottom of the picture: the brass cap in the middle; the wreath's top knot just below it (toward the face); the wreath running out to both sides; the cross at the top of the picture; the tail hidden under the bead.

Drawn with no perspective, as if with a very long lens. The eyes are wide open and look straight ahead; the mouth is closed in a small smile.

{PLATE}

{TASSEL_STYLE}
"""


TASSEL_VIEWS = {
    "front": ("the FRONT view: the face looks straight at the viewer, both eyes and the mouth seen square on; the "
              "tail hangs straight down behind the bead and runs out of the bottom of the picture", "front"),
    "left": ("the LEFT SIDE view in exact profile: Tassel faces picture-left; the near eye is seen from the side as "
             "a glass dome standing out from the brass; the brass collar is low on the back; the tail streams out "
             "level toward picture-right and runs out of the right edge of the picture", "left side"),
    "back": ("the BACK view: seen squarely from behind, no face; the fat thread twists crossing over the back of "
             "the bead with a little brass showing between them, the brass collar low in the middle, and the tail "
             "hanging straight down from it and running out of the bottom of the picture", "back"),
    "top": ("the TOP view: seen from straight above, the face toward the bottom of the picture; the brass cap in "
            "the middle, the fat thread twists round it, the two glass eye domes just showing at the lower edge of "
            "the bead, and the tail streaming straight up and running out of the top of the picture", "top"),
}


def tassel_view(view):
    """References: 1 the original concept picture, 2 a small draft of this exact view (from Tassel's sheet)."""
    desc, short = TASSEL_VIEWS[view]
    return f"""One view of a character for a 3D animated game for young children: {desc}. It is one of the views of this character's modelling reference, so it must agree with the other views exactly.

Reference 1 is the original concept picture of the character, Tassel. It fixes everything: the brass-and-glass bead, the fat rope-like twists of cream thread, the big eyes and small mouth, the brass cap, collar and foot, the tail's threads, and every material. Ignore its landscape and its dawn light.
Reference 2 is a small draft of exactly the view to draw now ({short}). Keep its shapes and where each part sits; draw the same view large, crisp and finished.

{TASSEL_LOOK}.

Draw Tassel once, alone: {desc}. The bead is drawn big, so that it fills about two-thirds of the picture's shorter side, with every twist of thread, the eyes, the cap, the collar and the foot crisp and clear; the tail is only partly in the picture. Drawn with no perspective, as if with a very long lens. The eyes are wide open and look straight ahead; the mouth is closed in a small smile.

{PLATE}

{TASSEL_STYLE}
"""


def tassel_full():
    """The whole of Tassel in profile with its tail at full length. References: 1 the concept picture, 2 the
    30 cm tail picture, 3 Tassel's sheet."""
    return f"""One view of a character for a 3D animated game for young children: the whole of Tassel in exact left profile, with its tail at full length. It is the modelling reference for the tail's length.

Reference 1 is the original concept picture of the character, Tassel. Reference 2 is the same character with its tail at the right length. Reference 3 is its turnaround sheet. Keep Tassel exactly as in reference 1.

{TASSEL_LOOK}.

Draw Tassel once on a wide picture, in exact profile facing picture-left, with no perspective. The bead sits near the left edge. The tail streams out perfectly level toward picture-right, as in a steady wind, in one long gently waving bundle that ends in loose thread tips near the right edge. Measure it: the tail, from the brass collar to its tips, is exactly three times as long as the bead is wide. Cream threads with a few pale-blue strands among them.

{PLATE}

{TASSEL_STYLE}
"""


TASSEL_FACE_OPTIONS = {
    "a": ("The face stays exactly as first designed: it has no eyebrows and no cheeks. Only the eyes and the mouth "
          "can move.",
          "the glass eyes wide and bright with larger pupils, and the mouth open in a wide happy smile"),
    "b": ("Add eyebrows made of the same cream thread: above each eye one short, fat twist of the thread lies on the "
          "brass just above the eye's brass rim, clear of the turban wrap, like a soft woolly eyebrow. The face has "
          "no cheeks.",
          "the glass eyes wide and bright with larger pupils, both thread eyebrows lifted high and arched, and the "
          "mouth open in a wide happy smile"),
    "c": ("Add eyebrows and cheeks made of the same cream thread. Eyebrows: above each eye one short, fat twist of "
          "the thread lies on the brass just above the eye's brass rim, clear of the turban wrap, like a soft woolly "
          "eyebrow. Cheeks: beside the mouth, under the outer half of each eye, one small soft round tuft of the "
          "thread lies on the brass like a little woolly cheek.",
          "the glass eyes wide and bright with larger pupils, both thread eyebrows lifted high and arched, both "
          "thread cheeks pushed up against the lower rims of the eyes and glowing a little warmer, and the mouth "
          "open in a wide happy smile"),
}


def tassel_face_option(key):
    """Two faces side by side (calm, delighted) for one answer to 'brows and cheeks?'. Reference: 1 the face
    close-up as first designed."""
    add, happy = TASSEL_FACE_OPTIONS[key]
    return f"""Two close-ups of the face of a character for a 3D animated game for young children, to show how the face moves. Reference 1 is the finished close-up of this face (Tassel: a brass-and-glass bead in a knot of cream thread). Keep everything in it exactly: the bead, the fat cream thread twists and their knots, the two big glass eye domes in thin brass rims with warm brown irises, the brass cap and foot, the light and the plain grey background.

{add}

Draw the face twice, side by side on one wide picture, at exactly the same size and on the same level, each seen straight from the front:
LEFT, calm: the eyes open and looking straight ahead, the mouth closed in a small smile, as in reference 1.
RIGHT, delighted: {happy}.

Between the two faces only the parts named above move: the brass bead, the brass rims, the thread wrap, the cap and the foot stay exactly the same.

{PLATE}

{TASSEL_STYLE}
"""


def tassel_face():
    """The face as first drawn, close up. References: 1 the original concept picture, 2 Tassel's sheet."""
    return f"""A close-up of the face of a character for a 3D animated game for young children, seen straight from the front. It is the modelling reference for the character's face.

Reference 1 is the original concept picture of the character, Tassel. Reference 2 is its turnaround sheet. Keep Tassel exactly as in reference 1.

{TASSEL_LOOK}.

Draw the front of the bead large, filling the picture from the brass cap on top to the brass foot below, with the thread twists framing the face and a small margin all round. The face is seen square on, as first designed: two very big round glass eye domes in thin brass rims, each with a warm brown iris, a large black pupil and one bright highlight inside the glass, looking straight at the viewer; a small soft mouth below and between them, closed in a small smile; smooth polished brass everywhere else on the face. The face has no eyebrows, no eyelashes, no nose and no cheek pads.

Drawn with no perspective. {PLATE}

{TASSEL_STYLE}
"""


FERRY_LOOK = (
    "a small, broad wooden sky-ferry, storybook-shaped: a tubby, round-bellied hull of warm weathered planks, "
    "about three times as long as it is wide, with a rounded bow, a stout stem post bound in brass, and a raised "
    "deck at the stern. A solid plank rail runs all round the main deck, waist-high to a child, with a polished "
    "brass cap along its top and brass-bound posts at even steps. One thick mast with brass bands stands on the "
    "middle line just in front of the cabin and carries one big square sail of patched cream canvas (cream cloth "
    "with a few tan and rust patches and visible stitching) hung from one long wooden yard, with rope shrouds and "
    "wooden blocks down to the rails. At the stern a cabin stands under the raised deck; its front wall faces the "
    "main deck and has, from the ferry's right-hand side to its left: a flight of seven wooden steps up to the "
    "raised deck, a round brass porthole, a brass lantern on a bracket, and an arched plank door with a round "
    "brass porthole window and brass strap hinges. The raised deck has its own low rail and carries the ship's "
    "wheel. A brass horn on a wooden post, with a pull chain, stands on the main deck beside the mast on the "
    "ferry's right-hand side. Two rope-handled crates and a coil of rope sit by the mast. Each side wall of the "
    "cabin has one round brass porthole. Below the rail the hull curves in to a wooden keel shod with brass at "
    "the front, with a wooden rudder bound in brass at the stern. It has no balloon, no propeller, no engine, no "
    "wings, no oars, no flags with writing and no figurehead: it sails on the wind like a boat on water"
)
FERRY_STYLE = (
    "Style: the same polished 3D animated-feature look as the references: storybook shapes, tangible materials "
    "(weathered wood, polished brass, rope, stitched canvas), clean readable forms and restrained surface detail. "
    "No noisy fake detail, no plastic sheen. Not photoreal, not flat 2D."
)
FERRY_PLATE = PLATE + " The ferry simply stands in the plain grey with no clouds, sky, water or stand, and nobody on board."


def ferry_hero():
    """The whole ferry from outside. References: 1 the ferry-at-dawn style frame, 2 a first draft of this view."""
    return f"""A design picture of a vehicle for a 3D animated game for young children: the whole sky-ferry seen from outside. It is the modelling reference for the ferry's outside, so every part must be clear and solid.

Reference 1 is the approved-style painting of this ferry's deck at dawn, seen from on board. The new picture shows the same ferry from the outside: keep its wood, brass, rope, canvas and every part that painting shows (the brass-capped rail, the thick mast with brass bands and its big patched sail, the brass horn on its post, the steps, the cabin front with its arched door, porthole and lantern, the raised deck with the wheel).
Reference 2 is a first draft of this view. Keep its hull, rail, cabin, steps and deck just as they are, and fix what it got wrong: the top of the mast is cut off; the sail is too small.

The ferry: {FERRY_LOOK}.

The mast is tall, about as tall above the deck as the hull is long. The yard hangs high on it and the sail is big: about two-thirds as wide as the hull is long, its lower edge well above head height so that people walk under it.

View: the whole ferry, alone, seen from outside from its front-right quarter (the bow toward picture-right, the right-hand side of the hull facing the viewer), from a little above the rail so that part of the deck, the cabin front and the raised deck are seen. The picture is tall: the whole ferry fits in it from the bottom of the keel to the very top of the mast, with a clear margin of plain grey above the masthead, below the keel and at both ends. The sail is set and gently filled.

{FERRY_PLATE}

{FERRY_STYLE}
"""


FERRY_VIEWS = {
    "starboard": (
        "its RIGHT-HAND SIDE, seen exactly from the side, flat on, like a shipwright's side drawing but fully "
        "painted: the bow at picture-right, the stern at picture-left. The whole ferry from the bottom of the keel "
        "to the top of the mast. The hull's curve, the stem post, the keel and its brass shoe, the rudder; the rail "
        "with its brass cap and posts; the cabin's side wall with its one round porthole; the raised deck's low rail "
        "and the wheel above it; the mast, its brass bands and its shrouds coming down to the rail; the sail set "
        "square across the ferry, so from the side it is seen edge-on as one curved strip of canvas under its yard; "
        "the top of the horn showing above the rail"),
    "port": (
        "its LEFT-HAND SIDE, seen exactly from the side, flat on, like a shipwright's side drawing but fully "
        "painted: the bow at picture-left, the stern at picture-right. The whole ferry from the bottom of the keel "
        "to the top of the mast. Everything as on the other side, mirrored, with one addition: halfway along the "
        "main deck a section of the rail, as wide as a doorway, is a boarding gate, the same height and planks as "
        "the rail, hung on two brass hinges with a brass latch. The sail is set square across the ferry, so from "
        "the side it is seen edge-on as one curved strip of canvas under its yard"),
    "top": (
        "seen from STRAIGHT ABOVE, flat on, like a deck plan but fully painted: the bow at picture-right, the stern "
        "at picture-left. The sail is furled, rolled up tight and tied along its yard, and the yard is swung to lie "
        "along the middle line, so that the whole deck is seen. The plan shows: the outline of the hull, about "
        "three times as long as it is wide, widest in the middle, rounded at the bow and squarer at the stern; the "
        "brass-capped rail all round; the planked main deck; the round top of the mast on the middle line just in "
        "front of the cabin; the horn post beside it on the ferry's right-hand side (the lower side of the picture); "
        "the two crates and the rope coil; the seven steps on the right-hand side (lower side of the picture) "
        "leading up to the raised deck; the raised deck over the cabin with its low rail and the wheel on its "
        "stand; and the boarding gate in the left-hand rail (the upper side of the picture), halfway along"),
    "bow": (
        "seen from STRAIGHT AHEAD, flat on: the bow faces the viewer. The whole ferry from the bottom of the keel "
        "to the top of the mast. The rounded bow and its brass-bound stem post in the middle, the hull's full "
        "round width, the rail on both sides, and above it the whole face of the big patched sail on its yard, "
        "gently filled, with the mast behind it and the shrouds to both rails"),
    "stern": (
        "seen from STRAIGHT BEHIND, flat on: the stern faces the viewer. The whole ferry from the bottom of the "
        "keel to the top of the mast. The rounded stern with the wooden rudder and its brass straps in the middle; "
        "the cabin's back wall of planks above it with two round brass portholes; the raised deck's low rail and "
        "the back of the wheel above that; the hull's full round width; and beyond, the mast, the yard and the back "
        "of the patched sail"),
    "hull": (
        "seen from BELOW and from its front-left quarter, looking up at the underside: the bow toward picture-left. "
        "The round belly of the hull and its long planks, the keel running along the bottom with its brass shoe at "
        "the front, the stem post rising at the bow, the rudder and its brass straps at the stern, and the underside "
        "of the rail's rubbing strake. Only the hull need be in the picture; the mast and sail may run out of the "
        "top"),
}


def ferry_view(view):
    """One outside view. References: 1 the ferry-at-dawn style frame, 2 the ferry seen from outside (the
    picked whole-ferry picture)."""
    desc = FERRY_VIEWS[view]
    return f"""A design picture of a vehicle for a 3D animated game for young children: the sky-ferry, {desc.split(',')[0].split(':')[0]}. It is one of the views of the ferry's modelling reference, so it must agree with the other views exactly.

Reference 1 is the approved-style painting of this ferry's deck at dawn, seen from on board. Reference 2 is the same ferry seen from outside, from its front-right quarter: the finished design. Draw exactly this ferry: the same hull, rail, mast, sail, cabin, steps, wheel, horn, wood, brass, rope and canvas, in the same proportions.

The ferry: {FERRY_LOOK}.

View: the ferry, alone, {desc}. Drawn with no perspective at all, as if with a very long lens, so that the far side lies exactly behind the near side. A clear margin of plain grey all round.

{FERRY_PLATE}

{FERRY_STYLE}
"""


def ferry_sail():
    """The sail alone. References: 1 the style frame, 2 the picked whole-ferry picture."""
    return f"""A design picture for a 3D animated game for young children: the sky-ferry's one sail, alone, seen flat from the front. It is the modelling and surface reference for the sail.

Reference 1 is the approved-style painting of this ferry's deck at dawn; a corner of the sail shows at its top right. Reference 2 is the same ferry seen from outside, with the whole sail. Draw exactly this sail.

Draw the sail hanging flat and square from its long wooden yard, filling the picture: a big sail of cream canvas, a little wider than it is tall, made of large panels sewn together with visible running stitches in darker thread; a few square and oblong patches in tan and rust sewn on with big stitches; a rope sewn along all four edges; rope loops lacing the top edge to the yard; a short rope from each lower corner. The canvas is worn and soft, with a few gentle creases. The yard is a round wooden pole with a rope wrapping at its middle.

{PLATE}

Style: the same polished 3D animated-feature look as the references: tangible materials (stitched canvas, rope, wood), clean readable forms and restrained surface detail. No noisy fake detail, no plastic sheen. Not photoreal, not flat 2D.
"""


def ferry_cabin():
    """The cabin's front from the main deck. References: 1 the style frame, 2 the picked whole-ferry picture,
    3 that picture's cabin, enlarged."""
    return f"""A design picture for a 3D animated game for young children: the outside of the sky-ferry's cabin, seen flat from the front, as one would see it standing on the main deck and looking toward the stern. It is the modelling reference for the cabin's outside.

Reference 1 is the approved-style painting of this ferry's deck at dawn: the cabin front is at its right, with its steps, lantern and arched door. Reference 2 is the same ferry seen from outside; reference 3 is its cabin enlarged. Draw exactly this cabin.

Draw the cabin front straight on with no perspective, filling a wide picture from the main deck's planks at the bottom to the top of the wheel above: at picture-left the flight of seven wooden steps climbing to the raised deck, with its plank sides; then, along the cabin's front wall of upright planks, a round brass porthole, a brass lantern glowing warmly on its bracket, and the arched plank door with its round brass porthole window, brass strap hinges and brass ring handle; above the wall the edge of the raised deck, its low rail of wooden posts with a brass top, and the ship's wheel on its stand in the middle; at each end, the ferry's side rails with their brass caps running toward the viewer. The mast, the horn post, the crates and the rope are left out of this picture so that the whole front is seen.

{FERRY_PLATE}

{FERRY_STYLE}
"""


EYES = {
    "look-2": ("a girl of about eight with deep brown skin", "dark brown, almost black-brown, with a slightly lighter warm brown ring round the pupil"),
    "look-3": ("a girl of about eight with light golden-tan skin and a straight black fringe", "dark brown with a slightly lighter warm brown ring round the pupil"),
    "look-4": ("a boy of about eight with medium brown skin and thick dark eyebrows", "dark brown with a slightly lighter warm brown ring round the pupil"),
    "look-5": ("a girl of about eight with fair skin, light freckles and light golden-blonde hair", "blue-grey with a darker blue-grey rim and fine lighter flecks round the pupil"),
    "rafi": ("Rafi, a boy of seven with warm tan skin, freckles and thick dark eyebrows", "warm brown, amber-brown toward the pupil, with a dark rim"),
}


def eyes(key):
    """A close-up of both eyes. References: 1 the head close-ups (or original front picture), 2 the design picture."""
    who, colour = EYES[key]
    return f"""A very close view of the eyes of one character for a 3D animated game for young children, seen straight from the front. It is the modelling reference for the character's eyes, lids and eyebrows.

Reference 1 shows this character's head close up; reference 2 is the character's design picture. The character is {who}. Keep exactly this child: the same eye shape and spacing, the same eyebrows, the same skin.

Draw one wide picture of the band of the face from just above the eyebrows down to the tip of the nose, from temple to temple: both eyes and both eyebrows, large, calm and open, looking straight at the viewer.

Show real, deep eyes, clear enough to build from: the white of each eyeball curving back into its socket; the iris, {colour}, with fine fibres running out from the pupil; the round black pupil; one small soft highlight; the upper lid with its crease and its short dark lashes; the lower lid with its soft rim; the inner corner by the nose; and eyebrows made of fine hairs. No painted-on or flat eyes, no heavy make-up.

Drawn with no perspective. Soft even studio light from the front. No text, labels, arrows or watermark.

{STYLE}
"""


FABRICS = {
    "look-2": ["the jacket: coral-red wool, felted and soft, with the same faint pressed-in leafy pattern as the jacket in reference 1",
               "the sleeve lining: cream cloth with a soft printed pattern in coral, as on the rolled sleeves in reference 1",
               "the scarf: a chunky open weave in broad bands of teal, cream and mustard with thin stripes between them, as in reference 1, with a little of its fringe at the lower edge",
               "the trousers: sturdy slate-blue cotton canvas with one double-stitched seam",
               "the knee patch: a cream canvas patch sewn on the slate-blue trouser cloth with big hand stitches round its edge",
               "the rolled cuff and the sock: soft cream fleecy cuff cloth above, cream ribbed knitting below"],
    "look-3": ["the jacket: moss-green wool, felted and soft, with the same faint pressed-in leafy pattern as the jacket in reference 1",
               "the sleeve lining: cream cloth with a soft printed pattern in moss green, as on the rolled sleeves in reference 1",
               "the scarf: a chunky open weave in broad bands of rose, cream and mustard with thin stripes between them, as in reference 1, with a little of its rust fringe at the lower edge",
               "the trousers: sturdy stone-grey cotton canvas with one double-stitched seam",
               "the knee patch: a moss-green canvas patch sewn on the stone-grey trouser cloth with big hand stitches round its edge",
               "the rolled cuff and the sock: soft cream fleecy cuff cloth above, cream ribbed knitting below"],
    "look-4": ["the jacket: saffron-yellow wool, felted and soft, with the same faint pressed-in leafy pattern as the jacket in reference 1",
               "the sleeve lining: cream cloth with a soft printed pattern in saffron, as on the rolled sleeves in reference 1",
               "the scarf: a chunky open weave in broad bands of indigo, cream and rust-orange with thin stripes between them, as in reference 1, with a little of its fringe at the lower edge",
               "the trousers: sturdy chestnut-brown cotton canvas with one double-stitched seam",
               "the knee patch: an indigo canvas patch sewn on the chestnut trouser cloth with big hand stitches round its edge",
               "the rolled cuff and the sock: soft cream fleecy cuff cloth above, cream ribbed knitting below"],
    "rafi": ["the sweater: rust-orange wool in a chunky knit, a little worn, as in reference 1",
             "the sweater's cuff and collar: cream ribbed knitting",
             "the overalls: faded blue denim, soft and worn, with one double-stitched seam in tan thread and one brass rivet",
             "the knee patches: a tan cloth patch and a smaller grey cloth patch sewn on the denim with big hand stitches",
             "the hat: mustard-yellow wool in a chunky cable knit of fat twisted loops, as in reference 2",
             "the rolled trouser leg and the boot: grey flannel lining above, worn brown boot leather with one brass eyelet below"],
}


def fabrics(key):
    """Six flat swatches. References: 1 the design picture (Rafi: his original front picture), 2 one large
    view (Rafi: the enlarged hat from his original)."""
    rows = FABRICS[key]
    listing = "\n".join(f"{i}. {t};" for i, t in enumerate(rows, 1))
    return f"""A material sample board for one character's clothes, for a 3D animated game for young children. It is the reference for the people who make the character's cloth surfaces.

Reference 1 is the character's design picture; reference 2 shows more of the same clothes. Match their materials and colours exactly.

Draw six square samples of cloth in two rows of three on one wide picture, with an even gap of plain grey between them. Each sample is a flat piece of the material seen straight on, filling its square edge to edge, close enough to see the weave or knit, lit softly and evenly from the front:
{listing[:-1]}.

Background between the samples: one uniform light grey, #DCDCDC. No text, letters, numbers, labels, frames, pins, shadows or watermark.

Style: the same polished 3D animated-feature look as the references: tangible, believable cloth with restrained surface detail. No noisy fake detail, no plastic sheen. Not photoreal, not flat 2D.
"""


CLOTH_COLOURS = {
    "look-5": ("plum-purple jacket wool; cream lining with the print in plum; scarf in broad bands of mustard, cream "
               "and sky blue with a mustard and cream fringe; deep navy trouser canvas; a plum knee patch on the navy "
               "cloth; cream cuff and sock"),
    "look-3": ("moss-green jacket wool; cream lining with the print in moss green; scarf in broad bands of rose, cream "
               "and mustard with a rust fringe; stone-grey trouser canvas; a moss-green knee patch on the stone-grey "
               "cloth; cream cuff and sock"),
    "look-4": ("saffron-yellow jacket wool; cream lining with the print in saffron; scarf in broad bands of indigo, cream "
               "and rust-orange with a mixed fringe; chestnut-brown trouser canvas; an indigo knee patch on the chestnut "
               "cloth; cream cuff and sock"),
}


def cloth_like(key):
    """A cloth sample board that follows another look's finished board, pattern for pattern. References: 1 the
    look's design picture, 2 one large view of the look, 3 the finished sample board to follow (look 2's)."""
    return f"""A material sample board for one character's clothes, for a 3D animated game for young children. It is the reference for the people who make the character's cloth surfaces.

Reference 1 is this character's design picture and reference 2 shows more of the same clothes: they give the colours.
Reference 3 is the finished sample board of another child from the same game, who wears the very same clothes in other colours. Make the same board for this character: the same six square samples in the same places, each the same cloth with the same weave, knit, nap, pressed-in pattern, printed pattern, stitches and fringe as in reference 3. Change only the colours.

This character's colours: {CLOTH_COLOURS[key]}.

One correction to reference 3: the lower-left sample is a flat piece of the trouser canvas that fills its square, with one double-stitched seam running down it. It shows no fly, no waistband, no legs and no gap.

Each sample is a flat piece of the material seen straight on, filling its square edge to edge, lit softly and evenly from the front. Background between the samples: one uniform light grey, #DCDCDC. No text, letters, numbers, labels, frames, pins, shadows or watermark.

Style: the same polished 3D animated-feature look as the references: tangible, believable cloth with restrained surface detail. No noisy fake detail, no plastic sheen. Not photoreal, not flat 2D.
"""


def tassel_left_c():
    """The large left view, from the fixed-path sheet. References: 1 the original concept picture, 2 the small
    left view cut from Tassel's four-view sheet."""
    return f"""One view of a character for a 3D animated game for young children: its LEFT SIDE in exact profile. It is one of the views of this character's modelling reference, so it must agree with the other views exactly.

Reference 1 is the original concept picture of the character, Tassel: it fixes the materials, the big glass eyes, the brass cap, collar and foot, and the cream thread. Ignore its landscape and its dawn light.
Reference 2 is a small draft of exactly the view to draw now. Keep every shape and where each part sits; draw the same view large, crisp and finished.

{TASSEL_LOOK}.

The view, as in reference 2: Tassel faces picture-left. At the front edge of the bead a fat upright band of twisted thread (the wreath round the face, seen from the side) with the near glass eye dome standing out in front of it; in the middle a patch of bare polished brass from the cap down to the foot; at the back edge a second fat band of twisted thread; the brass collar low on the back; the tail hanging down from the collar and running out of the bottom of the picture.

Draw Tassel once, alone. The bead is drawn big, so that it fills about two-thirds of the picture's width, with every twist of thread, the eye, the cap, the collar and the foot crisp and clear. Drawn with no perspective, as if with a very long lens.

{PLATE}

{TASSEL_STYLE}
"""


TASSEL_VIEWS_C = {
    "front": ("the FRONT view: the face seen square on inside the ring of thread round it; the tail hangs straight "
              "down behind the bead and runs out of the bottom of the picture", "front"),
    "back": ("the BACK view: seen squarely from behind, no face; the X of the two crossing twists on the middle of "
             "the back, polished brass between the X and the outer rim of the ring on each side, the brass collar "
             "just below the crossing, and the tail hanging straight down from it and running out of the bottom of "
             "the picture", "back"),
    "top": ("the TOP view: seen from straight above, the face toward the bottom of the picture; the brass cap in the "
            "middle; the knot at the top of the ring just below the cap (toward the face) with the ring running out "
            "to both sides; the X of the cross toward the top of the picture; the two glass eye domes just showing "
            "at the lower edge of the bead; the tail hidden under the bead", "top"),
}


def tassel_view_c(view):
    """A large view from the fixed-path sheet. References: 1 the original concept picture, 2 the small view cut
    from Tassel's four-view sheet, 3 the finished face close-up (for the front) or the large left view."""
    desc, short = TASSEL_VIEWS_C[view]
    return f"""One view of a character for a 3D animated game for young children: {desc}. It is one of the views of this character's modelling reference, so it must agree with the other views exactly.

Reference 1 is the original concept picture of the character, Tassel: it fixes the materials, the big glass eyes, the brass cap, collar and foot, and the cream thread. Ignore its landscape and its dawn light.
Reference 2 is a small draft of exactly the view to draw now ({short}). Keep every shape and where each part sits; draw the same view large, crisp and finished.
Reference 3 is a finished large view of the same character. Match its thread, brass, glass and light.

{TASSEL_LOOK}.

The thread has one fixed path: a RING of fat twists round the face, like the frame of a mirror, with one knot at its top (at the brow, just in front of the brass cap) and one at its bottom (at the chin, just in front of the brass foot); and behind it a CROSS of two fat twists that wrap the back half of the bead and cross in an X on the middle of the back. Polished brass shows between the ring and the cross on each side.

Draw Tassel once, alone: {desc}. The bead is drawn big, so that it fills about two-thirds of the picture's width, with every twist of thread, the eyes, the cap, the collar and the foot crisp and clear. Drawn with no perspective, as if with a very long lens. The eyes are wide open and look straight ahead; the mouth is closed in a small smile.

{PLATE}

{TASSEL_STYLE}
"""


def tassel_full_c():
    """The whole of Tassel in profile with its tail streaming, from the fixed-path sheet. References: 1 the
    original concept picture, 2 Tassel's four-view sheet, 3 the small left view cut from it."""
    return f"""One view of a character for a 3D animated game for young children: the whole of Tassel in exact left profile, flying, with its tail streaming out behind at full length. It is the modelling reference for the tail's length.

Reference 1 is the original concept picture of the character, Tassel. Reference 2 is its finished turnaround sheet (front, left side, back, top). Reference 3 is that sheet's left-side view. Draw exactly the bead of reference 3: the same fat upright band of thread at the front with the glass eye dome in front of it, the same patch of bare brass in the middle, the same band of thread at the back, the same brass cap, foot and collar.

Draw Tassel once on a wide picture, in exact profile facing picture-left, with no perspective. The bead is small and sits at the far left: it is about one fifth of the picture's width. The only change from reference 3 is the tail: instead of hanging down, it streams out perfectly level toward picture-right, as in a steady wind, in one long gently waving bundle of cream threads with a few pale-blue strands, and it runs right across the picture and ends in loose thread tips close to the right edge. The tail is three times as long as the bead is wide.

{PLATE}

{TASSEL_STYLE}
"""


def gear_satchel():
    """The Skywright's satchel and belt tool (shared by all four looks). References: 1 the boy's original front
    picture, 2 his passed sheet's back view, 3 his passed sheet's right-side view."""
    return f"""A gear sheet for a 3D animated game for young children: two things a child character carries, drawn large as separate objects with nobody in the picture. It is the modelling reference for them.

Reference 1 is the original design picture of the child who carries them; references 2 and 3 show the same child from behind and from his right side, from his finished, approved sheet. Copy the satchel, its strap and the brass ring tool exactly as these pictures show them: the same shapes, leather, stitching and brass. Where the pictures differ, references 2 and 3 win.

Draw five objects in one row on a wide picture, each seen straight on with no perspective, with clear space between them:
1. the brown leather satchel from the front: its rounded flap closed, its stitched edge, its brass turn-clasp on a leather tab;
2. the same satchel from the side: how thick it is, the flap folding over, and the strap's brass ring where it joins;
3. the same satchel from the back: plain stitched leather with the two strap fixings;
4. the brown leather strap laid out flat: its brass buckle and its holes;
5. the brass ring-shaped tool: a thick open ring of polished brass hanging from a short brass clip on a small leather loop, as it hangs at the belt.

{PLATE}

Style: the same polished 3D animated-feature look as the references: tangible materials (worn brown leather with stitching, polished brass), clean readable forms and restrained surface detail. No noisy fake detail, no plastic sheen. Not photoreal, not flat 2D.
"""


def gear_wear():
    """The Skywright's gloves, belt and boots (shared by all four looks). References: 1 the boy's original front
    picture, 2 his passed sheet's right-side view, 3 his passed sheet's back view."""
    return f"""A gear sheet for a 3D animated game for young children: things a child character wears, drawn large as separate objects with nobody in the picture. It is the modelling reference for them.

Reference 1 is the original design picture of the child who wears them; references 2 and 3 show the same child from his right side and from behind, from his finished, approved sheet. Copy the glove, the belt and the boot exactly as these pictures show them: the same shapes, leather, stitching, laces and brass. Where the pictures differ, references 2 and 3 win.

Draw six objects in one row on a wide picture, each seen straight on with no perspective, with clear space between them:
1. one brown leather fingerless glove, the back of the hand: its stitched panel, its wrist strap, and the five short finger openings;
2. the same glove from the palm side;
3. the brown leather belt's front: its brass buckle and a short length of belt at each side;
4. one brown leather lace-up boot from its outer side: the chunky treaded sole, the heel, the toe cap, the brass eyelets and the laces;
5. the same boot from the front;
6. the same boot's sole from underneath: its chunky tread.

{PLATE}

Style: the same polished 3D animated-feature look as the references: tangible materials (worn brown leather with stitching, polished brass, rubbery tread), clean readable forms and restrained surface detail. No noisy fake detail, no plastic sheen. Not photoreal, not flat 2D.
"""


def rafi_things():
    """The things Rafi carries. References: 1 his original front picture, 2 his original concept picture."""
    return f"""A gear sheet for a 3D animated game for young children: the things a child character carries, drawn large as separate objects with nobody in the picture. It is the modelling reference for them.

Reference 1 is the original front design picture of the child who carries them, Rafi; reference 2 is his original concept picture, where he chalks marks on a board. Copy each thing exactly as reference 1 shows it: the same shapes, materials and colours.

Draw six things in one row on a wide picture, each seen straight on with no perspective, with clear space between them:
1. the brass whistle on its tan cord, as it hangs round his neck;
2. the brush: a short wooden handle with a wide head of pale bristles;
3. the brush's holder as it hangs at the hip: a brown leather holster with a strap, in front of a grey cloth pocket;
4. the grey cloth chalk pocket with its tan stitching, holding three sticks of chalk, two white and one orange;
5. one stick of white chalk on its own, a plain round stick a little worn at one end;
6. the small brass lantern: a little brass cylinder with a round cap and a ring on top, hanging from a brass clip.

{PLATE}

Style: the same polished 3D animated-feature look as the references: tangible materials (polished brass, worn leather, cloth, wood, bristle, chalk), clean readable forms and restrained surface detail. No noisy fake detail, no plastic sheen. Not photoreal, not flat 2D.
"""


RAFI_HAT = (
    "The hat is wrong. Make it the hat in references 2 and 3: a soft, slouchy mustard-yellow hat in a chunky cable "
    "knit, fat twisted loops of thick yarn all over it, with a thick, soft, rolled edge of the same chunky knit. "
    "It has no flat ribbed band and no neat folded-up cuff. It sits back on the head, leaning a little to his "
    "left, with one big shaggy pom-pom of the same yarn on top. The dark curls come out from under its rolled edge "
    "all round."
)


def rafi_hat_fix():
    """References: 1 the picture to fix, 2 the hat enlarged from his original front picture, 3 the hat enlarged
    from his original concept picture."""
    return f"""Reference 1 is a finished picture of a character, Rafi. Make the same picture again, the same wherever possible: the same figure, view, pose, size and place in the frame, the same face, curls, clothes, things he carries, colours, materials and light, the same plain light-grey background, the same picture size.

Change only the hat. {RAFI_HAT}

References 2 and 3 are enlarged pictures of the right hat, from the front and from a three-quarter view: copy its knit, its rolled edge and its pom-pom, turned to suit the view in reference 1.

Change nothing else. No text, labels, frames or watermark.
"""


def edit(change):
    """A small fix to a finished picture. Reference: 1 the picture to fix."""
    return f"""Reference 1 is a finished picture. Make the same picture again, the same wherever possible: the same figure, view, pose, size and place in the frame, the same face, hair, clothes, colours, materials and light, the same plain light-grey background, the same picture size.

Change only this: {change}

Change nothing else. No text, labels, frames or watermark.
"""


EDITS = {
    "look-2.right.fix": ("Remove the cargo pocket from the thigh of the trouser leg. The thigh is plain slate-blue "
                         "trouser cloth with only its side seam. Keep the cream knee patch below it as it is."),
    "tassel.blink": ("Close both eyes. Over each glass eye dome a smooth, polished brass eyelid has slid down from "
                     "the upper rim and covers the whole eye, meeting the lower rim in one thin curved line, like a "
                     "doll's sleeping eyes. The mouth stays closed in its small smile."),
    "look-3.right.fix": ("Show her right ear. On this side the hair is tucked behind the ear, as in reference 2 (her "
                         "front view, where that ear shows at picture-left): the whole ear is seen in front of the "
                         "black hair, and the bob falls behind it. The fringe and the rest of the bob stay as they are."),
    "look-2.cloth.fix": ("The lower-left sample becomes a flat piece of the same slate-blue trouser canvas that fills "
                         "its square, with one double-stitched seam running down it. It shows no fly, no waistband, no "
                         "legs and no gap. The other five samples stay exactly as they are."),
    "look-4.cloth.fix": ("The patch in the bottom-middle sample becomes indigo canvas, a deep blue-violet like the indigo "
                         "bands of the scarf in the top-right sample, with the same big cream hand stitches round its "
                         "edge. The chestnut trouser cloth round it and the other five samples stay exactly as they are."),
    "look-5.back.fix": ("Remove the cargo pocket from the outer side of the right-hand trouser leg (picture-right, "
                        "her right leg): that thigh is plain deep navy trouser cloth with only its side seam. The one "
                        "cargo pocket stays where it is, on the left-hand leg (picture-left, her left leg), with the brass "
                        "ring tool above it. Also remove every bit of scarf fringe that shows below the jacket beside the "
                        "satchel and the thigh: seen from behind, the scarf's hanging end is hidden by the body. Where "
                        "the pocket and the fringe were, show the trouser leg and the plain grey background."),
    "look-5.head.fix": ("In the right-hand view (the back of the head), the two braids go forward over her shoulders, as "
                        "they do in the other two views: from behind, each braid shows only where it starts at the nape, "
                        "just behind the ear, and where it goes over the top of the shoulder; the lower part of each braid "
                        "and its cream band are out of sight in front of her. Beside the hood, below the shoulders, there "
                        "is only the plain grey background. The other two views stay exactly as they are."),
    "looks.back.fix": ("Remove every bit of scarf and scarf fringe that shows below the jacket: beside the satchel, "
                       "beside the thigh and between the legs. Seen from behind, the scarf's hanging end is hidden by "
                       "the body, so the only scarf that shows is its wrap round the neck, above the hood. Where the "
                       "fringe was, show what is behind it: the trouser legs and the plain grey background."),
}


BRIEFS = {
    "look-2.sheet": lambda: look_sheet("look-2"),
    "look-3.sheet": lambda: look_sheet("look-3"),
    "look-4.sheet": lambda: look_sheet("look-4"),
    "look-5.sheet": lambda: look_sheet("look-5"),
    "rafi.sheet": rafi_sheet,
    "tassel.sheet": tassel_sheet,
    "tassel.face": tassel_face,
    "tassel.full": tassel_full,
    "tassel.sheet-c": tassel_sheet_c,
    "tassel.left-c": tassel_left_c,
    "tassel.front-c": lambda: tassel_view_c("front"),
    "tassel.back-c": lambda: tassel_view_c("back"),
    "tassel.top-c": lambda: tassel_view_c("top"),
    "tassel.full-c": tassel_full_c,
    "look-3.cloth-like": lambda: cloth_like("look-3"),
    "look-4.cloth-like": lambda: cloth_like("look-4"),
    "look-5.cloth-like": lambda: cloth_like("look-5"),
    "tassel.face-a2": lambda: tassel_face_option("a"),
    "tassel.face-b2": lambda: tassel_face_option("b"),
    "tassel.face-c2": lambda: tassel_face_option("c"),
    "ferry.sail": ferry_sail,
    "ferry.cabin": ferry_cabin,
    "gear.satchel": gear_satchel,
    "gear.wear": gear_wear,
    "rafi.things": rafi_things,
    "rafi.hat-fix": rafi_hat_fix,
    "ferry.hero": ferry_hero,
}
for _v in FERRY_VIEWS:
    BRIEFS[f"ferry.{_v}"] = (lambda v=_v: ferry_view(v))
for _k in EYES:
    BRIEFS[f"{_k}.eyes"] = (lambda k=_k: eyes(k))
for _k in FABRICS:
    BRIEFS[f"{_k}.fabrics"] = (lambda k=_k: fabrics(k))
for _k, _c in EDITS.items():
    BRIEFS[_k] = (lambda c=_c: edit(c))
for _v in TASSEL_VIEWS:
    BRIEFS[f"tassel.{_v}"] = (lambda v=_v: tassel_view(v))
for _k in LOOKS:
    BRIEFS[f"{_k}.head"] = (lambda k=_k: head_sheet(k))
    for _v in ("left", "back", "right"):
        BRIEFS[f"{_k}.{_v}"] = (lambda k=_k, v=_v: look_view(k, v))
for _v in RAFI_VIEWS:
    BRIEFS[f"rafi.{_v}"] = (lambda v=_v: rafi_view(v))
BRIEFS["rafi.head"] = rafi_head


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, fn in BRIEFS.items():
        with open(os.path.join(out, name + ".txt"), "w") as fh:
            fh.write(fn().strip() + "\n")
    print(f"{len(BRIEFS)} briefs in {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
