# Pathmaker — Online Cooperative Board Game Prototype

A 4-seat cooperative fantasy tabletop board game prototype playable solo with AI Bots or online with 1–4 friends via peer-to-peer WebRTC (PeerJS).

## How to Play Online with Friends
1. Open the live GitHub Pages site.
2. Click **Host Online Room**, enter your name, pick a Background, and click **Create Online Room**.
3. Click **Copy Invite Link** and send it to 1–3 friends.
4. Any unfilled seats are automatically played by cooperative AI Bots (`Rowan`, `Elara`, `Thorne`).
5. Click **Start Online Game** — every player gets their own private hand, real-time turns, and Table Chat!

## Features
- **Full Rules Implementation:** 3-phase turn loop (Placement, Path Vote, Pathing & Battle), Alignment/Favor (1–5), 12 double-sided Classes, 15 Maidens (4 Witches / 11 Safe), Equipment & Consumables, Fewest-First `Reward` keyword.
- **Anti-Cheat Privacy:** Host-authoritative state sanitization hides other players' hands, unrevealed decks, face-down Camp cards, and hidden Path placements.
- **Resilient Co-op:** Session-token reconnects if a player refreshes, plus one-click Host **Bot Takeover** if someone drops.
