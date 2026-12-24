# Roll Call

Roll real dice, enter what you got and see what every box would score. Everyone keeps their own card and sees the others live.

Players enter their five dice, see what each open box would score and tap one. The app handles the top bonus, extra fives of a kind and whose turn it is.

The host's phone runs the game and saves it. Other phones connect straight to it using WebRTC. PeerJS's free public server introduces them, so everyone needs internet to load the page and join.

- `index.html`: the page
- `game.js`: the rules and scoring
- `app.js`: this game's screens
- `core.js` and `style.css`: the connections, saved games, common screens and styles shared by Astrobytes games
- `peerjs.min.js` and `qrcode.js`: MIT-licensed libraries, listed in `THIRD-PARTY.txt`

There is no build step. Host these files on any static HTTPS site, such as GitHub Pages.

© 2026 Astrobytes. All rights reserved. Unofficial. Not affiliated with or endorsed by Hasbro or Yahtzee.
