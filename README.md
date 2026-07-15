
# Tiree Party Game Starter

This is a base game scaffold for a family party-board game:

- Theme selection
- QR join flow
- Phone-based character select
- Rectangle board with spaces
- Coin gain/loss spaces
- One star at a time, costing 20 coins
- Dice roll 1–12
- Placeholder minigame slot

## Run locally

```bash
npm install
npm start
```

Then open:

- Host: `http://localhost:3000/`
- Phone: scan the QR code from the host screen, or open `http://localhost:3000/phone.html?room=ROOMCODE`

## Dice sprite sheet

Drop your dodecahedron dice sprite sheet at:

`public/assets/dice/dodecahedron.png`

The theme config assumes a 4x3 grid of 12 frames. Adjust `themes/tiree/theme.json` if your layout is different.

## Themes

Theme data lives in `themes/<theme-id>/theme.json`.

To add a new theme later, create a new folder with:

- `theme.json`
- sprite images
- optional music and artwork

The client loads available themes from `/api/themes`.

## Notes

This starter uses a local WebSocket server for syncing room state between the host screen and players' phones. That keeps the QR/join flow and state updates working without needing a paid backend.
