# Dutch
Unzip and open `index.html` in a desktop browser. No server or internet needed.

Pick 2-5 bots and their difficulty on the main menu (`menu.js`); tune `LEVELS` in `game.js`. Space or the Snap button snaps.

- `game.js`: rules, computer players, 3D table
- `style.css`: the GUI
- `make_textures.py`: regenerates `textures/` and `textures.js`

Choices made where the rules didn't say:
- A card drawn from the discard pile must be swapped in.
- After snapping another player's card you give them one of yours (`GIVE_CARD_AFTER_SNAP`).
- Snapped queens and jacks use their power too.
- Queens let you peek at any hand card or the top card of either pile. Jacks let you swap cards between different players, or swap a hand card with the top of the unseen pile.
- Ties share the win. The deck is reshuffled from the discards when empty.

Space snaps, P pauses, and your turn ends by itself. Press Call Dutch before your last move. Snapping is open until the next card is picked up.

Calling Dutch without the lowest hand (ties are safe) adds one penalty card to your score.

Card faces: Byron Knoll’s public-domain Vector Playing Cards, SVGs from github.com/notpeter/Vector-Playing-Cards.

Click an empty space in your row to move the gap and rearrange your cards.
