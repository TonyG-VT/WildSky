# Review by Codex

Written on 2026-10-26 by Codex (GPT-6 Astra, ultra), read-only while the plan was being made, and saved here as a record. History only: where it differs from `docs/plan.md` (approved 2026-10-26) or the slice contract, those win.

---

I would not approve this as an execution plan yet. After reading Part A and the complete blueprint, I find contradictory implementation contracts, a biased engine comparison, and several tests that cannot establish what their completion criteria claim. My prediction is that integration breaks first, followed by loading and streaming on older iPads and 4 GB Chromebooks. The owner’s ambition can remain intact, but these engineering decisions need resolving before parallel production begins.

1. BLOCKER — All sections: the teams are building different slices.

Evidence: Learning specifies a ten-socket windmill hub with braces and W1–W5 progression; Experience specifies seven blades and a Gearling-powered bridge. Their Meadowwake missions differ. Experience prohibits Tassel from fetching “the math piece,” then requires it to fetch a missing blade from clock hands. M2 means “one math machine” in Technical and substantially larger sequences elsewhere.

These differences affect models, animations, assessment, quest state and tests—not just narrative wording.

Fix: establish one versioned slice contract covering mission IDs, quantities, locations, permitted actions, assistance, completion, evidence and persistence. Generate asset requirements and acceptance tests from it. Keep alternative designs as experiments.

2. BLOCKER — Technical B, Experience C, Producer M3: the required live conversation system is absent.

Evidence: the gateway receives only speaker, intent, approved facts and slots. Child speech/text remains “a separate adapter needing owner approval”; Experience restricts live AI to “flavor.” The owner has already required spoken and typed conversation, implemented now and adult-tested.

The “number firewall” also checks vocabulary rather than mathematical truth: with allowed numbers four, three and seven, “four minus three is seven” passes.

Fix: explicitly deliver microphone/text input, transcription, conversation turns, server-owned facts, validated mathematical relationships, checked responses before playback, ElevenLabs speech, captions, cancellation and outage fallback. Define separate latency budgets for transcription, generation and speech. Adult tests must include misleading requests, interruptions and unavailable services.

Remove superseded audio-production holds, composer questions and vendor-policy restrictions. ElevenLabs is settled; child activation remains subject to the stated sign-off.

3. MAJOR — Technical A and Producer M1: the engine comparison is structurally biased.

Evidence: Godot is rejected for failing “the WebGPU half of G4,” although G4 only specifies WebGL2 gameplay parity. Its probe earns promotion only by contradicting its documentation. Godot’s documented WebGL2 limitation does not itself establish failure of the owner’s experiential requirements. [Godot documentation](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)

Technical assigns Babylon to Codex and also makes Codex a visual judge; Producer assigns different builders and excludes self-review. A mature Grassworks implementation versus newly written grass measures available stacks and implementation maturity, not engine quality alone.

Fix: use backend-neutral admission gates, consistent staffing, no self-scoring, independent optimization reviews and declared score normalization. Compare a common baseline, then each stack’s best practical implementation. Use hands-on adult testing for controls; video critics cannot feel latency. Apply comparable early elimination opportunities before building four elaborate islands.

4. MAJOR — Technical A/C, Producer F, Experience Verification: “supported school devices” and performance gates disagree.

Evidence: T3 includes iPad 7, but G1–G2 gate iPad 9 and A16. Managed Chromebook testing waits until M4—after engine selection. Technical requires p95 ≤36 ms; Producer uses ≤40 ms; Experience uses p99 ≤40 ms.

First play is targeted within 20 seconds at either 25 Mbps or 7.2 Mbps, depending on the section. Downloading the allowed 20 MB at 7.2 Mbps alone takes approximately 22.2 seconds.

Fix: publish one executable gate table with exact device/OS/browser floors and network conditions. Test the oldest promised iPad and a representative managed Chromebook during M1 using adults. Define “first play” as movement plus a meaningful interaction with collision and required audio ready; an interactive loading shell does not qualify.

5. MAJOR — Technical C/E: memory budgets omit the dangerous peaks.

Evidence: “GPU memory ≤300 MB,” “whole tab ≤700 MB,” a memory ledger and a short soak are treated as sufficient protection. Nothing allocates headroom for simultaneous old/new regions, texture conversion, upload staging, decoded voices, render targets or temporary asset copies.

The named browser memory API provides implementation-dependent estimates that are not comparable across browsers or browser versions. It cannot serve as a universal whole-tab meter. [API documentation](https://developer.mozilla.org/en-US/docs/Web/API/Performance/measureUserAgentSpecificMemory)

Fix: budget resident resources and transient peaks separately; cap concurrent decoding and uploads; define eviction, cancellation and ownership of shared assets. Benchmark rapid region crossings while weather, animation and narration are active. Include sustained warm-device and competing-tab tests, not only cooled, plugged-in runs.

6. MAJOR — Technical C: the quality governor’s recovery rule conflicts with its frame cap.

Evidence: T3 is locked to 30 FPS, but quality increases only below 0.8 times the target frame duration. A correctly paced 30 FPS stream produces approximately 33.3 ms intervals; the recovery threshold is 26.7 ms. Conversely, an independent requestAnimationFrame sampler can run at display refresh while the game renders fewer frames.

Fix: distinguish rendering work duration, actual render submissions and presentation cadence. Base quality recovery on available processing headroom. Add a CPU-specific degradation path for distant NPC updates, animation, physics and loading; reducing resolution cannot fix those bottlenecks. Test overload followed by recovery.

7. MAJOR — Technical A/B/C: fallback is a launch option, not a recovery design.

Evidence: `forceWebGL` and `?renderer=webgl2` test intentional backend selection. They do not cover adapter refusal, shader failure or GPU loss halfway through a mission. WebGPU devices can be lost after creation, requiring resources to be recreated. [GPUDevice documentation](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/lost)

Fix: specify initialization and recovery states, including clean disposal, backend recreation and restoration of authoritative gameplay state. Test forced loss during counting, saving and streaming. Maintain an explicit fallback implementation for each material, vegetation system and effect; renderer fallback alone does not establish application compatibility.

8. MAJOR — Technical D/M0, Producer M2: the asset qualification test avoids the hardest work.

Evidence: the smoke asset is Tassel, which is “fully procedural.” It proves little about humanoid skinning, retargeting, facial animation, carrying, mantle contacts or animation blending, despite the promised unattended two-hour conversion.

There is also a concrete pipeline hazard: Blender creates `SOCKET_*` empties, then optimization runs `prune`. Empty leaf nodes require explicit preservation and can otherwise disappear. [glTF-Transform options](https://gltf-transform.dev/modules/functions/interfaces/PruneOptions)

Fix: qualify a playable humanoid, differently proportioned NPC, creature and articulated machine before volume production. Specify skeleton families, rest poses, sockets, colliders, clips and morph targets. Assert that these survive optimization and every tier variant. Verify that the runtime actually selects and unloads LODs. Measure cleanup time and animation rejection rates before accepting throughput promises.

9. MAJOR — Learning F/H, Technical E, Experience Verification: “proof” routinely exceeds the evidence.

Evidence: counting mesh connected components cannot establish that a ten-frame has ten cells; a welded frame may have one component. Raycasts do not establish perceptual distinguishability. “Exhaustive” quest checking specifies no finite state abstraction connecting physics, streaming, saves and asynchronous events.

“Measurably teach bots” establishes agreement with programmed assumptions. Bots calling an internal test API may bypass the controls being evaluated. Frame timestamps also cannot prove that audio reached the speaker or a frame reached the display; requestAnimationFrame runs before repaint. [Browser documentation](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)

Fix: classify evidence as bounded formal verification, sampled runtime testing, physical-device measurement or human judgment. State each claim’s limits. Use semantic quantity IDs plus rendered checks, real input paths, and external latency measurements where needed. Report observed failures and coverage rather than universal “zero” guarantees.

10. MAJOR — Technical B/E: deterministic simulation has no defined boundary.

Evidence: the plan bans transcendental functions and introduces custom trigonometry, but does not specify how physics contacts, input ordering, streamed entities and asynchronous events enter the deterministic state. It also expects an action and its inverse to restore the entire hash, although that hash includes time and an event log.

Fix: define authoritative mathematical and quest state, event ordering, tick boundaries and serialization first. Compare reversible gameplay state without expecting history to disappear. Keep visual motion outside that guarantee unless exact replay is actually required. Use tested deterministic primitives; do not invent numerical infrastructure before identifying the state that needs it.

11. MAJOR — Producer A–C, Technical G/E: parallelism feeds an unbounded integration queue.

Evidence: Studio assigns rendering to Codex, movement to Devin and pipeline to Kimi; Technical assigns them to different agents. The lead alone owns contracts, documents, reviews, merges and device verification. Reports need only be under 24 hours old, rather than demonstrably belonging to the exact integrated build.

Fix: consolidate ownership and paths, limit active dependent work to integration capacity, and use a serialized merge queue that tests the prospective combined commit. Bind reports and captures to build, asset-manifest and configuration hashes. Generate routine records automatically. Re-estimate M1–M3 after measuring completed, reviewed integrations and accepted animated assets—not agent output volume.

12. MAJOR — Producer B/E and Technical CI: worktrees do not contain autonomous-process damage.

Evidence: throwaway branches and owned-file checks are presented as protection while unsupervised helpers and self-hosted CI run on the credential-bearing Mac. Worktrees share repository configuration and references; they are not execution sandboxes. [Git documentation](https://git-scm.com/docs/git-worktree)

A process can still alter sibling files or access available credentials. Checking bridge ports before a wave does not enforce continued isolation.

Fix: separate editing/build environments from integration and publishing, with scoped filesystem access, credentials and network access. Keep worktrees for version control. Protect binaries and source assets with backups independent of whether a branch has been verified and pushed.

13. MAJOR — Technical persistence/M4, Learning G, Producer M4: persistence and learner identity are unresolved.

Evidence: two save slots and checksums protect against some corruption, not whole-origin eviction; WebKit can remove an origin’s stored data together. [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)

Meanwhile, session-only identifiers coexist with multi-day mastery checks, matched independent assessments and parent retrieval/deletion. Shared-device learner switching is unspecified. Producer promises local-only study data while Technical requires remote analytics.

Fix: distinguish local player profiles, consent records and approved study linkage. Specify profile switching and recovery without identifying names. Define atomic save commits, export recovery, content/save version compatibility and rollback across service-worker updates. Reconcile collection architecture before implementing it; “non-identifying” is not a complete data model.

14. MAJOR — Learning risks, Technical M5, Producer continuity: invented absolutes constrain the game.

Evidence: any problem that “could … be solved without the world” becomes a P0 redesign. That rejects successful mental arithmetic and conflicts with symbolic transfer. “Zero changes” to quest runtime exceeds the blueprint’s requirement to avoid rewriting it. Asking about anything the owner has not settled contradicts Part A’s delegated creative judgment. Private repository ownership becomes mandatory Mac-only hosting and offline testing.

Fix: retain these as revisable proposals, not owner requirements. Judge whether mathematics changes meaningful decisions and consequences. Permit versioned new interaction systems. Make ordinary creative and technical decisions autonomously. Keep development hosting choices distinct from the owner’s publishing restrictions.

The three additions I would make are:

A. Commit mathematical interactions transactionally. Give each attempt an immutable starting snapshot, seed, semantic object IDs and permitted operations. Commit world consequences and learning evidence together, with explicit abort and recovery behavior. This prevents a reload or interrupted animation from awarding mastery without restoring the machine—or restoring it twice.

B. Generate a reproducible bug package. For adult and automated tests, capture the build/content hashes, backend, tier, seed, logical starting state and input trace needed to replay a failure with one command. Exclude microphone recordings and free text by default. Another agent should reproduce a defect without inheriting the original agent’s conversation.

C. Test invariance under presentation changes. Run the same intended mathematical actions with different tiers, LODs, lighting, camera framing and tap-versus-drag controls. Require equivalent quantities, consequences and learning credit. Deliberately perturb decoration and object spacing to expose cases where visual simplification changes the mathematics or makes the answer unreadable.
