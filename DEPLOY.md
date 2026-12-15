# put meowz skatepark online

1. make a new github repo, upload everything in this folder (server.js, package.json, render.yaml, public/)
2. render.com -> New -> Web Service -> pick the repo (it reads render.yaml)
   - build: npm install
   - start: npm start
   - plan: free is fine
3. when it's live you get a url like https://meowz-skatepark.onrender.com - open it, that's the game
4. google sites: Insert -> Embed -> By URL -> paste the render url -> Insert (make it big)

notes
- free render sleeps after ~15 min idle, first load takes ~30-60s to wake up
- websockets work automatically (the game uses wss on https)
- coins/shop are saved in each player's browser for now (accounts come later)

## loading screen (so the sleepy server isn't a blank box)
use loader.html on the google site instead of the raw render link:
1. open loader.html, change GAME_URL near the top to your render link
2. google sites: Insert -> Embed -> "Embed code" tab -> paste the whole file -> Insert
(it wakes the server, shows a loading screen, then loads the game when it's ready)
