# BO1 Movement – Multiplayer

- `docs/index.html` – the game (static, hosted on GitHub Pages)
- `server/` – Node WebSocket server (lobby, server browser, server-side hit detection)

## Run locally
```
cd server && npm install && npm start      # ws://localhost:8080
# in another terminal, serve the game:
cd docs && npx http-server -p 3000          # open http://localhost:3000
```

## Deploy (free)
1. **Push this folder to a GitHub repo.**
2. **Server on Render:** New → Web Service → pick the repo → Root Directory `server`,
   Build `npm install`, Start `npm start`, Instance type Free. You get `https://NAME.onrender.com`.
   Optional env var `ORIGINS=https://YOURUSER.github.io` to only accept connections from your game page.
3. **Point the game at it:** in `docs/index.html` replace `wss://YOUR-APP.onrender.com`
   with `wss://NAME.onrender.com` (or share links like `https://YOURUSER.github.io/REPO/?server=wss://NAME.onrender.com`).
4. **Game on GitHub Pages:** repo Settings → Pages → Deploy from branch → `main` / `/docs`.

Notes: free Render services sleep after ~15 min idle (first connection can take ~30 s).
Player movement is client-reported; hits, damage, kills and respawns are decided by the server.
