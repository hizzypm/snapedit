# SnapEdit — 60-Second Flagship Promo Video Specification

> **Role:** Act as a Principal Motion Designer and Creative Technologist (Apple-level craft).
> **Objective:** Rebuild the SnapEdit 16:9 promo video (`1920×1080`, `60fps` or `30fps`, **60 seconds total**) from a sluggish screen-recording style into a crisp, tactile, flagship product film.

---

## 1. Critical Bugs to Fix Immediately

Before implementing new scenes, eliminate every defect present in the previous cut:

1. **Intro Copy Logic Error (`00:02`):**
   * *Previous bug:* Crossing out `"all night"` and replacing it with `"a snap"` made the sentence read `"Editing a reel shouldn't take a snap."`
   * *Fix:* Pivot cleanly to **"Editing a reel shouldn't take all night."** $\rightarrow$ strike-through snaps across *"shouldn't take all night."* $\rightarrow$ crisp, tactile snap into **"Just a snap."**
2. **Logo Entry & Layering Bleed (`00:03–00:05`):**
   * *Previous bug:* Flat black expanding circle wipe, low-contrast dark-gray tagline on black, and the giant `"SnapEdit"` logo/title bleeding through the dimmed backdrop of the app modal.
   * *Fix:* Replace the circle wipe with an optical depth-of-field logo reveal. Unmount/clear the intro layer completely before the browser workspace rises into frame.
3. **Reactive, Lagging Camera & Clipped Modals (`00:10`, `00:19`, `00:29`, `00:37`):**
   * *Previous bug:* Modals (Auto-captions, Remove silences, Edit with Claude, Export) opened 50–70% cut off at the edge of the screen because the camera was still zoomed into the trigger button.
   * *Fix:* Enforce **Predictive Camera Movement** (detailed in Section 2).
4. **Dead Frames & Empty Canvas (`00:21`, `00:32`):**
   * *Previous bug:* After closing modals, the camera sat zoomed into the empty lower half of the beige preview card with nothing happening.
   * *Fix:* Enforce the **Zero-Idle Rule**—every frame must have active UI motion, playhead movement, or subtle camera drift.
5. **Missing Visual Payoff (`00:33–00:35`):**
   * *Previous bug:* Claude ticked off 3 notes (*"warmer caption color"*, *"make the logo bounce more"*, *"speed this part up"*), but the video never showed the actual visual changes on the preview canvas.
   * *Fix:* Push directly into the preview canvas after Claude finishes so viewers visibly see the captions shift warmer and the animation bounce.

---

## 2. Motion Design System & Physics (The "Apple" Standard)

Do **not** use linear easing or slow, floaty `ease-in-out` camera pans. Enforce the following exact parameters across the entire composition:

### A. Spring Physics & Curves
* **Camera Zooms & Pans:** Critically damped spring (`mass: 0.8`, `stiffness: 180`, `damping: 24`) or `cubic-bezier(0.16, 1, 0.3, 1)`.
  * Max duration for a zoom/pan: **350ms–550ms**.
* **UI Modals & Popovers:** Snappy scale-in (`0.94 -> 1.00`) + opacity (`0 -> 1`) over **220ms–280ms**.
* **Cursor Movement:** Smooth, human-like arc paths (quadratic Bézier, not straight robotic lines) with a crisp micro-scale click compression (`1.0 -> 0.85 -> 1.0` over `120ms`).

### B. Predictive Camera Rule (Non-Negotiable)
* **Never let a modal open outside the viewport bounds.**
* Whenever a click triggers a centered modal, begin animating the camera scale/pan back toward center **150ms–200ms BEFORE** the modal mounts, so the modal lands dead-center in frame the exact millisecond it appears.

### C. Optical Typography Entrance
* All hero headlines must enter with optical depth—never a flat fade:
  * `opacity: 0 -> 1`
  * `transform: translateY(24px) -> translateY(0px)`
  * `filter: blur(14px) -> blur(0px)`
  * Slight letter-spacing compression (`tracking` tightening by `0.02em` as it settles).
  * Stagger per word by **40ms**.

### D. 3D Stage & Depth
* Wrap the browser/app window in a `perspective(1400px)` container.
* Apply subtle, physically grounded `rotateX` (`0deg` to `3deg`) and `rotateY` (`-3deg` to `3deg`) tilts when panning across left/right panels so it feels like a physical camera gliding over glass rather than a flat 2D crop.
* Maintain a soft, multi-layered ambient drop shadow under the app window so cream-on-cream edges always separate cleanly.

### E. Zero-Idle Rule
* No frame may remain static for more than `0.8s`. During reading beats, apply a continuous micro-camera drift (`scale: 1.00 -> 1.025`) or keep the timeline playhead / waveform subtly active.

---

## 3. 60-Second Scene-by-Scene Blueprint (`0:00 – 1:00`)

### Scene 1: The Hook (`0:00 – 0:05`)
* **Background:** Warm off-white / cream (`#F7F5F0`) with ultra-subtle radial vignette.
* **Action:**
  * `0:00.0`: **"Editing a reel shouldn't take all night."** enters word-by-word with the optical blur-to-sharp focus pull.
  * `0:02.4`: A crisp, tactile coral/orange strike-through snaps across *"shouldn't take all night."*
  * `0:03.2`: The old line clears smoothly as **"Just a snap."** drops in with a vibrant warm yellow highlight pill (`#FFD426`), accompanied by a subtle micro-bounce.

### Scene 2: Hero Logo & 3D App Reveal (`0:05 – 0:10`)
* **Transition:** Clean cross-dissolve / depth pull—**no black circle wipe**.
* **Action:**
  * `0:05.0`: The **SnapEdit** icon scales in from a soft depth-of-field blur (`blur(16px) -> 0px`, `scale: 0.85 -> 1.0`) with a subtle specular light sweep across the icon surface.
  * `0:06.2`: High-contrast lockup: **SnapEdit** + crisp, readable subtitle: *"The reel editor that works with Claude."* (ensure `>= 4.5:1` contrast ratio).
  * `0:08.0`: The logo lockup cleanly lifts/fades out **completely** (zero bleed) as the full SnapEdit browser window rises into frame with a 3D tilt (`rotateX: 8deg -> 0deg`, `scale: 0.92 -> 1.0`).

### Scene 3: Instant Browser Setup (`0:10 – 0:18`)
* **Framing:** Centered on the Welcome Modal (*"Edit reels in your browser."*).
* **Action:**
  * `0:10.5`: Confident push-in (`scale: 1.0 -> 1.15`) on the modal.
  * `0:12.5`: Cursor glides smoothly to **"Try the sample"** and clicks.
  * `0:13.2`: Modal dismisses; camera smoothly widens (`scale: 1.15 -> 1.0`) to reveal the full, uncropped workspace.
  * `0:14.0 – 0:18.0`: Show a dynamic, high-contrast vertical reel loaded in the center canvas (avoid a dead static screen—keep the playhead moving slightly so the workspace feels alive).
  * **Lower-third pill:** `Your video, right in the browser`

### Scene 4: One-Click Auto-Captions (`0:18 – 0:28`)
* **Action:**
  * `0:18.0`: Fast, snappy zoom (`350ms`) to the left sidebar `+ Auto-captions` button.
  * `0:19.2`: Cursor clicks `+ Auto-captions`. **Predictive camera** immediately begins panning/widening `150ms` prior so the Auto-captions modal lands dead-center in frame.
  * `0:21.0`: Cursor clicks **Generate captions**.
  * `0:22.0`: Cut/glide to a **tight macro shot of the timeline** as the caption pills cascade onto the `Text` track (`+ 11 captions added` toast pops cleanly).
  * `0:24.0 – 0:28.0`: Smooth upward glide to the vertical preview canvas. Playhead runs; words light up dynamically in sync with speech (*"THIS IS SNAPEDIT. DROP IN YOUR..."*).
  * **Lower-third pills:** `Auto-captions in one click` $\rightarrow$ `Words light up as you speak`

### Scene 5: Silence Removal (`0:28 – 0:36`)
* **Action:**
  * `0:28.0`: Snappy pan to `Remove silences` in the left panel. Click.
  * `0:29.2`: **Predictive pan** centers the *Remove silences* modal (`Gentle | Normal | Tight`).
  * `0:30.5`: Show the red/striped pause markers highlighted on the timeline directly beneath/behind the modal (`Found 4 pauses · Cutting them saves 5.0s: 15.1s -> 10.1s`).
  * `0:32.0`: Click **Remove pauses**. Camera immediately drops tightly onto the timeline so viewers watch the striped gaps collapse and the caption pills snap tightly into sync—**zero dead frames**.
  * **Lower-third pills:** `Cut the awkward pauses` $\rightarrow$ `Shorter. Captions stay in sync.`

### Scene 6: The Claude Workflow + Visual Payoff (`0:36 – 0:49`)
* **Action:**
  * `0:36.0`: Tight, clean framing on the **Claude Notes** panel (bottom-left).
  * `0:37.0 – 0:41.0`: Rapid, satisfying typing and adding of 3 timestamped notes:
    1. `0:00` — *"warmer caption color"*
    2. `0:02` — *"make the logo bounce more"*
    3. `2:10-2:40` — *"speed this part up"*
  * `0:41.5`: Cursor clicks **Send 3 notes to Claude**. **Predictive pan** centers the *"Edit with Claude"* modal cleanly (`Copy brief for Claude` / Live sync with Claude Code).
  * `0:44.0`: Modal closes; camera frames the Notes panel + Preview canvas together. Toast pops: `✓ Claude finished 3 notes — preview updated`. All 3 notes tick off to Done.
  * `0:45.5 – 0:49.0`: **The Hero Payoff:** Camera pushes straight into the preview canvas. Viewers visibly see the caption highlight shift to a warmer tone and the logo animate with a crisp, springy bounce.
  * **Lower-third pills:** `Leave notes for Claude as you watch` $\rightarrow$ `Works with Claude on any plan` $\rightarrow$ `✓ Claude ticks each note off`

### Scene 7: One-Click MP4 Export (`0:49 – 0:55`)
* **Action:**
  * `0:49.0`: Clean pan to `Export` (top-right). Click.
  * `0:50.0`: **Predictive pan** centers the Export modal (`1080×1920 · MP4`). Zero clipping.
  * `0:51.0`: Cursor clicks **Render video**. Progress bar glides smoothly from `0% -> 100%` (`Done — sample.mp4 downloaded`) with a subtle checkmark micro-animation.
  * **Lower-third pill:** `Export an MP4 and post`

### Scene 8: Outro Lockup (`0:55 – 1:00`)
* **Action:**
  * `0:55.0`: The browser window smoothly recedes (`scale: 1.0 -> 0.92`, `opacity: 1 -> 0`, `blur: 0px -> 10px`).
  * `0:56.0`: The SnapEdit icon settles center-frame, followed by the optical blur-to-sharp reveal of:
    * **Edit reels in your browser.**
    * `Auto-captions · Remove silences · Notes for Claude`
    * High-contrast pill: **`hizzypm.github.io/snapedit`**
    * Sub-caption: `Free · Private · No sign-up`
  * `0:59.0 – 1:00.0`: Gentle micro-drift hold to end.

---

## 4. Implementation Checklist for Opus

When generating or refactoring the code (Remotion / React / Canvas):
- [ ] Verify total duration is exactly **60 seconds** (`1800` frames @ `30fps` or `3600` frames @ `60fps`).
- [ ] Ensure every camera keyframe is computed relative to the target element's bounding box so **no modal or tooltip is ever clipped**.
- [ ] Replace all `ease-in-out` or `linear` camera transitions with spring physics (`mass: 0.8, stiffness: 180, damping: 24`).
- [ ] Apply the `blur(14px) -> blur(0px)` + `translateY(24px -> 0)` entrance to the intro headline, logo lockup, and outro headline.
- [ ] Ensure the lower-third caption pills have consistent vertical placement, crisp pill padding, and smooth spring enter/exit transitions.
- [ ] Confirm the audio track is cleanly synced (subtle tactile UI clicks, soft snap on `0:03.2`, clean background beat) with no unrelated voiceover tracks.