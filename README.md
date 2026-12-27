# 🪔 Pandal Rush — Durga Puja Night

A complete, original, playable **festival browser game** built for the
**Coding in Christmas — Festival-Based Game Development Challenge**
(Unstop Igniters Club, SRM University-AP), Round 2, 27 December 2026.

![Play](https://img.shields.io/badge/play-live-brightgreen) ![Stages](https://img.shields.io/badge/stages-5-orange) ![Assets](https://img.shields.io/badge/external_assets-0-blue) ![License](https://img.shields.io/badge/license-MIT-yellow)

**▶ Play it live:** https://basak-works.github.io/pandal-rush/
*(No build step, no dependencies — or just open `index.html` locally.)*

> **Mechanic:** collect offerings *on the synthesized dhak beat* — combo,
> Fever Mode and score all ride the rhythm; off-beat grabs decay your combo.
> **Culture:** five real nights of Kolkata's Durga Puja (Shashthi → Dashami),
> dhunuchi keeper, code-drawn Durga idol, crowd-wave boss surges.
> **Test it in 60s:** press **👀 Judge Tour: Ashtami** on the title screen —
> Fever nearly full, a guaranteed conch waiting, first crowd wave in ~4 seconds.
> Or run `node tests/qa.mjs`.

## 🎯 The pitch (30 seconds)

**Beat-synced survival in a festival street.** You are the dhunuchi
keeper at Kolkata's Durga Puja. Offerings are worth more — and your
combo grows — only when you collect them **on the dhak drum beat**.
Off-beat grabs decay your combo. Fill the Fever meter for double
points, spin the dhunuchi dance to scatter crowd surges, and survive
five nights (Shashthi → Dashami) of rising crowds, rain and
choreographed crowd-wave boss patterns. Every pixel is code-drawn
2.5D canvas art: fully articulated characters (faces, hair, kurta/sari
with cloth folds, two-segment arms, animated legs — the keeper carries
a smoking dhunuchi with glowing embers), a ten-armed Durga idol with
weapons, jewellery, chalchitra arch and lion vahana inside a pillared
pandal facade, perspective street with festival carpet, rangoli, lamp
posts and food/flower stalls. The static scene is pre-rendered to an
offscreen canvas so the detailed art still runs at 50+ FPS and every sound — dhak, kansar bell, conch,
chimes — is synthesized live with WebAudio. **Zero external assets.**

## 👀 Judge's 60-second tour

1. **Title** — press **👀 Judge Tour: Ashtami** (demo shortcut, score kept
   separate from best, no badges earned): you land on Ashtami with the
   Fever meter at 68/100, a guaranteed 🐚 conch on the street (extras may also spawn),
   and the first crowd wave ~4 s in. Normal Start begins at Shashthi.
   An on-screen checklist pill walks you through the three steps below.
2. **Step 1/3** — collect the 🐚 guaranteed conch: it blasts nearby
   revellers back (normally conches only join from Navami).
3. **Step 2/3** — collect offerings exactly as the beat bar hits its
   centre mark / the gold ring closes on the keeper's feet: combo
   rises, chime pitch climbs, and two on-beat collects fill the meter
   to **🔥 Fever Mode** (double points, golden trail).
4. **Step 3/3** — when the ⚠ crowd-wave warning fires (~2 s, wave at
   ~4 s: line / V / ring boss pattern), press **`Space`** / DANCE so
   the dance actually hits wave revellers — knockback scatters the
   surge and only a real wave hit completes step 3 (dancing at an
   empty street does not).
5. Finish the Ashtami goal, then try **🐢 Reduced motion**, **🔷 Shape
   cues**, the **🥁 audio-offset slider**, `P` pause, `M` mute — the
   end screen shows your score + **📣 Share Score** (badge toasts fire
   in normal runs; the tour earns none by design).

![Gameplay](screenshots/gameplay.png)
![Title screen](screenshots/title.png)
![Mobile](screenshots/mobile.png)

## 🎉 Festival theme — Durga Puja, Kolkata

Durga Puja is West Bengal's grandest festival: five nights of glowing
*pandals* (temporary temples), street food, new clothes, dhak drums and
joyful crowds hopping from pandal to pandal. You play the **dhunuchi
keeper**, carrying the sacred smoking incense burner. Across the five
nights — **Shashthi → Saptami → Ashtami → Navami → Dashami** — you gather
sacred light, sweets and marigolds while dodging crowd surges, keeping the
flame alive until the farewell dawn of Dashami: *"Asche bochor abar hobe"*
(she will return next year). Each stage opens with a real festival fact.

## 🎮 How to play

| Action | Keyboard | Touch / Mouse |
|---|---|---|
| Move | `WASD` / Arrow keys | Drag on the game |
| 💃 Dhunuchi Dance | `Space` / `Shift` | DANCE button / double-tap |
| Pause | `P` / `Esc` | Pause button |
| Mute | `M` | Sound button |
| Start / next stage | `Enter` | Buttons |

- **Collect** 🪔 lamps (50 pts), 🍮 sweets (30) and 🌼 marigolds (20) to
  reach each night's goal. **Navami/Dashami wrinkle:** a fourth offering
  joins — the rare 🐚 conch (shankha, 70 pts, ~18% of spawns; Judge Tour guarantees one on Ashtami, extras may spawn) — collecting it **blasts nearby revellers / the crowd wave back**, so the last two nights are not just faster, they reward hunting the conch.
- **Dhak-beat combo:** collect exactly on the drum beat (watch the beat bar
  at the bottom) to raise your multiplier up to **×8**. Missing the rhythm
  lets the combo fade.
- **Dodge the crowd:** bumping into a reveller costs a heart (you have 3,
  refilled each new night) and resets your combo.
- **Power-ups:** 🛡 Shield blocks one surge · 🧲 Magnet pulls offerings to
  you · ⏳ Slow-time calms the street.
- **🔥 Fever Mode:** on-beat collects fill the fever meter; full meter =
  8 seconds of **double points**, golden flame trail and a faster keeper.
- **💃 Dhunuchi Dance:** spin to knock revellers back (+25 each) with brief
  invulnerability — 3-second cooldown, shown on the dance meter.
- **⚠ Crowd-wave boss patterns:** from Ashtami, choreographed waves surge
  in — line sweeps, V formations and closing rings — with a 2-second
  warning. Dashami waves arrive every 15 seconds.
- **Rain** falls from Ashtami (heavy on Navami, light again on Dashami).
- Win by completing all five nights; lose if your hearts run out.
- **Off-beat collects decay your combo by 1** — rhythm is the game.
- The beat lands when the beat bar reaches its **centre mark**; the
  drum sound, HUD and collect window all agree on that instant.
  On-beat window: **wider early — ±16% Shashthi → ±14% Saptami → ±12% Ashtami → ±11% Navami/Dashami (~±90→±62 ms)** at the 560 ms dhak tempo; a ring contracts onto the keeper's feet and turns gold **ON BEAT** inside the window — the inner half is **🌟 PERFECT BEAT** (+15 bonus points, extra Fever charge).

### Controls & accessibility matrix

| Need | How |
|---|---|
| Move / dance / pause / mute | `WASD`/arrows · `Space`/`Shift` · `P`/`Esc` · `M` (touch: drag, DANCE button, deliberate double-tap) |
| Keyboard-only play | Start button is focused on load; `Enter` advances screens; stage/end buttons focus after a 650 ms delay **and only once a held `Space`/`Enter` is released** (key repeats are preventDefault-ed), so the original press can never skip them; buttons blur after click so `Space` always dances; focus rings visible |
| Reduced motion | 🐢 toggle (auto-on from OS `prefers-reduced-motion`): no shake, parallax, spin, bob or twinkle; fewer particles/fireworks |
| Colour-blind support | 🔷 Shape cues drawn **on top** of the art with a dark halo: offerings circle/triangle/square/**star (conch)**, power-ups diamond/hexagon/pentagon — every type has its own shape, colour is never the only signal |
| Screen reader | Canvas labelled; stage/pause/badge/result announced via ARIA live regions; HUD is decorative (`aria-hidden`) |
| Audio latency | 🥁 offset slider ±200 ms (persisted) shifts the on-beat window |
| Small screens | Responsive 16:9; portrait phones get a rotate hint plus compact non-overlapping HUD pills/meters/beat bar and a 48 px DANCE button, with the badge toast and Judge Tour pill below the game frame so they never cover the keeper, street or crowd-wave warning; landscape hides page chrome so the game fills the screen |

### Difficulty curve

| Night | Goal | Crowd | Speed | Rain | First wave | Wave repeat |
|---|---|---|---|---|---|---|
| Shashthi | 8 | 3 | ×1.00 | — | — | — |
| Saptami | 10 | 4 | ×1.15 | — | — | — |
| Ashtami | 12 | 4 | ×1.30 | light | 4 s | 26 s |
| Navami | 14 | 5 | ×1.45 | heavy | 4 s | 20 s |
| Dashami | 16 | 6 | ×1.65 | light | 3 s | 15 s |

Hearts refill to 3 each night. Wave revellers despawn after crossing
(14 s TTL) and total crowd is hard-capped, so the street can never
flood. Slow-time slows the crowd/street only — never the keeper, the
beat or your cooldowns. Hitboxes are forgiving: grazes don't hurt.

## ✨ Features & mechanics

| Feature | Detail |
|---|---|
| 🎉 5 festival stages | Shashthi → Dashami, rising crowd/speed/rain/goals, real festival fact each night |
| 🥁 Rhythm combo | Collect on the synthesized dhak beat, multiplier up to ×8 |
| 🔥 Fever Mode | Meter → 8s double points, golden trail, faster keeper |
| 💃 Dhunuchi Dance | Spin knockback move, +25/reveller, cooldown meter |
| ⚠ Boss waves | Line / V / ring crowd patterns with warning banner |
| 🛡🧲⏳ Power-ups | Shield, magnet, slow-time |
| 🎆 Visual wow | Detailed 2.5D characters (faces/hair/kurta-sari/animated limbs), keeper in red-and-gold with yellow marker + rim light against a cooler-coloured crowd, offerings always drawn on top, ten-armed idol (curved fan arms) + lion in pillared pandal, perspective carpet street, stalls, lamp posts, parallax, fireworks, pre-rendered static scene for 50+ FPS |
| 🔊 Synthesized sound | Dhak drum, kansar bell, conch shell, pentatonic chimes, crowd cheer — WebAudio, no audio files |
| ♿ Accessibility | Reduced-motion toggle (respects OS; kills shake/parallax/spin/bob/twinkle, cuts particles), colour-blind shape cues, focus rings + focus management, ARIA live announcements, zoom allowed |
| 📱 Mobile | Drag movement with feet-above-finger offset, compact portrait DANCE button, double-tap dance, responsive 16:9 |
| 📖 Tutorial | Quick-start chips on title + How-to-Play overlay with 6 mechanic cards |
| 🏅 Achievements | 8 persisted badges (First Light → Puja Complete) with unlock toasts |
| 📣 Share score | Native share sheet / clipboard fallback on the end screen |
| 🥁 Audio calibration | ±200 ms offset slider shifts the on-beat window for Bluetooth lag; master gain + limiter prevents clipping |
| ⚡ Performance | HiDPI backing store (DPR capped 1.5), cached gradients/HUD writes, particle + crowd caps, dt clamp, auto-pause when tab hidden |

- Fully **code-drawn art** on HTML5 Canvas — pandal, string lights,
  marigold garlands, food stalls, moon, crowd characters. Zero image assets
- Festival facts between stages; title, tutorial, stage, pause, win and
  game-over screens; best score saved locally
- `?demo=1` autopilot mode (used for automated play-testing & screenshots)

## 🛠 Tech stack

- **HTML5 Canvas** + vanilla **JavaScript** (no frameworks, no build step)
- **CSS3** for layout/HUD/screens
- **WebAudio API** for all sound synthesis
- Hosted on **GitHub Pages**

## 🏗 Architecture / project structure

```
pandal-rush/
├── index.html          # page shell, HUD, title/stage/end screens
├── style.css           # layout, HUD pills, screens, buttons
├── game.js             # entire game engine (see below)
├── screenshots/        # title, gameplay, mobile + social preview
├── tests/qa.mjs        # automated soak test (see Testing)
├── README.md
└── LICENSE             # MIT
```

`game.js` is organised in clear sections, documented at the top of the
file: stage/item data → WebAudio synth (voices → capped master gain →
compressor/limiter → destination; finished nodes disconnect) →
run/stage lifecycle & spawning → achievements → fixed-clamp update
loop (real-time timers vs slow-time world movement, beat tracking,
collisions, power-ups, particles) → parallax code-drawn rendering
(cached gradients, HiDPI transform) → keyboard/pointer input with a
focus guard. A read-only `window.__pandalRush` hook exposes state for
automated tests; extra QA controls exist only under `?demo=1`.

## 🚀 Install / setup / run

No installation needed.

```bash
git clone https://github.com/basak-works/pandal-rush.git
cd pandal-rush
# open index.html in any modern browser, or serve it:
python3 -m http.server 8000   # then visit http://localhost:8000
```

## ✅ Testing

Automated soak test is committed in [`tests/qa.mjs`](tests/qa.mjs)
(no dependencies; drives headless Chrome over CDP):

```bash
node tests/qa.mjs            # auto-detects Chrome/Chromium
CHROME=/path/to/chrome node tests/qa.mjs   # if yours is elsewhere
```

<details><summary>✅ 96/96 automated checks (click for coverage)</summary>
   
   Latest run: **96/96 checks passed** — demo autopilot, HUD visibility,
pause/resume/mute labels + ARIA, dance cooldown, all 5 stages,
crowd-wave hard cap, **audio actually connected to the speakers**
(`AudioNode.connect` instrumented before page load — a broken
limiter→master loop provably fails this check), **wave members survive spawn**
(direction-aware culling), Fever trigger, win + game-over paths,
badges, Play Again restart, audio-offset slider,
reduced-motion/shape-cue toggles, double-tap dance vs
steering-drag (no false trigger), **Judge Tour entry**
(Ashtami + Fever 68 + early wave, Restart exits tour), **Share Score
fallback status**, **street bounds** (300 sampled spawns: offerings
only y 235–485, power-ups only y 240–460 — never on the idol or sky;
keeper clamped y 168–478; an offering at head height is not
collected, one at the feet is), FPS ≥50 while playing (57 in latest
run; headless FPS varies with machine load), portrait
Start/**Judge Tour**/How-to/end-screen buttons fully on-screen
(portrait menus are full-viewport, safe-centred, dark radial),
landscape beat bar on-screen, **restart fully resets** collected +
power timers, **badge toast sits low** (never over the idol),
**shape-cue shapes all distinct** across offerings/power-ups,
**conch absent in normal play before Navami / present, collectable and blasting the wave back after**, **Judge Tour guaranteed conch**, **touch steering offset** (feet land above the finger), **autopilot `best.y+18` feet targeting**, **delayed stage/end focus + held-Space/Enter guard** (focus waits for release, repeats preventDefault-ed; the original press cannot skip screens; a fresh press still advances), **Judge Tour 3-step checklist** (conch → Fever → dance that actually hits the crowd wave — zero wave hits does not complete step 3), **portrait toast + tour pill below the game frame** (pill 12px, just under the frame), **tour pacing hold** (Ashtami clear waits for checklist, max +20s), **no stale tour pill on Navami+**, **footer best-score dot only when a best exists**, **keeper grounded** (feet, ground marker, pickup point and beat ring all on the same line), **badge toast wraps** instead of truncating, **no false Untouchable/Tour badges**, **DANCE keyboard click + no spawns under the button**, **portrait 48 px DANCE + non-overlapping HUD**, **reduced-motion toggle stops Fever pulse**, **beat window wider early (.16→.11)**, and
**zero console errors** on desktop + mobile.

Plus earlier bot verification (pass 6): crowd wave appeared in
**5/5 Ashtami autopilot runs**, and a full autopilot soak
Shashthi → Dashami **won** (score 4185, 1 heart left). Screenshots are
captured headlessly from the real game and visually inspected:
`title.png` = full title page (idol visible above the menu),
`gameplay.png` = full page in play, `social.png` = a distinct
canvas-only Dashami/Fever crop for link previews (not a copy of
gameplay), `mobile.png` = portrait phone gameplay with compact HUD/DANCE.

**Automated vs manual QA (honest):** the suite proves logic, layout,
audio-graph connection and error-freedom headlessly. It cannot hear:
beat-to-ear sync, volume balance and Bluetooth lag need a human ear
(that is what the ±200 ms offset slider is for), and real-phone touch
feel was checked via emulated viewports, not a physical device.

</details>

## ⚠ Known limitations (honest list)

- Sound starts only after the first user gesture (browser autoplay
  policy) — by design; the title screen is silent until you press Start.
- Offerings are code-drawn shaded objects (diya/sandesh/marigold/conch),
  not emoji; HUD/button emoji still render in the player's OS emoji
  font and vary slightly by platform. Shape cues cover colour-blind play.
- Best score, badges and audio offset persist in `localStorage` only —
  no accounts, no server, no analytics.
- **Browser support:** any modern Chrome/Edge/Firefox/Safari with
  Canvas, WebAudio and Pointer Events. Very old browsers without
  those won't run it.

## 🙏 Credits

- **Design, code, art & sound:** Rajesh Basak (solo entry)
- Built from scratch during the Round 2 window (27 Dec 2026, after the
  08:00 IST theme announcement), as required by the challenge rules
- AI assistance was used for coding support, as explicitly allowed by the
  organiser ("templates/assets/AI tools/internet allowed"); the game concept,
  festival theme and all in-game art/sound are original — no copyrighted
  assets, music or code libraries are included
- Emoji glyphs are rendered by the player's operating system

## 📄 License

MIT — see [LICENSE](LICENSE).
