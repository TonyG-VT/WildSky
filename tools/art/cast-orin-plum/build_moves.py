"""build_moves.py: Author all 5 personality-rich moves (idle, talk, gesture, point, walk) at 30 fps
from frame 0 for Orin (1.70 m) and Plum (1.56 m), with analytic 2-bone leg IK keeping planted feet
locked flat on Z = 0 with zero sink/slide, natural curled fingers, crisp index-finger pointing,
automatic ElbowShareBone / KneeShareBone 50% bends and twist distribution, and clean rest-pose GLB
export + complete rig-map.json (format: 'rig-map 1' with Rafi-compatible face block) + size.json!

Body clips intentionally leave Jaw, L_Eye, R_Eye, and face morphs unkeyed so the game's runtime
face driver (Rhubarb lip-sync, blinks, eye saccades, expressions) layers seamlessly over any move!

Usage:
  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --factory-startup \
      --python tools/art/cast-orin-plum/build_moves.py -- orin plum
"""
import os
import sys
import math
import json
import numpy as np
import bpy
from mathutils import Vector, Matrix, Quaternion, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
CAST_OUT = os.path.join(REPO_ROOT, "art", "3d", "cast")

from common import RAW_DIR, RUN_DIR, save_blend, smoothstep
from build_face import FACE_KEY_ORDER, MOUTH_SHAPES, EXPRESSIONS

FPS = 30
RAD = math.radians


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def ease_in_out(t):
    t = clamp(t, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def bell(t, t0, t1):
    """Smooth 0 -> 1 -> 0 bell pulse over [t0, t1]."""
    if t <= t0 or t >= t1:
        return 0.0
    u = (t - t0) / (t1 - t0)
    return 0.5 - 0.5 * math.cos(2.0 * math.pi * u)


def plateau(t, t_in0, t_in1, t_out0, t_out1):
    """Smooth ramp-up [t_in0, t_in1], hold 1.0, smooth ramp-down [t_out0, t_out1]."""
    if t <= t_in0 or t >= t_out1:
        return 0.0
    if t < t_in1:
        return ease_in_out((t - t_in0) / max(1e-6, t_in1 - t_in0))
    if t <= t_out0:
        return 1.0
    return 1.0 - ease_in_out((t - t_out0) / max(1e-6, t_out1 - t_out0))


def b2g_vec(v):
    """Convert Blender (X_left, Y_back, Z_up) point/vector to glTF (X_left, Y_up, Z_fwd)."""
    return [round(float(v[0]), 5), round(float(v[2]), 5), round(float(-v[1]), 5)]


class RigSolver:
    """Analytic kinematics & exact 2-bone IK solver for our 83-bone rig-map 1 armature."""

    def __init__(self, arm_obj, rig_meta):
        self.arm = arm_obj
        self.meta = rig_meta
        self.H = float(rig_meta["height_m"])
        self.rest_m = {}
        self.rest_inv = {}
        self.parent_map = {}
        for b in arm_obj.data.bones:
            self.rest_m[b.name] = b.matrix_local.copy()
            self.rest_inv[b.name] = b.matrix_local.inverted()
            self.parent_map[b.name] = b.parent.name if b.parent else None

        # Precompute exact leg geometry per side!
        self.legs = {}
        for S in ("L", "R"):
            hip = Vector(rig_meta["bones"][f"{S}_Thigh"]["head"])
            knee = Vector(rig_meta["bones"][f"{S}_Calf"]["head"])
            ankle = Vector(rig_meta["bones"][f"{S}_Foot"]["head"])
            ball = Vector(rig_meta["bones"][f"{S}_ToeBase"]["head"])
            toe = Vector(rig_meta["bones"][f"{S}_ToeBase"]["tail"])
            heel_g = Vector(rig_meta["feet"][S]["heel"])
            ball_g = Vector(rig_meta["feet"][S]["ball_ground"])
            self.legs[S] = {
                "hip": hip,
                "knee": knee,
                "ankle": ankle,
                "ball": ball,
                "toe": toe,
                "L1": (knee - hip).length,
                "L2": (ankle - knee).length,
                "ankle_to_ball": ball - ankle,
                "ankle_to_heel": heel_g - ankle,
                "ankle_h": float(ankle.z),
                "ball_h": float(ball.z),
                "ball_to_ankle_xy": Vector((ankle.x - ball.x, ankle.y - ball.y, 0.0)),
                "rest_thigh_dir": (knee - hip).normalized(),
                "rest_calf_dir": (ankle - knee).normalized(),
                "rest_foot_dir": (ball - ankle).normalized(),
            }

    def reset_pose(self):
        for pb in self.arm.pose.bones:
            pb.rotation_mode = "XYZ"
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    def set_rot(self, name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
        pb = self.arm.pose.bones[name]
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (RAD(rx_deg), RAD(ry_deg), RAD(rz_deg))

    def set_pelvis_world_offset(self, dx=0.0, dy=0.0, dz=0.0, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
        """Move Hip in world space (dx, dy, dz in Blender world metres!) and rotate Pelvis cleanly."""
        # Hip's local frame is X=+X_world, Y=+Z_world, Z=-Y_world!
        # So world delta (dx, dy, dz) maps to Hip local (dx, dz, -dy)!
        pb_hip = self.arm.pose.bones["Hip"]
        pb_hip.location = (dx, dz, -dy)
        pb_pelv = self.arm.pose.bones["Pelvis"]
        pb_pelv.rotation_mode = "XYZ"
        pb_pelv.rotation_euler = (RAD(rx_deg), RAD(ry_deg), RAD(rz_deg))

    def get_pelvis_world_matrix(self):
        """Exact current world transform of Pelvis (after Hip translation + Pelvis rotation)."""
        M_hip = self.rest_m["Hip"] @ Matrix.Translation(self.arm.pose.bones["Hip"].location) @ self.rest_inv["Hip"]
        R_p = self.arm.pose.bones["Pelvis"].rotation_euler.to_matrix().to_4x4()
        M_pelv = M_hip @ self.rest_m["Pelvis"] @ R_p @ self.rest_inv["Pelvis"]
        return M_pelv

    def set_bone_world_orientation(self, name, parent_world_delta, target_y_world, hint_x_world):
        """Solve exact local XYZ Euler rotation on `name` so its bone +Y aligns with `target_y_world`
        and its +X stays close to `hint_x_world`! Returns this bone's resulting world delta matrix."""
        y = target_y_world.normalized()
        x = hint_x_world - y * hint_x_world.dot(y)
        if x.length < 1e-6:
            x = Vector((1.0, 0.0, 0.0)) - y * y.x
        x.normalize()
        z = x.cross(y).normalized()
        x = y.cross(z).normalized()

        # Target world basis (3x3) for this bone
        R_target = Matrix((
            (x.x, y.x, z.x),
            (x.y, y.y, z.y),
            (x.z, y.z, z.z),
        ))
        # Parent's current world rotation applied to this bone's rest basis
        R_parent_delta = parent_world_delta.to_3x3()
        R_rest = self.rest_m[name].to_3x3()
        R_inherited = R_parent_delta @ R_rest
        # Local pose rotation R_local satisfies: R_inherited @ R_local = R_target
        R_local = R_inherited.inverted() @ R_target
        eul = R_local.to_euler("XYZ")
        pb = self.arm.pose.bones[name]
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = eul

        # Compute resulting world delta matrix of this bone for children!
        M_local = R_local.to_4x4()
        M_world = parent_world_delta @ self.rest_m[name] @ M_local @ self.rest_inv[name]
        return M_world, eul

    def solve_leg_ik(self, S, ankle_target_world, foot_pitch_deg=0.0, toe_pitch_deg=0.0, yaw_deg=0.0):
        """Exact 2-bone analytical leg IK keeping knee forward (-Y), foot & toe orientation exact,
        and KneeShareBone at 50% of knee bend!"""
        L = self.legs[S]
        M_pelv = self.get_pelvis_world_matrix()
        hip_w = M_pelv @ L["hip"]
        tgt = Vector(ankle_target_world)

        vec = tgt - hip_w
        dist = vec.length
        L1, L2 = L["L1"], L["L2"]
        # Clamp safely slightly below straight leg so knee NEVER snaps/pops!
        max_d = (L1 + L2) * 0.996
        min_d = abs(L1 - L2) + 0.04
        if dist > max_d:
            vec = vec.normalized() * max_d
            dist = max_d
            tgt = hip_w + vec
        elif dist < min_d:
            vec = vec.normalized() * min_d
            dist = min_d
            tgt = hip_w + vec

        # Law of cosines: knee angle inside triangle (hip, knee, ankle)
        cos_a = clamp((L1 * L1 + dist * dist - L2 * L2) / (2.0 * L1 * dist), -1.0, 1.0)
        ang_a = math.acos(cos_a)

        # Plane of leg bend: forward knee pole (-Y rotated slightly outward by yaw_deg)
        d_hat = vec.normalized()
        sy = math.sin(RAD(yaw_deg))
        cy = math.cos(RAD(yaw_deg))
        fwd_pole = Vector((sy, -cy, 0.0))
        # Component of forward pole perpendicular to hip->ankle line
        perp = fwd_pole - d_hat * fwd_pole.dot(d_hat)
        if perp.length < 1e-5:
            perp = Vector((0.0, -1.0, 0.0))
        perp.normalize()

        # Exact knee position in world space!
        knee_w = hip_w + (d_hat * math.cos(ang_a) + perp * math.sin(ang_a)) * L1

        # Left-axis hint perpendicular to the leg bend plane (points toward +X_left rotated by yaw)
        hint_x = Vector((cy, sy, 0.0))

        # 1. Thigh orientation
        M_thigh, eul_th = self.set_bone_world_orientation(f"{S}_Thigh", M_pelv, knee_w - hip_w, hint_x)

        # 2. Calf orientation
        M_calf, eul_cf = self.set_bone_world_orientation(f"{S}_Calf", M_thigh, tgt - knee_w, hint_x)

        # 3. KneeShareBone = 50% of Calf bend! (Volume-preserving knee!)
        pb_ks = self.arm.pose.bones[f"{S}_KneeShareBone"]
        pb_ks.rotation_mode = "XYZ"
        pb_ks.rotation_euler = (eul_cf.x * 0.5, eul_cf.y * 0.5, eul_cf.z * 0.5)

        # 4. Foot world orientation: pitch foot around hint_x by foot_pitch_deg!
        # Rest foot vector points from ankle -> ball! Rotate rest_foot_dir by yaw_deg around Z and foot_pitch_deg around +X!
        R_yaw = Matrix.Rotation(RAD(yaw_deg), 3, "Z")
        R_fp = Matrix.Rotation(RAD(foot_pitch_deg), 3, hint_x)
        foot_y_w = R_fp @ (R_yaw @ L["rest_foot_dir"])
        M_foot, _ = self.set_bone_world_orientation(f"{S}_Foot", M_calf, foot_y_w, hint_x)

        # 5. ToeBase world orientation: stays flat on ground (toe_pitch_deg = 0 -> horizontal -Y!)
        R_tp = Matrix.Rotation(RAD(toe_pitch_deg), 3, hint_x)
        toe_rest = (L["toe"] - L["ball"]).normalized()
        toe_y_w = R_tp @ (R_yaw @ toe_rest)
        self.set_bone_world_orientation(f"{S}_ToeBase", M_foot, toe_y_w, hint_x)

    def place_foot_grounded(self, S, foot_x, foot_y, lift_z=0.0, pitch_deg=0.0, yaw_deg=0.0):
        """Compute exact world ankle target so the shoe sole rests EXACTLY on Z = lift_z!
        - pitch_deg > 0: HEEL STRIKE (heel sits on Z = lift_z, forefoot pitched UP!)
        - pitch_deg == 0: FLAT PLANTED (entire sole flat on Z = lift_z!)
        - pitch_deg < 0: TOE PUSH-OFF (ball & toes stay FLAT on Z = lift_z, heel lifts up!)
        """
        L = self.legs[S]
        # Rest ball & heel offsets relative to ankle
        ab = L["ankle_to_ball"]  # (0, -dy_ball, -(ankle_h - ball_h))
        ah = L["ankle_to_heel"]  # (0, +dy_heel, -ankle_h)
        R_p = Matrix.Rotation(RAD(pitch_deg), 3, "X")

        if pitch_deg >= 0.0:
            # Pivot around HEEL at Z = lift_z (heel stays grounded!)
            # Wait: check sign of Matrix.Rotation(+deg, 'X') on (0, -dy, -dz):
            # y' = y*c - z*s, z' = y*s + z*c. If y < 0 (front) and s > 0, z' gets MORE NEGATIVE (toes dip DOWN)!
            # So NEGATIVE angle around +X raises the toes UP (heel strike), POSITIVE angle raises the heel UP (toe-off)!
            pass

        # Let's use explicit crystal-clear geometry:
        # pitch_deg > 0 => HEEL STRIKE (toes UP by +pitch_deg, heel on Z = lift_z!)
        # pitch_deg < 0 => TOE-OFF (heel UP by -pitch_deg, ball & toes flat on Z = lift_z!)
        rad = RAD(pitch_deg)
        # Rotate (y, z) so positive pitch_deg pitches front (-Y) UP (+Z):
        # y' = y*cos + z*sin, z' = -y*sin + z*cos
        # Check: at y = -0.15 (front), z = 0: z' = +0.15*sin > 0 (UP!) — EXACT!
        def rot_yz(v, r):
            c, s = math.cos(r), math.sin(r)
            return Vector((v.x, v.y * c + v.z * s, -v.y * s + v.z * c))

        if pitch_deg >= 0.0:
            # Heel strike: heel sits at (foot_x, foot_y + ah.y, lift_z) -> ankle = heel - rot_yz(ah, rad)
            ah_r = rot_yz(ah, rad)
            # Keep foot center aligned with foot_y
            ankle_z = lift_z - ah_r.z
            ankle_y = foot_y + (ah.y - ah_r.y)
            toe_world_pitch = pitch_deg  # toes lift with shoe during heel strike
        else:
            # Toe push-off: ball sits flat at Z = lift_z + ball_h, heel lifts!
            ab_r = rot_yz(ab, rad)
            ankle_z = (lift_z + L["ball_h"]) - ab_r.z
            ankle_y = foot_y + (ab.y - ab_r.y)
            toe_world_pitch = 0.0  # ToeBase stays DEAD FLAT on ground during push-off!

        # Wait: verify our solve_leg_ik foot_pitch_deg sign!
        # In solve_leg_ik: Matrix.Rotation(a, 3, +X) on (0, -1, 0) gives (0, -cos(a), -sin(a)).
        # So to pitch front (-Y) UP (+Z) by +pitch_deg, pass `-pitch_deg` to Matrix.Rotation!
        self.solve_leg_ik(
            S,
            ankle_target_world=(foot_x, ankle_y, ankle_z),
            foot_pitch_deg=-pitch_deg,
            toe_pitch_deg=-toe_world_pitch,
            yaw_deg=yaw_deg,
        )

    def set_arm(self, S, sh_x=0.0, sh_y=0.0, sh_z=0.0, el_bend=12.0, fa_roll=0.0,
                wr_x=0.0, wr_y=0.0, wr_z=0.0, clav_z=0.0, clav_y=0.0):
        """Pose arm cleanly with automatic ElbowShareBone (50% bend) and ForearmTwist01/02 (50%/100% roll)!
        Conventions (verified on rig_bend.png!):
          - sh_x < 0 raises arm FORWARD (front elevation); sh_x > 0 swings arm BACK!
          - sh_z: L negative abducts/lifts OUT; R positive abducts/lifts OUT! (Pass signed `out_deg` cleanly below!)
          - el_bend > 0 flexes elbow naturally FORWARD/UP (mapped to -el_bend around local X!).
        """
        sg = 1.0 if S == "L" else -1.0
        self.set_rot(f"{S}_Clavicle", 0.0, clav_y * sg, -clav_z * sg)
        self.set_rot(f"{S}_Upperarm", sh_x, sh_y * sg, sh_z * sg)
        # Distribute subtle counter-twist along upper arm
        self.set_rot(f"{S}_UpperarmTwist01", 0.0, -sh_y * sg * 0.35, 0.0)
        self.set_rot(f"{S}_UpperarmTwist02", 0.0, -sh_y * sg * 0.65, 0.0)
        # Elbow flexion & volume-preserving share bone (50% of bend!)
        eb = max(2.0, el_bend)
        self.set_rot(f"{S}_Forearm", -eb, 0.0, 0.0)
        self.set_rot(f"{S}_ElbowShareBone", -eb * 0.5, 0.0, 0.0)
        # Forearm pronation/supination distributed cleanly along Twist01 (50%) and Twist02 (100%)!
        self.set_rot(f"{S}_ForearmTwist01", 0.0, fa_roll * sg * 0.5, 0.0)
        self.set_rot(f"{S}_ForearmTwist02", 0.0, fa_roll * sg * 1.0, 0.0)
        self.set_rot(f"{S}_Hand", wr_x, wr_y * sg, wr_z * sg)

    def set_hand_curl(self, S, mode="relaxed", amount=1.0):
        """Natural Pixar hand poses on all 15 finger bones! (Verified: -X curls fingers cleanly into palm!)"""
        sg = 1.0 if S == "L" else -1.0
        if mode == "relaxed":
            # Soft natural resting hand: fingers softly curled & gently together (ZERO splayed claws!)
            curls = {"Index": (22, 28, 18), "Mid": (28, 35, 22), "Ring": (35, 42, 26), "Pinky": (42, 48, 30)}
            adduct = {"Index": 4.0, "Mid": 1.0, "Ring": -2.5, "Pinky": -5.5}
            for tn, (c1, c2, c3) in curls.items():
                self.set_rot(f"{S}_{tn}1", -c1 * amount, 0.0, adduct[tn] * sg * amount)
                self.set_rot(f"{S}_{tn}2", -c2 * amount, 0.0, 0.0)
                self.set_rot(f"{S}_{tn}3", -c3 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb1", -18 * amount, 0.0, 18 * sg * amount)
            self.set_rot(f"{S}_Thumb2", -22 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb3", -14 * amount, 0.0, 0.0)

        elif mode == "open":
            # Warm expressive storytelling open palm (softly curved, never stiff flat plank!)
            curls = {"Index": (6, 10, 6), "Mid": (8, 12, 8), "Ring": (12, 16, 10), "Pinky": (16, 20, 12)}
            splay = {"Index": -6, "Mid": -1, "Ring": 4, "Pinky": 9}
            for tn, (c1, c2, c3) in curls.items():
                self.set_rot(f"{S}_{tn}1", -c1 * amount, 0.0, splay[tn] * sg * amount)
                self.set_rot(f"{S}_{tn}2", -c2 * amount, 0.0, 0.0)
                self.set_rot(f"{S}_{tn}3", -c3 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb1", -6 * amount, 0.0, -10 * sg * amount)
            self.set_rot(f"{S}_Thumb2", -8 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb3", -6 * amount, 0.0, 0.0)

        elif mode == "pinch":
            # Delicate clockmaker precision pinch (thumb & index softly meeting, others curled gracefully!)
            self.set_rot(f"{S}_Index1", -34 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Index2", -42 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Index3", -24 * amount, 0.0, 0.0)
            for tn, mult in (("Mid", 0.8), ("Ring", 0.95), ("Pinky", 1.05)):
                self.set_rot(f"{S}_{tn}1", -48 * mult * amount, 0.0, 0.0)
                self.set_rot(f"{S}_{tn}2", -58 * mult * amount, 0.0, 0.0)
                self.set_rot(f"{S}_{tn}3", -35 * mult * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb1", -28 * amount, 0.0, 26 * sg * amount)
            self.set_rot(f"{S}_Thumb2", -32 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb3", -18 * amount, 0.0, 0.0)

        elif mode == "point":
            # Crisp unmistakable index-finger point! Index extended straight, Mid/Ring/Pinky curled tightly!
            self.set_rot(f"{S}_Index1", -4 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Index2", -4 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Index3", -2 * amount, 0.0, 0.0)
            for tn in ("Mid", "Ring", "Pinky"):
                self.set_rot(f"{S}_{tn}1", -76 * amount, 0.0, 0.0)
                self.set_rot(f"{S}_{tn}2", -88 * amount, 0.0, 0.0)
                self.set_rot(f"{S}_{tn}3", -58 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb1", -32 * amount, 0.0, 28 * sg * amount)
            self.set_rot(f"{S}_Thumb2", -44 * amount, 0.0, 0.0)
            self.set_rot(f"{S}_Thumb3", -22 * amount, 0.0, 0.0)

    def set_spine_and_head(self, pitch=0.0, yaw=0.0, roll=0.0, head_pitch=0.0, head_yaw=0.0, head_roll=0.0):
        """Distribute spine turn across Waist/Spine01/Spine02 and head turn cleanly 1/3 each across NeckTwist01/02/Head!"""
        self.set_rot("Waist", pitch * 0.30, yaw * 0.30, roll * 0.30)
        self.set_rot("Spine01", pitch * 0.35, yaw * 0.35, roll * 0.35)
        self.set_rot("Spine02", pitch * 0.35, yaw * 0.35, roll * 0.35)
        # 3-way neck share prevents neck wringing (drop-in-spec / rig-map look_at rule!)
        self.set_rot("NeckTwist01", head_pitch * 0.33, head_yaw * 0.33, head_roll * 0.33)
        self.set_rot("NeckTwist02", head_pitch * 0.33, head_yaw * 0.33, head_roll * 0.33)
        self.set_rot("Head", head_pitch * 0.34, head_yaw * 0.34, head_roll * 0.34)


# Deform joints keyed in body clips (explicitly EXCLUDES Jaw, L_Eye, R_Eye so runtime face driver owns them!)
FACE_ONLY_BONES = {"Jaw", "L_Eye", "R_Eye", "FacialBone"}


def key_body_frame(arm_obj, frame):
    """Key rotation (and Hip location) for all body bones at `frame` cleanly!"""
    for pb in arm_obj.pose.bones:
        if pb.name in FACE_ONLY_BONES:
            continue
        if pb.name == "Hip":
            pb.keyframe_insert(data_path="location", frame=frame)
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def build_clip(solver, char_id, clip_name, n_frames, pose_fn, loop=True):
    """Bake a smooth 30 fps clip from frame 0 to n_frames (inclusive if loop so frame[n] == frame[0]!)."""
    arm = solver.arm
    act = bpy.data.actions.new(name=clip_name)
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = act

    for f in range(n_frames + 1):
        u = (f / float(n_frames)) if n_frames > 0 else 0.0
        if loop and f == n_frames:
            u = 0.0  # EXACT loop closure!
        solver.reset_pose()
        pose_fn(solver, char_id, u, f / float(FPS))
        key_body_frame(arm, f)

    # Set linear interpolation for clean 30 fps baked samples (zero spline overshoot!)
    if hasattr(act, "fcurves"):
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"

    # Push to muted NLA track so all 5 clips export cleanly to GLB without mutating rest pose!
    tr = arm.animation_data.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, 0, act)
    st.name = clip_name
    tr.mute = True
    arm.animation_data.action = None
    return act


# =====================================================================
# FIVE CHARACTER-TAILORED MOVES (Orin = tall dignified clockmaker; Plum = warm jovial baker)
# =====================================================================

def pose_idle(sv, cid, u, t):
    """Natural human contrapposto idle (NO stiff A-pose!):
    - Orin: gentle elder forward stoop, weight settled on left leg, relaxed right foot slightly forward,
      arms hanging naturally close to his waistcoat sides, soft curled watchmaker hands!
    - Plum: warm grounded baker contrapposto (weight on right leg, left foot gently forward),
      relaxed arms comfortably close beside his round apron, soft curled baker hands!
    """
    is_orin = (cid == "orin")
    w1 = 2.0 * math.pi * u
    w2 = 4.0 * math.pi * u
    breath = math.sin(w2)
    sway = math.sin(w1)
    glance = math.sin(w1 - 0.8)

    foot_xL = sv.legs["L"]["ankle"].x
    foot_xR = sv.legs["R"]["ankle"].x
    foot_y = sv.legs["L"]["ankle"].y

    if is_orin:
        # Orin contrapposto: weight on left (+X) leg, right foot slightly forward & turned gently out!
        px = 0.026 + 0.010 * sway
        pz = -0.014 - 0.004 * breath
        sv.set_pelvis_world_offset(dx=px, dy=-0.006, dz=pz, rx_deg=3.0, ry_deg=-4.5 - 2.0 * sway, rz_deg=-3.2 + 1.0 * sway)
        sv.place_foot_grounded("L", foot_xL, foot_y + 0.010, lift_z=0.0, pitch_deg=0.0, yaw_deg=-5.0)
        sv.place_foot_grounded("R", foot_xR - 0.012, foot_y - 0.052, lift_z=0.0, pitch_deg=0.0, yaw_deg=14.0)

        # Gentle 70-year-old forward stoop (+10.5 deg thoracic curve) with head warmly lifted to look forward!
        sv.set_spine_and_head(
            pitch=10.5 - 1.6 * breath,
            yaw=4.5 + 2.5 * sway,
            roll=2.6 - 1.0 * sway,
            head_pitch=-7.0 + 1.8 * math.sin(w1 + 0.5),
            head_yaw=4.5 * glance,
            head_roll=-2.0 + 2.0 * math.sin(w1 - 0.4),
        )
        # Relaxed arms CLOSE to his waistcoat sides with clean daylight beside his brass key & pocket (ZERO stiff A-pose!)
        sv.set_arm("L", sh_x=-4.5 - 1.6 * breath, sh_y=7.0, sh_z=5.5 - 0.8 * breath, el_bend=17.0 + 2.2 * breath, fa_roll=14.0, wr_x=4.0, clav_z=1.4 * breath)
        sv.set_arm("R", sh_x=-7.5 - 1.4 * breath, sh_y=8.0, sh_z=4.5 - 0.8 * breath, el_bend=21.0 + 2.0 * breath, fa_roll=16.0, wr_x=5.0, clav_z=1.4 * breath)
    else:
        # Plum contrapposto: weight comfortably settled on right (-X) leg, left foot gently forward!
        px = -0.024 + 0.012 * sway
        pz = -0.014 - 0.004 * breath
        sv.set_pelvis_world_offset(dx=px, dy=-0.005, dz=pz, rx_deg=0.5, ry_deg=4.0 - 2.0 * sway, rz_deg=2.8 + 1.0 * sway)
        sv.place_foot_grounded("L", foot_xL + 0.010, foot_y - 0.048, lift_z=0.0, pitch_deg=0.0, yaw_deg=-13.0)
        sv.place_foot_grounded("R", foot_xR, foot_y + 0.008, lift_z=0.0, pitch_deg=0.0, yaw_deg=6.0)

        sv.set_spine_and_head(
            pitch=1.8 - 1.6 * breath,
            yaw=-3.5 + 2.5 * sway,
            roll=-2.2 - 1.0 * sway,
            head_pitch=-1.5 + 1.8 * math.sin(w1 + 0.5),
            head_yaw=5.0 * glance,
            head_roll=1.8 + 2.0 * math.sin(w1 - 0.4),
        )
        # Relaxed arms hanging comfortably right beside his round apron without touching pockets (ZERO stiff A-pose!)
        sv.set_arm("L", sh_x=-4.5 - 1.6 * breath, sh_y=5.0, sh_z=2.2 - 0.8 * breath, el_bend=19.0 + 2.2 * breath, fa_roll=11.0, wr_x=4.0, clav_z=1.6 * breath)
        sv.set_arm("R", sh_x=-6.5 - 1.6 * breath, sh_y=6.0, sh_z=1.6 - 0.8 * breath, el_bend=22.0 + 2.2 * breath, fa_roll=13.0, wr_x=4.0, clav_z=1.6 * breath)

    sv.set_hand_curl("L", "relaxed", 1.0)
    sv.set_hand_curl("R", "relaxed", 1.0)


def pose_talk(sv, cid, u, t):
    """Alive conversational storytelling loop (4.0 s) that pairs smoothly with runtime Rhubarb lip-sync!"""
    is_orin = (cid == "orin")
    w1 = 2.0 * math.pi * u
    w2 = 4.0 * math.pi * u
    w3 = 6.0 * math.pi * u

    foot_xL = sv.legs["L"]["ankle"].x
    foot_xR = sv.legs["R"]["ankle"].x
    foot_y = sv.legs["L"]["ankle"].y

    beat_r = bell(u, 0.06, 0.56)
    beat_l = bell(u, 0.44, 0.94)
    nod = math.sin(w3) * 0.5 + math.sin(w2 + 0.6) * 0.5
    sway = math.sin(w1)

    if is_orin:
        px = 0.022 + 0.014 * sway
        pz = -0.014 - 0.005 * (beat_r + beat_l)
        sv.set_pelvis_world_offset(dx=px, dy=-0.005, dz=pz, rx_deg=3.0, ry_deg=-4.0 - 3.5 * sway, rz_deg=-2.5 + 1.2 * sway)
        sv.place_foot_grounded("L", foot_xL, foot_y + 0.008, lift_z=0.0, pitch_deg=0.0, yaw_deg=-5.0)
        sv.place_foot_grounded("R", foot_xR - 0.010, foot_y - 0.044, lift_z=0.0, pitch_deg=0.0, yaw_deg=12.0)
    else:
        px = -0.020 + 0.016 * sway
        pz = -0.014 - 0.005 * (beat_r + beat_l)
        sv.set_pelvis_world_offset(dx=px, dy=-0.004, dz=pz, rx_deg=1.0, ry_deg=3.5 - 3.5 * sway, rz_deg=2.2 + 1.2 * sway)
        sv.place_foot_grounded("L", foot_xL + 0.008, foot_y - 0.040, lift_z=0.0, pitch_deg=0.0, yaw_deg=-11.0)
        sv.place_foot_grounded("R", foot_xR, foot_y + 0.006, lift_z=0.0, pitch_deg=0.0, yaw_deg=6.0)

    sv.set_spine_and_head(
        pitch=(9.5 if is_orin else 2.0) + 2.8 * (beat_r + beat_l),
        yaw=5.5 * (beat_r - beat_l),
        roll=(2.0 if is_orin else -1.5) + 1.8 * (beat_l - beat_r),
        head_pitch=(-5.5 if is_orin else -1.5) + 4.5 * nod,
        head_yaw=5.5 * math.sin(w1 + 0.4),
        head_roll=3.0 * math.sin(w2 - 0.3),
    )

    if is_orin:
        # Relaxed arms resting close to sides, lifting smoothly during conversational beats!
        sv.set_arm(
            "R",
            sh_x=-14.0 - 28.0 * beat_r, sh_y=16.0 + 18.0 * beat_r, sh_z=9.0 - 12.0 * beat_r,
            el_bend=34.0 + 52.0 * beat_r, fa_roll=22.0 + 35.0 * beat_r,
            wr_x=6.0 - 12.0 * beat_r, wr_z=-8.0 * beat_r, clav_z=4.0 * beat_r,
        )
        sv.set_arm(
            "L",
            sh_x=-10.0 - 22.0 * beat_l, sh_y=14.0 + 14.0 * beat_l, sh_z=10.0 - 12.0 * beat_l,
            el_bend=28.0 + 46.0 * beat_l, fa_roll=18.0 + 36.0 * beat_l,
            wr_x=4.0 - 10.0 * beat_l, wr_z=-6.0 * beat_l, clav_z=3.0 * beat_l,
        )
        sv.set_hand_curl("R", "open" if beat_r > 0.35 else "relaxed", 0.9)
        sv.set_hand_curl("L", "open" if beat_l > 0.35 else "relaxed", 0.9)
    else:
        sv.set_arm(
            "R",
            sh_x=-12.0 - 26.0 * beat_r, sh_y=12.0 + 16.0 * beat_r, sh_z=4.5 - 16.0 * beat_r,
            el_bend=30.0 + 50.0 * beat_r, fa_roll=18.0 + 40.0 * beat_r,
            wr_x=4.0 - 14.0 * beat_r, wr_z=-10.0 * beat_r, clav_z=5.0 * beat_r,
        )
        sv.set_arm(
            "L",
            sh_x=-10.0 - 24.0 * beat_l, sh_y=12.0 + 16.0 * beat_l, sh_z=4.5 - 16.0 * beat_l,
            el_bend=28.0 + 48.0 * beat_l, fa_roll=18.0 + 40.0 * beat_l,
            wr_x=4.0 - 14.0 * beat_l, wr_z=-10.0 * beat_l, clav_z=5.0 * beat_l,
        )
        sv.set_hand_curl("R", "open" if beat_r > 0.30 else "relaxed", 0.95)
        sv.set_hand_curl("L", "open" if beat_l > 0.30 else "relaxed", 0.95)


def pose_gesture(sv, cid, u, t):
    """Signature character gesture (3.0 s): Orin inspects/explains a clock tick; Plum does a hearty welcoming sweep!"""
    is_orin = (cid == "orin")
    foot_xL = sv.legs["L"]["ankle"].x
    foot_xR = sv.legs["R"]["ankle"].x
    foot_y = sv.legs["L"]["ankle"].y

    p = plateau(u, 0.08, 0.28, 0.68, 0.92)
    accent = bell(u, 0.28, 0.72)

    if is_orin:
        sv.set_pelvis_world_offset(dx=0.020 - 0.032 * p, dy=-0.012 * p, dz=-0.014 - 0.008 * p, rx_deg=3.0 + 2.5 * p, ry_deg=-3.5 + 8.5 * p)
        sv.place_foot_grounded("L", foot_xL, foot_y + 0.008, lift_z=0.0, pitch_deg=0.0, yaw_deg=-5.0)
        sv.place_foot_grounded("R", foot_xR - 0.010, foot_y - 0.044, lift_z=0.0, pitch_deg=0.0, yaw_deg=12.0)
        sv.set_spine_and_head(
            pitch=10.0 + 4.5 * p,
            yaw=-8.0 * p,
            roll=2.5 * p,
            head_pitch=-6.5 + 5.5 * accent,
            head_yaw=6.0 * p,
            head_roll=-5.0 * p,
        )
        sv.set_arm(
            "R",
            sh_x=-10.0 - 46.0 * p - 6.0 * accent, sh_y=14.0 + 18.0 * p, sh_z=9.0 - 16.0 * p,
            el_bend=28.0 + 68.0 * p + 8.0 * accent, fa_roll=20.0 + 42.0 * p,
            wr_x=4.0 - 16.0 * p, clav_z=6.0 * p,
        )
        sv.set_arm(
            "L",
            sh_x=-6.0 - 18.0 * p, sh_y=12.0 + 12.0 * p, sh_z=10.0 - 14.0 * p,
            el_bend=24.0 + 38.0 * p, fa_roll=16.0 + 34.0 * p,
            wr_x=4.0 - 10.0 * p, clav_z=3.0 * p,
        )
        sv.set_hand_curl("R", "pinch" if p > 0.35 else "relaxed", 1.0)
        sv.set_hand_curl("L", "open" if p > 0.35 else "relaxed", 1.0)
    else:
        sv.set_pelvis_world_offset(dx=-0.018 * (1.0 - p), dy=-0.015 * p, dz=-0.014 - 0.012 * p + 0.008 * accent, rx_deg=-1.5 * p)
        sv.place_foot_grounded("L", foot_xL + 0.008, foot_y - 0.036, lift_z=0.0, pitch_deg=0.0, yaw_deg=-10.0)
        sv.place_foot_grounded("R", foot_xR, foot_y + 0.006, lift_z=0.0, pitch_deg=0.0, yaw_deg=7.0)
        sv.set_spine_and_head(
            pitch=1.0 - 5.0 * p + 3.0 * accent,
            yaw=4.0 * math.sin(2.0 * math.pi * u),
            roll=0.0,
            head_pitch=-3.5 * p + 5.5 * accent,
            head_yaw=-5.0 * math.sin(2.0 * math.pi * u),
            head_roll=4.0 * accent,
        )
        for S in ("L", "R"):
            sv.set_arm(
                S,
                sh_x=-6.0 - 38.0 * p, sh_y=10.0 + 22.0 * p, sh_z=5.0 - 36.0 * p - 6.0 * accent,
                el_bend=26.0 + 44.0 * p - 12.0 * accent, fa_roll=14.0 + 52.0 * p,
                wr_x=4.0 - 18.0 * p, clav_z=7.0 * p,
            )
            sv.set_hand_curl(S, "open" if p > 0.25 else "relaxed", 1.0)


def pose_point(sv, cid, u, t):
    """Crisp unmistakable right-hand pointing move (2.6 s) with extended index finger & curled other fingers!"""
    is_orin = (cid == "orin")
    foot_xL = sv.legs["L"]["ankle"].x
    foot_xR = sv.legs["R"]["ankle"].x
    foot_y = sv.legs["L"]["ankle"].y

    p = plateau(u, 0.08, 0.28, 0.70, 0.92)
    micro = math.sin(4.0 * math.pi * u) * p

    sv.set_pelvis_world_offset(dx=-0.018 * p, dy=-0.015 * p, dz=-0.012 - 0.008 * p, rx_deg=2.5 * p, ry_deg=10.0 * p)
    sv.place_foot_grounded("L", foot_xL, foot_y, lift_z=0.0, pitch_deg=0.0, yaw_deg=-6.0)
    sv.place_foot_grounded("R", foot_xR, foot_y, lift_z=0.0, pitch_deg=0.0, yaw_deg=8.0)

    sv.set_spine_and_head(
        pitch=(8.5 if is_orin else 1.5) + 4.0 * p,
        yaw=10.0 * p,
        roll=-2.0 * p,
        head_pitch=(-5.0 if is_orin else -2.0) - 3.0 * p + 1.5 * micro,
        head_yaw=14.0 * p,
        head_roll=2.5 * p,
    )

    sv.set_arm(
        "R",
        sh_x=-8.0 - 74.0 * p - 2.0 * micro,
        sh_y=10.0 - 14.0 * p,
        sh_z=(8.0 if is_orin else 4.0) - (20.0 if is_orin else 22.0) * p,
        el_bend=26.0 - 18.0 * p,
        fa_roll=14.0 - 24.0 * p,
        wr_x=4.0 - 4.0 * p,
        clav_z=8.0 * p,
    )
    sv.set_arm(
        "L",
        sh_x=-5.0 + 10.0 * p, sh_y=12.0, sh_z=(10.5 if is_orin else 5.5) - 2.0 * p,
        el_bend=24.0 + 12.0 * p, fa_roll=14.0, wr_x=4.0,
    )
    sv.set_hand_curl("R", "point" if p > 0.20 else "relaxed", clamp(p * 1.4, 0.3, 1.0) if p > 0.20 else 1.0)
    sv.set_hand_curl("L", "relaxed", 1.0)


def make_walk_pose_fn(stride_len, lift_h, pelvis_bob, arm_swing, sway_x, stance_extra_x=0.0):
    """Build an in-place cyclic walk pose function with ZERO foot slide and exact ground contacts!
    Phase u in [0, 1):
      - Left foot:  stance on [0.0, 0.50], swing on [0.50, 1.0)
      - Right foot: swing on [0.0, 0.50), stance on [0.50, 1.0]
    During stance [0.0, 0.50], foot moves backward linearly from y_front = -stride/4 to y_back = +stride/4
    at exact constant speed v = stride_len / period (matches travel_speed_mps!).
    """
    half_s = 0.25 * stride_len  # foot travels from -half_s (front) to +half_s (back) during 50% stance -> total stride = 4 * half_s = stride_len!

    def foot_traj(phi):
        """phi in [0, 1): 0.0 = heel strike, 0.0..0.50 = grounded stance, 0.50..1.0 = swing."""
        phi = phi % 1.0
        if phi <= 0.50:
            # Grounded stance: CONSTANT backward velocity so world foot slide == 0.000 m!
            s = phi / 0.50  # 0..1 across stance
            y_off = -half_s + s * (2.0 * half_s)
            lift_z = 0.0
            # Heel strike roll (0..0.14): +14 deg -> 0 deg flat!
            # Flat stance (0.14..0.74): 0 deg DEAD FLAT!
            # Toe push-off roll (0.74..1.0): 0 deg -> -24 deg heel lift with toes flat on Z=0!
            if s < 0.14:
                pitch = 14.0 * (1.0 - ease_in_out(s / 0.14))
            elif s <= 0.74:
                pitch = 0.0
            else:
                pitch = -24.0 * ease_in_out((s - 0.74) / 0.26)
        else:
            # Swing phase: smooth bell lift clearing floor, swinging forward from +half_s to -half_s!
            s = (phi - 0.50) / 0.50  # 0..1 across swing
            y_off = half_s - ease_in_out(s) * (2.0 * half_s)
            lift_z = lift_h * math.sin(s * math.pi) ** 1.15
            # Foot pitch transitions smoothly from push-off (-24) -> tucked (-6) -> pre-heel-strike (+14)!
            pitch = -24.0 * (1.0 - ease_in_out(s)) + 14.0 * ease_in_out(s)
        return y_off, lift_z, pitch

    def pose_walk(sv, cid, u, t):
        is_orin = (cid == "orin")
        foot_xL = sv.legs["L"]["ankle"].x + stance_extra_x
        foot_xR = sv.legs["R"]["ankle"].x - stance_extra_x
        foot_y0 = sv.legs["L"]["ankle"].y

        yL, zL, pL = foot_traj(u)
        yR, zR, pR = foot_traj(u + 0.5)

        # Natural walk pelvis bob (lowest at double-support u=0.05/0.55, highest at passing u=0.30/0.80)
        bob = -math.cos(4.0 * math.pi * (u - 0.05))
        # Lateral weight shift onto stance foot (positive +X when left foot is in stance u=0.25!)
        lat = math.sin(2.0 * math.pi * u)
        # Pelvis twist (hips lead forward leg: positive Y turns left hip forward at u=0.0!)
        hip_yaw = 6.5 * math.cos(2.0 * math.pi * u)
        hip_drop = -3.2 * math.sin(2.0 * math.pi * u)

        pz = -0.022 + pelvis_bob * bob
        sv.set_pelvis_world_offset(dx=sway_x * lat, dy=0.0, dz=pz, rx_deg=4.5 if is_orin else 2.5, ry_deg=hip_yaw, rz_deg=hip_drop)
        sv.place_foot_grounded("L", foot_xL, foot_y0 + yL, lift_z=zL, pitch_deg=pL, yaw_deg=-4.0)
        sv.place_foot_grounded("R", foot_xR, foot_y0 + yR, lift_z=zR, pitch_deg=pR, yaw_deg=4.0)

        # Counter-rotating upper torso & steady head looking ahead (preserving Orin's gentle elder stoop!)
        sv.set_spine_and_head(
            pitch=(8.5 if is_orin else 1.8) + 1.5 * bob,
            yaw=-1.35 * hip_yaw,
            roll=-0.7 * hip_drop,
            head_pitch=(-5.5 if is_orin else -2.0) - 1.0 * bob,
            head_yaw=0.35 * hip_yaw,
            head_roll=0.4 * hip_drop,
        )

        # Natural opposite arm swing hanging comfortably close to hips (sh_z > 0 adducts inward!)
        sw_R = math.cos(2.0 * math.pi * u)
        sw_L = -sw_R
        base_in = 10.0 if is_orin else 5.0
        sv.set_arm(
            "R",
            sh_x=-arm_swing * sw_R - 4.0, sh_y=12.0, sh_z=base_in,
            el_bend=24.0 + 18.0 * max(0.0, sw_R), fa_roll=14.0, wr_x=4.0,
        )
        sv.set_arm(
            "L",
            sh_x=-arm_swing * sw_L - 4.0, sh_y=12.0, sh_z=base_in,
            el_bend=24.0 + 18.0 * max(0.0, sw_L), fa_roll=14.0, wr_x=4.0,
        )
        sv.set_hand_curl("L", "relaxed", 1.0)
        sv.set_hand_curl("R", "relaxed", 1.0)

    return pose_walk


def build_rig_map_json(char_id, arm_obj, lm, rig_meta, face_meta, clips_info):
    """Build complete format 'rig-map 1' JSON with body roles, feet, clips, look_at, jaw, AND Rafi-compatible face block!"""
    H = float(lm["dressed_height_m"])
    body = bpy.data.objects[f"{char_id}_body"]
    eyes = bpy.data.objects[f"{char_id}_eyes"]
    mouth = bpy.data.objects[f"{char_id}_mouth"]

    def mesh_gltf_bbox(obj):
        pts = np.array([b2g_vec(v.co) for v in obj.data.vertices], dtype=np.float64)
        return {"min": [round(float(x), 5) for x in pts.min(axis=0)], "max": [round(float(x), 5) for x in pts.max(axis=0)]}

    # Build roles matching Skywright / Rafi rig-map 1
    roles = {
        "root": "BoneRoot", "hip": "Hip", "pelvis": "Pelvis", "waist": "Waist",
        "spine_1": "Spine01", "spine_2": "Spine02",
        "neck": "NeckTwist01", "neck_2": "NeckTwist02", "head": "Head",
        "facial": "FacialBone", "eye_l": "L_Eye", "eye_r": "R_Eye", "jaw": "Jaw",
    }
    for s_lo, s_hi in (("l", "L"), ("r", "R")):
        roles.update({
            f"clavicle_{s_lo}": f"{s_hi}_Clavicle",
            f"upperarm_{s_lo}": f"{s_hi}_Upperarm",
            f"forearm_{s_lo}": f"{s_hi}_Forearm",
            f"hand_{s_lo}": f"{s_hi}_Hand",
            f"thigh_{s_lo}": f"{s_hi}_Thigh",
            f"calf_{s_lo}": f"{s_hi}_Calf",
            f"foot_{s_lo}": f"{s_hi}_Foot",
            f"toe_{s_lo}": f"{s_hi}_ToeBase",
            f"palm_socket_{s_lo}": f"{s_hi}_PalmSocket",
            f"pinch_socket_{s_lo}": f"{s_hi}_PinchSocket",
            f"upperarm_twist_{s_lo}": [f"{s_hi}_UpperarmTwist01", f"{s_hi}_UpperarmTwist02"],
            f"forearm_twist_{s_lo}": [f"{s_hi}_ForearmTwist01", f"{s_hi}_ForearmTwist02"],
            f"thigh_twist_{s_lo}": [f"{s_hi}_ThighTwist01", f"{s_hi}_ThighTwist02"],
            f"calf_twist_{s_lo}": [f"{s_hi}_CalfTwist01", f"{s_hi}_CalfTwist02"],
            f"elbow_share_{s_lo}": f"{s_hi}_ElbowShareBone",
            f"knee_share_{s_lo}": f"{s_hi}_KneeShareBone",
        })
        for fn, tn in (("thumb", "Thumb"), ("index", "Index"), ("middle", "Mid"), ("ring", "Ring"), ("pinky", "Pinky")):
            for k in (1, 2, 3):
                roles[f"{fn}_{k}_{s_lo}"] = f"{s_hi}_{tn}{k}"

    # Feet landmarks in glTF space
    feet_out = {}
    for s_lo, s_hi in (("l", "L"), ("r", "R")):
        fd = rig_meta["feet"][s_hi]
        feet_out[s_lo] = {
            "heel": {"bone": f"{s_hi}_Foot", "rest": b2g_vec(fd["heel"])},
            "ball": {"bone": f"{s_hi}_ToeBase", "rest": b2g_vec(fd["ball_ground"]), "joint": f"{s_hi}_ToeBase", "joint_rest": b2g_vec(fd["ball"])},
            "toe": {"bone": f"{s_hi}_ToeBase", "rest": b2g_vec(fd["toe_ground"])},
            "ankle": {"joint": f"{s_hi}_Foot", "rest": b2g_vec(fd["ankle"])},
        }

    # Face meshes table (compatible with aetherwild-rafi-face/src/actors/face/core/faceSet.ts!)
    face_meshes = {
        body.name: {
            "morph_targets": FACE_KEY_ORDER,
            "materials": {body.data.materials[0].name: "skin"},
        },
        eyes.name: {
            "morph_targets": [],
            "materials": {
                f"{char_id}_eye_cornea": "cornea: glossy clear shell, opacityFadesSpecular=false, castShadows=false",
                f"{char_id}_eye_ball": "sclera, concave iris dish, pupil funnel",
            },
        },
        mouth.name: {
            "morph_targets": ["tongueUp", "tongueOut"],
            "materials": {f"{char_id}_mouth_mat": "teeth, gums, tongue"},
        },
    }
    for opt_nm in (f"{char_id}_brows", "orin_moustache", "orin_beard", "plum_moustache"):
        o = bpy.data.objects.get(opt_nm)
        if o is not None and o.data.shape_keys:
            kns = [kb.name for kb in o.data.shape_keys.key_blocks if kb.name != "Basis"]
            face_meshes[opt_nm] = {"morph_targets": kns, "materials": {o.data.materials[0].name: "hair"}}

    em = lm["eye_metrics"]
    b_box = mesh_gltf_bbox(body)
    pad = 0.02
    custom_box = {
        "min": [round(b_box["min"][0] - pad, 5), round(b_box["min"][1] - pad, 5), round(b_box["min"][2] - pad, 5)],
        "max": [round(b_box["max"][0] + pad, 5), round(b_box["max"][1] + pad, 5), round(b_box["max"][2] + pad, 5)],
    }

    # Controls mapping (exact faceSet.ts contract!)
    controls = {
        "blink": {"key": {"blink.L": 1.0, "blink.R": 1.0}, "mid_key": {"blink_mid.L": 1.0, "blink_mid.R": 1.0}},
        "blink_L": {"key": {"blink.L": 1.0}, "mid_key": {"blink_mid.L": 1.0}},
        "blink_R": {"key": {"blink.R": 1.0}, "mid_key": {"blink_mid.R": 1.0}},
        "jaw_open": {"turn": {"Jaw": ["X", 24.0]}},
        "look_up": {"turn": {"L_Eye": ["X", -20.0], "R_Eye": ["X", -20.0]}, "key": {"lidFollowUp": 1.0}},
        "look_down": {"turn": {"L_Eye": ["X", 20.0], "R_Eye": ["X", 20.0]}, "key": {"lidFollowDown": 1.0}},
        "look_left": {"turn": {"L_Eye": ["Z", -25.0], "R_Eye": ["Z", -25.0]}},
        "look_right": {"turn": {"L_Eye": ["Z", 25.0], "R_Eye": ["Z", 25.0]}},
        "tongue_up": {"key": {"tongueUp": 1.0}},
        "tongue_out": {"key": {"tongueOut": 1.0}},
    }

    rig_map = {
        "format": "rig-map 1",
        "character": char_id,
        "forward": "+Z",
        "up": "+Y",
        "left": "+X",
        "height_m": round(H, 4),
        "origin": "floor_between_feet",
        "bones_count": len(arm_obj.data.bones),
        "roles": roles,
        "feet": feet_out,
        "clips": clips_info,
        "look_at": {
            "bones": ["NeckTwist01", "NeckTwist02", "Head"],
            "how": "spread a look-at turn evenly (1/3 each) across NeckTwist01, NeckTwist02, and Head so neck never wrings",
            "eyes": "L_Eye and R_Eye sit at eyeball true centres; local +Y out of face (+Z glTF), +X left (+X glTF): local X pitches down(+)/up(-), local Z yaws right(+)/left(-).",
        },
        "jaw": {
            "bone": "Jaw",
            "hinge_rest": b2g_vec(rig_meta["jaw_hinge"]),
            "opens": "a positive turn about its local +X opens the mouth",
        },
        "face": {
            "meshes": face_meshes,
            "eyes": {
                "joints": {"l": "L_Eye", "r": "R_Eye"},
                "centre_rest": {"L": b2g_vec(lm["eye_L"]), "R": b2g_vec(lm["eye_R"])},
                "rest_out_deg": em.get("rest_out_deg", 0.0),
                "ball_radius_m": em["ball_radius_m"],
                "cornea_apex_m": em["cornea_apex_m"],
                "iris_radius_m": em["iris_radius_m"],
                "pupil_radius_m": em["pupil_radius_m"],
                "range_deg": {"left_right": 25.0, "up_down": 20.0},
                "lids_follow": {"up": "lidFollowUp", "down": "lidFollowDown"},
            },
            "lids": {
                "blink": ["blink.L", "blink.R"],
                "half_way": ["blink_mid.L", "blink_mid.R"],
                "wide": ["eyeWide.L", "eyeWide.R"],
                "squint": ["squint.L", "squint.R"],
            },
            "jaw": {"joint": "Jaw", "axis": "X", "range_deg": [0.0, 26.0]},
            "tongue": {"mesh": mouth.name, "keys": ["tongueUp", "tongueOut"]},
            "controls": controls,
            "mouth_shapes": MOUTH_SHAPES,
            "expressions": EXPRESSIONS,
            "rhubarb": {k: f"shape_{k}" for k in ("X", "A", "B", "C", "D", "E", "F", "G", "H")},
            "lip_sync": {
                "rule": "drop-in-spec rule 46",
                "fps": 30,
                "closed_lips": "an A cue (M, B, P) also takes the frame before its own, fully shut",
                "ease": "open shape with >=2 frames eases in over 1 frame (half, then full)",
            },
            "engine": {
                "rule_48": "PlayCanvas 2.24: call evenSkinCounts(root); set opacityFadesSpecular=false and castShadows=false on cornea material; pad morphing mesh culling box",
                "culling_box": {
                    body.name: {"rest_box": b_box, "targets": len(FACE_KEY_ORDER), "box_covering_every_dial": custom_box},
                    eyes.name: {"rest_box": mesh_gltf_bbox(eyes), "targets": 0},
                    mouth.name: {"rest_box": mesh_gltf_bbox(mouth), "targets": 2},
                    "pad_m": pad,
                    "rest_pose_custom_box": custom_box,
                },
            },
        },
    }
    return rig_map


def build_moves_and_export(char_id):
    in_blend = os.path.join(RAW_DIR, f"{char_id}_face.blend")
    out_blend = os.path.join(RAW_DIR, f"{char_id}_anim.blend")
    lm = json.load(open(os.path.join(RUN_DIR, f"{char_id}_landmarks.json")))
    rig_meta = json.load(open(os.path.join(RUN_DIR, f"{char_id}_rig_joints.json")))
    face_meta = json.load(open(os.path.join(RUN_DIR, f"{char_id}_face_meta.json")))

    bpy.ops.wm.open_mainfile(filepath=in_blend)
    bpy.context.scene.render.fps = FPS
    arm = bpy.data.objects[f"{char_id}_rig"]

    # Clear any old actions/NLA tracks cleanly
    if arm.animation_data:
        arm.animation_data_clear()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)

    sv = RigSolver(arm, rig_meta)

    # Character-tailored walk parameters!
    if char_id == "orin":
        walk_frames = 36   # 1.20 s dignified elder stride
        stride_len = 0.92
        walk_fn = make_walk_pose_fn(stride_len=stride_len, lift_h=0.068, pelvis_bob=0.016, arm_swing=20.0, sway_x=0.022, stance_extra_x=0.008)
    else:
        walk_frames = 30   # 1.00 s hearty warm baker stride
        stride_len = 0.78
        walk_fn = make_walk_pose_fn(stride_len=stride_len, lift_h=0.062, pelvis_bob=0.020, arm_swing=24.0, sway_x=0.028, stance_extra_x=0.010)

    travel_speed_mps = round(stride_len / (walk_frames / float(FPS)), 4)

    clip_defs = [
        ("idle",    120, pose_idle,    True,  {}),
        ("talk",    120, pose_talk,    True,  {}),
        ("gesture",  90, pose_gesture, False, {}),
        ("point",    78, pose_point,   False, {}),
        ("walk",    walk_frames, walk_fn, True, {"travel_speed_mps": travel_speed_mps, "stride_m": stride_len}),
    ]

    clips_info = {}
    for cname, n_f, pfn, is_loop, extra in clip_defs:
        act = build_clip(sv, char_id, cname, n_f, pfn, loop=is_loop)
        entry = {"frames": n_f, "fps": FPS, "duration_s": round(n_f / float(FPS), 4), "loop": is_loop}
        entry.update(extra)
        clips_info[cname] = entry
        if "travel_speed_mps" in extra:
            act["travel_speed_mps"] = float(extra["travel_speed_mps"])
        print(f"  Built clip {char_id}/{cname}: {n_f} frames ({entry['duration_s']}s, loop={is_loop}) {extra}")

    # Reset cleanly to exact REST POSE before saving & exporting GLB!
    sv.reset_pose()
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

    # Build rig-map.json and store face dials in Armature custom prop for GLB extras
    rig_map = build_rig_map_json(char_id, arm, lm, rig_meta, face_meta, clips_info)
    arm["dials"] = json.dumps({
        "mouth_shapes": MOUTH_SHAPES,
        "expressions": EXPRESSIONS,
        "rhubarb": rig_map["face"]["rhubarb"],
    })
    arm["travel_speed_mps"] = travel_speed_mps

    save_blend(out_blend)
    print(f"Saved animated .blend: {out_blend}")

    # Export game-ready GLB to art/3d/cast/<char>/<char>.glb!
    out_dir = os.path.join(CAST_OUT, char_id)
    os.makedirs(out_dir, exist_ok=True)
    glb_path = os.path.join(out_dir, f"{char_id}.glb")

    # Select armature + all character meshes (no cameras/lights)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.select_set(True)
    bpy.context.view_layer.objects.active = arm

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_skins=True,
        export_def_bones=False,  # Keep PalmSocket/PinchSocket & BoneRoot/Hip/FacialBone!
        export_morph=True,
        export_morph_normal=True,
        export_morph_tangent=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips_merged_animation_name="",
        export_force_sampling=True,
        export_frame_step=1,
        export_rest_position_armature=True,
        export_extras=True,
    )
    glb_mb = os.path.getsize(glb_path) / (1024.0 * 1024.0)
    print(f"Exported {glb_path} ({glb_mb:.2f} MB)")

    # Write rig-map.json, <char>.size.json, and README.md!
    rm_path = os.path.join(out_dir, "rig-map.json")
    with open(rm_path, "w") as f:
        json.dump(rig_map, f, indent=2)

    all_m = [o for o in bpy.data.objects if o.type == "MESH"]
    pts_g = np.array([b2g_vec(v.co) for o in all_m for v in o.data.vertices], dtype=np.float64)
    gmin = pts_g.min(axis=0)
    gmax = pts_g.max(axis=0)
    size_doc = {
        "character": char_id,
        "glb": f"{char_id}.glb",
        "height_m": round(float(gmax[1] - gmin[1]), 4),
        "width_m": round(float(gmax[0] - gmin[0]), 4),
        "depth_m": round(float(gmax[2] - gmin[2]), 4),
        "min_gltf": [round(float(x), 5) for x in gmin],
        "max_gltf": [round(float(x), 5) for x in gmax],
        "origin": "floor_between_feet",
        "forward": "+Z",
        "up": "+Y",
        "left": "+X",
        "triangles": int(sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in all_m)),
        "size_mb": round(glb_mb, 3),
        "clips": list(clips_info.keys()),
    }
    sz_path = os.path.join(out_dir, f"{char_id}.size.json")
    with open(sz_path, "w") as f:
        json.dump(size_doc, f, indent=2)

    readme = (
        f"# {char_id.title()} (3D Cast Character)\n\n"
        f"- **File**: `{char_id}.glb` ({glb_mb:.2f} MB, {size_doc['triangles']:,} triangles)\n"
        f"- **Height**: {size_doc['height_m']:.4f} m (origin on floor between feet, facing `+Z`, `+Y` up, `+X` left)\n"
        f"- **Skeleton**: {len(arm.data.bones)} joints (`rig-map 1`, 15 finger bones/hand, `L_/R_PalmSocket` & `PinchSocket`, twist & elbow/knee share bones, `L_Eye`/`R_Eye`/`Jaw`)\n"
        f"- **Talking face**: real 3D multi-layered eyes (sclera, concave iris dish, pupil funnel, clear cornea), teeth/gums/tongue (`tongueUp`, `tongueOut`), and 34 Rafi-compatible morph targets (`faceSet.ts` contract) mirrored onto brows and facial hair\n"
        f"- **Moves (30 fps)**: `idle`, `talk`, `gesture`, `point`, `walk` (`travel_speed_mps = {travel_speed_mps}`)\n"
        f"- **Build scripts**: `tools/art/cast-orin-plum/`\n"
    )
    with open(os.path.join(out_dir, "README.md"), "w") as f:
        f.write(readme)
    print(f"Wrote {rm_path}, {sz_path}, and README.md")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["orin", "plum"]
    for cid in argv:
        build_moves_and_export(cid)
