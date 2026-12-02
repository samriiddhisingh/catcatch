# Catnip Catch 🐱

A tiny browser game: Mochi the cat holds a basket overhead and catches the falling smiley balls. Miss three and it's catnap time.

Built with plain HTML, CSS and canvas — no build step, no dependencies.

## Play

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 3000
# then visit http://localhost:3000
```

## Controls

- Move with your mouse, or drag on a touchscreen
- `←` / `→` (or `A` / `D`) also steer
- `Enter` / `Space` starts and restarts

## Rules

- Each ball caught = 1 point; the glowing gold balls are worth 3
- You have 3 hearts — a ball that hits the grass costs one
- Balls fall faster and spawn more often as your score climbs
- Your best score is saved in `localStorage`

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page markup, HUD and menu/game-over panels |
| `styles.css` | Layout, pastel theme, HUD and overlay styling |
| `game.js` | Canvas rendering, cat, balls, collisions, game loop |

Everything visual (cat, balls, sky, sparkles) is drawn in code on a `<canvas>` — there are no image assets.

|  |  |
| --- | --- |
|  |  |
|  |  |
