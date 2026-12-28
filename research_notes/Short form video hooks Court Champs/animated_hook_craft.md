# Opening a 2D vector/cartoon 9:16 reel: first frame, first 2 seconds, and fixing awkward character animation (Court Champs)

Research scope: the opener of a code-built (SVG cutout-rig, phone-UI, kinetic-caption, navy/blue/gold) vertical reel for a badminton app. The current opener (a cel-shaded player smashing in a loop beside a net, with the caption "same court. same faces. same scoreline.") reads as weak and awkward.

Source-quality note: most hook and performance material on the web is vendor or agency blogs that do not show primary data. Platform pages (TikTok Ads help, Google/Think) and peer-reviewed or academic sources are flagged as such below. Specific stats that appear only on vendor blogs are marked unverified. All research ran on 2026-12-28.

## 1. Which first-frame techniques work for animated ads and explainers, and what do known brands and studios do?

### Takeaway
Platform guidance agrees that the opener must create surprise or suspense and state the proposition fast (TikTok: hook within 6 s, proposition within 3 s). For a sound-off, animated, text-heavy ad, a strong first frame shows *one* legible idea: a bold statement, a number, or a UI or notification reveal, rather than a busy full scene. I found no sourced frame-by-frame breakdowns of Duolingo, Headspace, Monzo or Revolut animated-ad openers, so the technique list below is grounded in platform and craft guidance, not in brand case studies.

### Cited Findings
- TikTok's official "Creative best practices for performance ads" page (updated June 2025) says: "Prioritize your hook in the first 6 seconds to boost engagement and increase watch time. You can do so by creating suspense, surprise, or other emotions." — [TikTok Ads Help](https://ads.tiktok.com/help/article/creative-best-practices)
- TikTok for Business guidance, as quoted secondhand: "Introduce your content proposition in the first 3 seconds for better recall and awareness." — [Teleprompter.com, quoting TikTok](https://teleprompter.com/blog/tiktok-3-second-rule)
- Unverified vendor claim attributed to TikTok's auction-ads creative guide: "over 63% of the videos with the highest click-through rates highlight their key message or product within the first three seconds." I could not trace it to a TikTok primary document. — [Stackmatix blog (2026)](https://stackmatix.com/blog/tiktok-creative-best-practices-2026)
- Unverified: Superside repeats a figure attributed to TikTok that 90% of ad-recall impact falls in the first six seconds. — [Superside, Oct 2026](https://www.superside.com/blog/best-video-hooks)
- Google's "First 5 Seconds" analysis of skippable YouTube ads found that a recognizable face in the first five seconds was associated with higher viewership and brand lift, as were smiling characters in that window. It is industry analysis and does not separate animated from live-action faces. — [Think with Google](https://business.google.com/uk/think/marketing-strategies/creating-youtube-ads-that-break-through-in-a-skippable-world/)
- Motion (an ad-creative analytics firm) frames a hook as having distinct "jobs" in its 2026 bootcamp talk ("Creative strategy explained: the 3 jobs of a hook", Evan Lee, recorded Jun 2026). The page redirected to runneth.com and I did not read its contents, so the framework itself is not captured here. — [Motion library](https://motionapp.com/library/talk/creative-strategy-explained-the-3-jobs-of-a-hook-bootcamp-week-1-evan-lee-motion/)
- Testing advice repeated across sources: keep the ad body constant and swap only the first ~3 s to run cheap hook split tests, and track whether people watch past 2 s. — [search summary of Motion / Captions.ai hook guides](https://captions.ai/help/guides/marketing/hook-writing)
- Duolingo: TikTok's own award case study (2025) describes a TikTok-first campaign built on "immersive POV content, cinematic scenes, and TikTok-first assets", with Spark Ads scaling posts that already did well organically. It is mostly live-action or POV, not motion graphics. — [TikTok Ads case study: Duolingo](https://ads.tiktok.com/business/en/inspiration/ad-awards-duolingo-case-study)
- Duolingo's in-house design studio built the 2024 Super Bowl ad around a brief "to create a WTF moment", which is a deliberate pattern-interrupt opener. — [Figma blog: anatomy of Duolingo's Super Bowl ad](https://www.figma.com/blog/the-anatomy-of-duolingos-super-bowl-ad/)
- Duolingo's motion team animates product moments (streak updates, lesson completions, leaderboard changes), prototyped in After Effects and rebuilt in Rive. These are UI-state celebrations that can stand alone as hero moments. This comes from an informal LinkedIn team recap. — [LinkedIn, Duolingo design studio](https://co.linkedin.com/in/felipe-quintero-a3487b167)
- Headspace's animated advertising comes from Buck (geometric-shape characters layered onto member stories after a live shoot), Moth (a mix of frame-by-frame cel animation and 2D motion graphics for a hero 60" and six 15" spots), and Nexus Studios (partner since 2016, TV ad matched to "the vibrancy across the Headspace app"). — [Buck: Headspace Members](https://buck.co/work/headspace-members); [LBB: Moth x Headspace](https://lbbonline.com/news/moth-does-mindfulness-for-headspace-and-netflix-animated-series); [Nexus Studios: Headspace](https://nexusstudios.com/work/headspace/)
- A 2025 University of Twente MSc eye-tracking thesis (n=20 Gen Z, not peer-reviewed) found a critical engagement threshold around 3 s and that text-first openings drew attention more often than human faces. — [Giuzio, U. Twente thesis](https://essay.utwente.nl/fileshare/file/109005/Daphne_Giuzio_MSc_Thesis.pdf)

### Inferences
- The current first frame ("same court. same faces. same scoreline." over a player who is already mid-loop) states a mood, not a tension or a payoff, and nothing in it is surprising. Given TikTok's "suspense, surprise" guidance, these first-frame options fit the brief and the codebase. The brief already supports each one: phone UI, kinetic type, palette.
  1. **UI/notification reveal (UI-first):** frame 0 is a phone lock screen with a push notification that clearly comes from the app, such as "You've been ranked #14 in [City]" or "Challenge received", with the gold rank badge. The notification slides in from the top within about 6 to 8 frames. This matches the Duolingo pattern of turning product state changes (streaks, leaderboards) into hero moments, and it shows the product within 3 s, per TikTok.
  2. **Big number/kinetic statement:** frame 0 is one huge word or number, such as "RANKED." or "#1", already on screen (not fading in from black), which then gets slammed or replaced on a beat. This fits the thesis finding that text-first openings won attention, and it works with sound off.
  3. **In-media-res freeze plus scale surprise:** frame 0 is an extreme close-up of a shuttlecock frozen centimetres from the racket face (or a giant shuttle filling the frame), and the "camera" pulls out or the shuttle releases at ~0.5 s. Object-led, no full-body character needed.
  4. **Split screen:** "club player" against "everyday player" halves, with one side lit in gold, sets up the core message ("ranked matches without joining a club") in a single frame.
- Do not open on a fade-in from black or navy. The frame must be legible at frame 0, because the poster/first frame is what scrollers see. This inference comes from the "poster frame" logic and the 3-second guidance; no source in these notes gives a primary study on fades.

### Gaps
- I found no sourced, frame-level breakdowns of first frames for Monzo, Revolut, Strava, chess.com, Calm or Notion animated ads, or for Giant Ant or Ordinary Folk work. Searches returned studio portfolio pages without opening-shot descriptions.
- I found no primary performance data comparing opener types (UI reveal against kinetic type against character action) for animated ads specifically.
- The contents of Motion's "3 jobs of a hook" talk were not retrieved (redirect).

## 2. Why do 2D cutout or puppet-rig characters look awkward, how do animators fix it, and how should a smash or jump smash be posed?

### Takeaway
Cutout characters look mechanical when every part hits its key on the same frame, when poses are mirrored or "twinned", when the hips and shoulders do not counter-rotate to shift weight, and when a single cycle loops with no variation. The fixes are offsetting and staggering keys (overlap and follow-through), breaking symmetry, contrapposto, tilting lines away from the frame axes, and swapping drawn parts for hands, feet and faces. For a smash, biomechanics says the visual story is backswing to a racket low point, then a fast proximal-to-distal whip (shoulder internal rotation, then pronation and wrist), with contact at the highest point in front of the body.

### Cited Findings
**Why it looks stiff**
- Stiffness often comes from every body part hitting its keyframes at once. Tony White's *Animator's Workbook* notes this as a common beginner mistake, in 2D or 3D. Overlapping action's core idea is that "not everything in an action... will move (or stop) at the same time." — [Tony White, Animator's Workbook (O'Reilly), "Overlapping Action"](https://www.oreilly.com/library/view/tony-whites-animators/9780240813073/xhtml/18_Chapter10.xhtml); [Wikipedia: Follow through and overlapping action](https://en.wikipedia.org/wiki/Follow_through_and_overlapping_action)
- Animation Mentor advises: when things look stiff or mechanical, "analyze the action and look for any opportunities—both large and small" for overlap, drag and follow-through. — [Animation Mentor blog](https://www.animationmentor.com/?p=4645)
- Lighter, flexible parts (hair, cloth, tails) show more follow-through and settle after the body stops. Heavy or rigid parts show less. — [Fiveable 2D Animation Unit 7](https://library.fiveable.me/2d-animation/unit-7)
- Animation Mentor's graph-editor tip: avoid completely flat tangents, since a slight angle keeps a held pose subtly alive. This is written for 3D but carries over to eased tweens. — [Animation Mentor blog](https://www.animationmentor.com/?p=4645)
- **Twinning:** when both hands and both feet mirror each other exactly, "the character is going to look incredibly stiff and robotic." The fix is to offset one arm, hand or leg. — [Animation Mentor](https://animationmentor.com/?p=4836); [Animator Island: Defining the Art: Twinning](https://www.animatorisland.com/defining-the-art-twinning/)
- **Weight shift:** counter-rotating the hips and shoulders (contrapposto) creates natural weight shift. A Lynda course on 2D animation: move the hips one way and the shoulders the other, "It doesn't have to be a lot." — [Lynda, Animating in 2D: Loosening Up (twin/torque lessons)](https://www.lynda.com/3D-Animation-tutorials/Loosen-torque/777377/788690-4.html)
- Poses whose lines run parallel to the frame edges look stiff, so add tilt and flow lines. "Poses that are static, are balanced. Action poses are unbalanced." — [Animation Mentor newsletter](https://newsletters.animationmentor.com/newsletter/0307/feature_geek.html); [Lynda, Balance and symmetry in poses](https://www.lynda.com/Animation-tutorials/Balance-symmetry-poses/134617/159429-4.html)
- Animators prefer asymmetrical poses (Mickey examples from *The Illusion of Life*), as recent blog summaries discuss (Aug–Sep 2025). — [Escape Studios Animation blog, Aug 2025](https://escapestudiosanimation.blogspot.com/2025/08/why-animators-avoid-symmetrical-poses.html)

**Cutout-rig specifics (Godot cutout docs, applicable to any SVG transform rig)**
- In cutout rigs, mostly only rotation needs to change; location and scale are rarely used. Stagger new rotation keys so they "begin and end at different times" from existing scale keys, which builds overlap into the rig. — [Godot docs: Cutout animation](https://docs.godotengine.org/en/stable/tutorials/animation/cutout_animation.html)
- Use a rest pose as the clean default. Use IK for extremities (hands, feet) for natural poses. Fix part-overlap sorting with z-ordering. — [Godot docs: Cutout animation](https://docs.godotengine.org/en/stable/tutorials/animation/cutout_animation.html)
- Hybrid approach: "cel animation can be used selectively for complex parts such as hands, feet, changing facial expressions" in an otherwise cutout rig. — [Godot docs: Cutout animation](https://docs.godotengine.org/en/stable/tutorials/animation/cutout_animation.html)
- A well-built rig reduces the effort needed for follow-through. Moho tutorials by Víctor Paredes (Cartoon Saloon) cover elastic interpolation for overlap, and Toon Boom Harmony's Deform tool can mesh-deform for follow-through. — [CG Wire blog](https://blog.cg-wire.com/follow-through-overlapping-action); [search summary of Fiveable / Moho resources](https://library.fiveable.me/2d-animation/unit-7)

**Badminton smash and jump-smash biomechanics (for pose keys)**
- A 2024 study (PMC10834085) splits the jump smash into a **backswing phase** (preparation until the racket's lowest point, RLP) and a **frontswing phase** (RLP until shuttle contact). I could not read the full text (captcha), so the definitions come from the search abstract. — [PMC10834085](https://pmc.ncbi.nlm.nih.gov/articles/PMC10834085)
- Proximal-to-distal contributions to racket-head speed (Liu et al.): shoulder internal rotation about 66%, forearm pronation about 17%, wrist palmar flexion about 11%. — [search summary citing Liu et al.; see Frontiers in Bioeng. 2025](https://www.frontiersin.org/journals/bioengineering-and-biotechnology/articles/10.3389/fbioe.2025.1609911/pdf)
- A 3D analysis of the forehand smash found that the last joint rotations before contact ran ulnar flexion, then palmar flexion, then pronation, with pronation closest to contact (Japan J. Phys. Ed.; date given as 1993 on J-Stage, 1995 in a later review). — [J-Stage](https://www.jstage.jst.go.jp/article/jjpehss/38/4/38_KJ00003391958/_article/-char/en)
- King et al. (2020): greater shoulder internal rotation at contact correlated with higher shuttle speed in the jump smash. — [Applied Sciences 10:1248 (2020)](https://oars.uos.ac.uk/1188/1/applsci-10-01248.pdf)
- 2025 work on elite Malaysian players: consistent high smash speed ties mainly to timing variables, with pronation and wrist flexion contributing during acceleration. — [Applied Sciences 15(2):844 (2025)](https://mdpi.com/2076-3417/15/2/844)
- Jump height affects the smash and the subsequent landing pattern. — [IJRSS: importance of jump height for the badminton smash and landing](https://revistaseug.ugr.es/index.php/IJRSS/article/view/36981)
- Coaching cues: hit at the highest point of contact and "flick down your wrist". Accelerate through contact (racket acceleration correlates r=0.897 with shuttle speed in one study). Transfer weight from the rear foot to the front foot. The racket arm crosses the body on follow-through, then the player recovers quickly to ready. — [ActiveSG Circle: Delivering a deadly smash](https://www.activesgcircle.gov.sg/learn/badminton/delivering-a-deadly-smash-it-is-all-in-the-technique); [Sportplan: Forehand smash](https://www.sportplan.net/community/Badminton/General/Forehand-Smash-7649367.jsp); [UVic overhead clear and smash sheet](https://web.uvic.ca/~thopper/WEB/452/Units_2010/SteveRoxie/EPHE452/Overhead_Clear_Smash.html)
- BWF has published coverage of jump-smash research ("Study Sheds More Light on Jump Smash"); I did not read the contents. — [BWF development](https://development.bwfbadminton.com/pt/?p=6256)

### Inferences
- **Diagnosis of the current opener, from the principles above:** a *repeated* smash loop is the textbook mechanical-cycle problem: identical keys every pass and no variation. It is likely compounded by every limb rotating on the same frames, too little hip/shoulder counter-rotation, and a torso and neck that stay rigid while the arm swings.
- **Implementable pose keys for a single (not looped) jump smash, at 30 fps, in about 1.0 s.** These are an animator's interpretation of the cited phases. The frame counts are craft conventions, not sourced numbers.
  1. **f0–8, ready/anticipation:** side-on stance, racket-side foot back, knees bent, non-racket arm raised and pointing up at the shuttle, racket up behind the head. The chest is turned away from the net. The hips and shoulders tilt *opposite* ways (contrapposto), and no limbs are mirrored.
  2. **f8–12, crouch (anticipation for the jump):** the body drops 4–8% of its height; squash the torso slightly.
  3. **f12–16, takeoff and backswing to RLP:** the body rises and stretches. The elbow is high and the racket head drops behind the back to its lowest point, which is the key "loaded" silhouette (backswing ends at RLP, per PMC10834085). The torso starts rotating toward the net *before* the arm moves. That lead is the proximal-to-distal overlap.
  4. **f16–19, frontswing whip:** the hips lead, then the shoulders, upper arm, forearm (pronation) and racket, each starting 1 frame after the one before. Use 2–3 very fast frames with a motion smear or arc trail on the racket. Contact sits at the highest point, in front of the body.
  5. **f19–25, contact accent and hold:** a short freeze or near-hold on contact, with an impact flash, a shuttle speed-line and a camera shake of a few pixels. This is the moment to land the type beat.
  6. **f25–40, follow-through and landing:** the racket arm crosses the body toward the opposite hip, the non-racket arm pulls down, and the hair/shirt/racket strings overshoot and settle 2–4 frames *after* the body stops (follow-through on light parts). The landing squashes on contact with the floor, then the player recovers.
- **SVG rig rules:** animate rotation only on limb groups. Offset every child joint's keys by 1–2 frames from its parent. Ease out of anticipation and ease into holds. Never use linear easing on organic parts. Give the head/neck a counter-rotation of a few degrees against the torso. Swap hand shapes (open grip, then tight fist on contact) rather than rotating one hand graphic. If the character must repeat, vary each pass (timing ±2 frames, a different angle) or cut away before the second pass.
- **Clarity:** pose silhouettes so the racket and arm read against the background. In a navy palette, a gold racket or shuttle trail against navy would keep the key line readable.

### Gaps
- The full text of PMC10834085 (phase durations in ms and joint angles) was not accessible. Durations above are not sourced.
- I found no source on scissor-kick landing mechanics or exact jump-smash phase durations in milliseconds.
- The Animator's Survival Kit timing charts (frame counts for anticipation and holds) were not retrieved. Frame counts above are convention, not cited.

## 3. When should a character be avoided altogether, and what are the tradeoffs of faces versus no faces?

### Takeaway
Faces, including animated ones, reliably attract early attention and support brand lift. A *badly animated* face or body works against you, because the awkwardness becomes the first thing people see. With limited character-animation polish, object-led, UI-first or close-up hooks (shuttle, racket, hands, feet, phone) sidestep the problem and can still bring in a face later, once the hook has landed.

### Cited Findings
- An eye-tracking study (Frontiers in Psychology, 2017) found that ads with a human face got more looking time, that animated faces beat static banners, and that a face gazing toward the product raised attention to the product. — [PMC5454066](https://pmc.ncbi.nlm.nih.gov/articles/PMC5454066)
- Guido et al. (2018, *Journal of Advertising Research*): ads with faces or face-like objects (pareidolia) were recognized more often, but the advantage *shrank* as exposure time grew. This was tested at 0.5–3 s exposures on print-style ads. — [Guido et al. 2018](https://ricerca.unich.it/bitstream/11564/711423/2/Guido_et_al._2018_JAR.pdf)
- Google's analysis of YouTube skippable ads found that a recognizable face in the first 5 s, especially a smiling one, was associated with higher viewership and brand lift. — [Think with Google](https://business.google.com/uk/think/marketing-strategies/creating-youtube-ads-that-break-through-in-a-skippable-world/)
- A small 2025 TikTok eye-tracking thesis found that text-first openings drew attention more often than human faces (n=20, not peer-reviewed). — [Giuzio, U. Twente](https://essay.utwente.nl/fileshare/file/109005/Daphne_Giuzio_MSc_Thesis.pdf)
- Where rigs struggle (hands, feet, facial expressions), practitioners swap in hand-drawn parts rather than relying on the rig. These are exactly the body parts a close-up exposes. — [Godot docs: Cutout animation](https://docs.godotengine.org/en/stable/tutorials/animation/cutout_animation.html)
- Duolingo's TikTok-winning work leaned on POV content. — [TikTok Ads case study: Duolingo](https://ads.tiktok.com/business/en/inspiration/ad-awards-duolingo-case-study)

### Inferences
- **Avoid a full-body character in frame 0 when** it cannot be animated with real overlap and weight in the time available, or when the message is about a *system* (rankings, matchmaking, no club needed) that UI shows better than a body does.
- **Middle ground:** use a POV through the player's eyes (a racket rising into frame from below, a shuttle dropping toward camera), or tight crops (a hand gripping the racket, a shoe squeaking into a lunge, a shuttle cork). These crops need only 1–3 rig parts and hide stiffness. The Duolingo POV precedent and the hybrid-cel advice above both support this.
- **Faces:** since faces help early attention and brand lift (Google, Frontiers), but only if they look good, bring in the player's *reaction face* (for example, seeing their rank go up) at around 1.5–3 s, after the hook, instead of a whole-body action loop at frame 0. A face looking *toward* the phone or UI should steer attention to the product (the 2017 gaze finding).
- Guido et al.'s decaying face advantage suggests that a face is a hook device, not a substitute for a hook message.

### Gaps
- I found no peer-reviewed test of animated against live-action faces in short-form *video* specifically.
- I found no data on stylized or no-face characters (for example, Headspace's faceless geometric shapes) against detailed faces for ad performance.

## 4. How do kinetic-typography hooks perform, and what are the typographic best practices for mobile (size, words per screen, safe zones, contrast)?

### Takeaway
Kinetic type is widely recommended for sound-off feeds and the first seconds, but I found no rigorous performance data. Sources agree that it amplifies a strong line and exposes a weak one. Keep text inside the platform-agnostic centre zone of a 1080×1920 canvas, roughly 900×1400 px, clear of the top ~260 px, the bottom ~320–370 px and the right ~120 px. TikTok publishes its own safe-zone files, and the pixel margins in third-party guides are estimates.

### Cited Findings
- Kinetic type gives viewers "a visual path to follow, especially during the first seconds when drop-off is highest". Animated text matters because many people watch with sound off. Put the strongest animated text in the first two seconds. These are vendor/blog sources. — [Influencers-Time, kinetic typography for short-form](https://www.influencers-time.com/boost-short-form-video-engagement-with-kinetic-typography-3/); [NemoVideo: Kinetic typography for product ads](https://www.nemovideo.com/blog/kinetic-typography-product-ads)
- Execution risk: brands see weak results "not because the tactic fails, but because the text treatment creates friction". Kinetic text "will only make the weakness more visible if the underlying script is vague". — [Influencers-Time](https://www.influencers-time.com/?p=35083); [NemoVideo](https://www.nemovideo.com/blog/kinetic-typography-product-ads)
- DesignRush frames typography-animation retention around an "8.25 seconds" attention window. This is a blog claim and is unverified. — [DesignRush](https://www.designrush.com/best-designs/video/trends/8-25-seconds-to-impress-typography-animation-examples-that-maximize-viewer-retention)
- Most people scroll TikTok with sound off at first, and a strong text hook can get them to turn sound on. On-screen captions add a second layer of processing in the first 3 s. This is vendor guidance. — [Opus Clip, first 3 seconds 2026](https://www.opus.pro/blog/viral-tiktoks-first-3-seconds-2026)
- **Safe zones on 1080×1920 (PostPlanify, Jan 2026, updated Nov 2026; their own estimates, not cited to the platforms):**
  - TikTok organic: top 108, bottom 320, left 60, right 120, which leaves 900×1492.
  - TikTok ads: bottom 370, which leaves 900×1442.
  - Instagram Reels: top 210, bottom 310, right 84, which leaves about 996×1400.
  - YouTube Shorts: top 120, bottom 300 (360 with the description expanded), right 96, which leaves about 984×1500.
  - Universal: 900×1400 centred, leaving 260 top, 320 bottom, 90 left and 90 right.
  - Captions can take 250–350 px at the bottom.

  — [PostPlanify safe zones 2026](https://postplanify.com/blog/social-media-safe-zones-2026-complete-guide)
- TikTok doesn't publish a pixel-perfect safe zone in prose. Guides differ (for example, keep text out of the bottom 270 and right 100 px, or keep it between x 60–960 and y 108–1600). Dynamic Island iPhones lose about 40 px more at the top. TikTok's ad specs page offers downloadable safe-zone files (unverified). — [Ignite Social Media](https://www.ignitesocialmedia.com/content-creation/what-are-the-safe-zones-for-tiktoks-and-instagram-reels/); [Emplifi TikTok ad specs](https://emplifi.io/resources/blog/tiktok-ad-specs); [RightBlogger safe-zone template](https://rightblogger.com/blog/tiktok-safe-zone-template)

### Inferences
- For a hook statement, put **1–4 words per beat**, each beat held long enough to read. Use a heavy weight (extra-bold sans) in white or gold on navy for high contrast. Avoid gold-on-light-blue unless an outline or shadow separates them. Words-per-screen and size numbers are craft convention; I found no sourced minimum font size.
- At a 1080 px width, a hook word set at about 110–160 px cap size (roughly 10–15% of the width) reads clearly on a phone. This is unsourced convention; validate it on a device.
- Put the hook line in the **upper-middle third** (about y 300–900) so it avoids both the top UI and the bottom caption/CTA stack. This also supports the user's earlier feedback that content was "too crowded at the top". Keep the player or UI centred and lower (y 900–1500), with nothing important below y ~1550 or right of x ~960.
- Use kinetic type that *does something semantic*: slam or scale on the impact frame, swap a word ("club?" changing to "ranked."), or let the shuttle knock a word off. Animation that only looks decorative adds the friction the sources warn about.

### Gaps
- I found no rigorous, primary-data A/B results on kinetic type against static captions in hooks.
- I found no official platform minimum font sizes for overlay text.
- The official TikTok, Instagram and YouTube safe-zone files themselves were not inspected.

## 5. Pacing: how fast should the first change or cut happen, and how should sound support the first second?

### Takeaway
Platform guidance sets the outer bounds (proposition within 3 s, hook within 6 s), and practitioners judge "hook retention" on whether people watch past 2 s. So something must visibly change within the first ~0.5–1 s, and the core claim must be readable by ~2–3 s. I found no reliable sourced guidance on sound-design specifics (whoosh, impact, record scratch) for ad hooks.

### Cited Findings
- TikTok: hook within the first 6 s using suspense or surprise. Proposition within 3 s. — [TikTok Ads Help](https://ads.tiktok.com/help/article/creative-best-practices); [Teleprompter quoting TikTok for Business](https://teleprompter.com/blog/tiktok-3-second-rule)
- Track whether viewers make it past the first 2 s. The hook must deliver its core impact within 3 s. — [search summary of Captions.ai hook guide](https://captions.ai/help/guides/marketing/hook-writing); [NemoVideo](https://www.nemovideo.com/blog/kinetic-typography-product-ads)
- Some argue that compelling openers or pattern interrupts in the first 3 s drive more engagement than trending sounds. This is a creator-side quote. — [Loomly: TikTok algorithm](https://www.loomly.com/blog/tiktok-algorithm)
- Sound-off is common, so the visual hook must work without audio. — [Influencers-Time](https://www.influencers-time.com/boost-short-form-video-engagement-with-kinetic-typography-3/)
- An unsourced claim: songs with lyrics increase ad recall by 2% over instrumentals. — [search summary, TikTok best-practice blogs](https://sovran.ai/blog/tiktok-creative-best-practices)
- Duolingo's Super Bowl brief ("create a WTF moment") shows a deliberate pattern-interrupt approach to an opening. — [Figma blog](https://www.figma.com/blog/the-anatomy-of-duolingos-super-bowl-ad/)

### Inferences
- **A suggested first 2 s at 30 fps.** These are implementable, unsourced timings derived from the 2–3 s guidance.
  - **f0:** a legible poster frame (UI notification, big word, or a frozen shuttle). No fade-in.
  - **f3–10 (≈0.1–0.33 s):** the first motion, such as a notification sliding in, a shuttle releasing, or a fast push-in.
  - **f15–24 (≈0.5–0.8 s):** the first hard change (a cut, word swap or impact), synced to a sound hit.
  - **f30–60 (1–2 s):** the core claim on screen ("Ranked matches. No club needed."), held at least ~0.8 s to read.
  - Keep changes on screen to every ~0.5–1 s through the first 3 s.
- **Sound (sound-on viewers):** a short riser or whoosh into f0–10, a punchy impact (racket crack or shuttle "thwack") exactly on the contact or slam frame, then a tight bass hit when the claim lands. A record scratch only fits if the visual "breaks" a cliché, for example the "same court, same faces" club scene freezing and scratching. These are inferences; I found no sourced data.
- Because the visuals must work silently, put every sound accent on a visible event (impact frame, word slam, UI ping) rather than letting audio carry meaning alone.

### Gaps
- I found no credible sourced guidance or data on specific sound-design devices (whoosh, impact, record scratch) in the first second of short-form ads.
- I found no sourced optimal "time to first cut" figure in ms. The 0.5–1 s guidance above is inference from the 2–3 s platform and practitioner thresholds.
