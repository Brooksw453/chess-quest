# ♞ Chess Quest

A gamified chess learning app for all ages — from "how does the knight move?" to tactics, openings and endgames.

**Play it here: https://brooksw453.github.io/chess-quest/**

Tip: open the link on a phone and use **Add to Home Screen** — it installs like an app.

## What's inside

- 🎓 **Learn** — 7 chapters of interactive lessons with boss challenges: piece moves, rules, checkmates, tactics, openings, endgames
- 🧩 **Puzzles** — themed tactical puzzles with a personal puzzle rating that grows with you
- ⚔️ **Play vs Bot** — six bot rivals from Penny the Pawn (~400) to King Maximus (~1700), powered by a built-in engine running in a Web Worker
- 🏅 **Gamified** — XP, 13 levels, 22 badges, daily streaks, and unlockable board & piece themes
- 👥 **Profiles** — multiple local players on one device, each with their own progress
- 🎵 Music & sound effects synthesized live with the Web Audio API (no audio files)

## Tech

Pure vanilla HTML/CSS/JS — no build step, no frameworks. Rules powered by a vendored
[chess.js v0.13.4](https://github.com/jhlywa/chess.js/tree/v0.13.4) (BSD-2-Clause, `js/lib/chess.js`).
All progress is stored locally in your browser (localStorage); nothing leaves your device.

### Run locally

Workers need HTTP, so serve the folder with any static server:

```
python -m http.server 8000
```

then open http://localhost:8000.

Debug helpers: `?debug=board` (board sandbox), `?debug=puzzles` (puzzle data validator).
