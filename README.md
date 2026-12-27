# 🪔 Pandal Rush — Durga Puja Night

A complete, original, playable **festival browser game** built for the
**Coding in Christmas — Festival-Based Game Development Challenge**
(Unstop Igniters Club, SRM University-AP), Round 2, 27 December 2026.

![Play](https://img.shields.io/badge/play-live-brightgreen) ![Stages](https://img.shields.io/badge/stages-5-orange) ![Assets](https://img.shields.io/badge/external_assets-0-blue) ![License](https://img.shields.io/badge/license-MIT-yellow)

**▶ Play it live:** https://basak-works.github.io/pandal-rush/
*(If the link is still deploying, open `index.html` locally — no build step, no dependencies.)*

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
  reach each night's goal.
- **Dhak-beat combo:** collect exactly on the drum beat (watch the beat bar
  at the bottom) to raise your multiplier up to **×8**. Missing the rhythm
  lets the combo fade.
- **Dodge the crowd:** bumping into a reveller costs a heart (you have 3,
  +1 restored each new night) and resets your combo.
- **Power-ups:** 🛡 Shield blocks one surge · 🧲 Magnet pulls offerings to
  you · ⏳ Slow-time calms the street.
- **🔥 Fever Mode:** on-beat collects fill the fever meter; full meter =
  8 seconds of **double points**, golden flame trail and a faster keeper.
- **💃 Dhunuchi Dance:** spin to knock revellers back (+25 each) with brief
  invulnerability — 3-second cooldown, shown on the dance meter.
- **⚠ Crowd-wave boss patterns:** from Ashtami, choreographed waves surge
  in — line sweeps, V formations and closing rings — with a 2-second
  warning. Dashami waves arrive every 15 seconds.
- **Rain** falls on Ashtami/Navami nights.
- Win by completing all five nights; lose if your hearts run out.

## ✨ Features & mechanics

| Feature | Detail |
|---|---|
| 🎉 5 festival stages | Shashthi → Dashami, rising crowd/speed/rain/goals, real festival fact each night |
| 🥁 Rhythm combo | Collect on the synthesized dhak beat, multiplier up to ×8 |
| 🔥 Fever Mode | Meter → 8s double points, golden trail, faster keeper |
| 💃 Dhunuchi Dance | Spin knockback move, +25/reveller, cooldown meter |
| ⚠ Boss waves | Line / V / ring crowd patterns with warning banner |
| 🛡🧲⏳ Power-ups | Shield, magnet, slow-time |
| 🎆 Visual wow | Parallax skyline/pandal/lights, twinkling bulbs, fireworks, lamp-glow lighting, vignette, smoke trail |
| 🔊 Synthesized sound | Dhak drum, kansar bell, conch shell, pentatonic chimes, crowd cheer — WebAudio, no audio files |
| ♿ Accessibility | Reduced-motion toggle (respects OS setting), colour-blind shape cues, focus rings, ARIA labels |
| 📱 Mobile | Drag movement, big DANCE button, double-tap dance, responsive 16:9 |
| 📖 Tutorial | In-game How-to-Play overlay with 6 mechanic cards |
| ⚡ Performance | Particle cap, precomputed stars, dt clamp, auto-pause when tab hidden |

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
├── screenshots/        # title, gameplay, mobile + social preview (1200×630)
├── README.md
└── LICENSE             # MIT
```

`game.js` is organised in clear sections: stage/item data → WebAudio synth
(dhak/chime/thud) → setup & spawning → fixed-clamp update loop (movement
physics, beat tracking, collisions, power-ups, particles) → code-drawn
rendering → keyboard/pointer input. A read-only `window.__pandalRush` hook
exposes state for automated tests.

## 🚀 Install / setup / run

No installation needed.

```bash
git clone https://github.com/basak-works/pandal-rush.git
cd pandal-rush
# open index.html in any modern browser, or serve it:
python3 -m http.server 8000   # then visit http://localhost:8000
```

## ✅ Testing

- `node --check game.js` — syntax verified
- Headless Chrome play-test (CDP + `?demo=1` autopilot, 32 s): Fever Mode
  triggered twice, reached **Dashami** (score 7785, 1 heart left),
  dance + accessibility toggles smoke-tested, **zero console errors**
- Title/gameplay/mobile/social screenshots captured headlessly; visually
  inspected (smoke-trail size fixed after first pass)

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
