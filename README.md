# BATTLE RUSH — 2D Multiplayer Arena MVP

A small browser-based top-down arena prototype using Phaser 3 + Colyseus.
Players join the same room, move around in real time, collect energy orbs, and compete for the highest score in a 90-second round.

## Requirements
- Node.js 20 LTS or newer
- npm
- A modern browser

## Run locally
1. Extract the ZIP.
2. Open a terminal in the project folder.
3. Install dependencies:

   ```bash
   npm install
   npm install --prefix server
   ```

4. Start the client and game server:

   ```bash
   npm run dev
   ```

5. Open `http://localhost:5173` in two browser tabs (or on two devices on the same network). Enter different nicknames and press **Quick match**.

The client defaults to `ws://<current-hostname>:2567`. For a second device on the same Wi-Fi, open the Vite dev-server LAN address and make sure the server port 2567 is reachable.

## Production build
```bash
npm run build
```
The static client is written to `dist/`.

## Deploying
One Node.js service serves both the page and the game. On Render: push this folder to GitHub, then choose New > Blueprint and select the repository (`render.yaml` holds the settings).

## Important MVP limitations
- "Invite a friend" shares a room link. Anyone who has the link can join, so private rooms have no access control.
- This is a playable prototype, not a production-ready competitive game. Server-side movement and scoring are authoritative, but it still needs rate limiting, stronger anti-cheat checks, reconnection handling, moderation/reporting, load testing, and persistence.
- Scores reset after each round. There is no account system, database, payments, or ad integration yet.
- Do not put ad network keys or secrets in frontend code.
- Use original or properly licensed art, audio, fonts, and other assets. Check each asset's commercial license before monetizing.

## Next milestones
1. Add round countdown and a visible winner banner.
2. Add a room browser.
3. Add persistent profiles and leaderboard using a database.
4. Add cosmetics and platform-approved rewarded ads.
5. Add analytics, privacy policy, terms, and age-appropriate safety/moderation.
