# Solduku

Solitaire meets sudoku. The grid starts as a real sudoku — givens dug out
under a uniqueness proof — and every open cell arrives as a playing card in a
shuffled deck. Place cards anywhere their digit is legal, stash awkward ones
in free cells, play the wild joker when cornered, and chase suit flushes for
points. Fill the grid and the deal is won; wedge yourself and it dies.

Built on the [killer-sudoku](../killer-sudoku) play framework: same solver
core, technique ladder, deterministic seeded generation, PWA shell, themes,
and storage model.

## Rules

- **Placement** — a card may go on any empty cell where its digit does not
  repeat in the row, column or box. The grid has one solution, and the deck holds
  exactly its numbers, so a card that is legal but wrong loses the deal.
- **Hand and free cells** — tap the draw pile to fill open hand slots; free
  cells park awkward cards, FreeCell-style.
- **Joker pile** — each level has its own visible joker pile. Jokers are
  fully wild and are drawn into an open hand slot when you choose.
- **Scoring** — +1 per card placed, +10 per completed row/column/box, and
  +12 per played card when a completed unit is a flush (every card you played
  into it shares one suit, three cards minimum, jokers wild). A card from a full
  hand that completes a unit gets +5 more, and the first flush in the deal's quest
  suit +25.
- **Dead deal** — nothing in the hand or free cells can be placed and nothing more
  can be drawn. Undo or restart.
- **Safe-move preview** — optional: when a card is selected, green destinations keep a
  winning continuation; red destinations are legal but cannot finish with the
  remaining cards. Off until it is turned on in Settings.
- **Joker aid** — optional Assist and Generous settings raise the joker count
  in the separate pile for new deals while keeping the number deck intact.
- **Joker bank** — the first win of a deal earns one single-use joker. Banked
  jokers can be added to a new deal from Settings or loaded into the Joker
  Pile during play; either way, they are spent.
- **Bonus free slots** — every tenth first-time deal win earns one single-use
  bonus free slot, which can be added from its own pile during a deal.
- **Left or right** — in Settings, under Display. "Cards side in landscape" is the
  side of the board the cards stand on when they are beside it: on a phone held
  sideways and in a window lower than 790 px. "Card orientation" puts the deck at the
  left or the right end of the hand, with the piles and the tools to match.
- **Check for updates** — in Settings, under Game: asks the site for a new version and,
  if there is one, restarts the game in it. The deal in progress is kept.

## Levels

Difficulty is graded by the solving techniques the underlying sudoku demands,
using the shared technique stack (`src/core/techniques.ts`):

| Level | Belt   | Grade   | Logic required            | Hand | Free | Jokers |
| ----- | ------ | ------- | ------------------------- | ---- | ---- | ------ |
| 1     | White  | 5th Kyū | singles only              | 5    | 3    | 2      |
| 2     | Yellow | 4th Kyū | locked candidates         | 4    | 3    | 2      |
| 3     | Green  | 3rd Kyū | subsets and x-wing        | 4    | 2    | 1      |
| 4     | Blue   | 2nd Kyū | one branch beyond logic   | 4    | 2    | 1      |
| 5     | Brown  | 1st Kyū | two branches beyond logic | 3    | 2    | 1      |
| 6     | Black  | 1st Dan | deep trial and error      | 3    | 1    | 1      |

Each grid is graded at several dig depths (`digLadder`) and the generator
keeps the rung closest to the level's ask, so the givens count floats with
the logic grade rather than being fixed per level.

Deals are deterministic: level + number always produces the same givens, deck
order and jokers, so deal numbers can be shared. On screen a deal has the letters
SL in front, as in SL3-10. Links work with them or without (`?p=3-10`), and saves
and scores are kept under the plain number.

## Development

```
npm install
npm run dev        # vite dev server
npm test           # game, scoring and completability regressions
npm run typecheck  # tsc --noEmit
npm run build      # typecheck + vite build + service worker
npm run icons      # regenerate public/icons/*.png
```

`npm test` runs the rules that are easy to break and hard to notice: that undo
always rewinds a deal, that `canUndo` never offers an undo `undo` refuses, that
a restart keeps bank tokens already spent, that every trophy band is reachable
and none is free, that aids are counted from all three sources, and — the one
that has caught the most — that a deal played straight to its solution is never
declared unwinnable, jokers included.

What all the DanDoku games promise about a deal that is left, won or open twice is
tried in a real browser, after a build, with
`node ../dandoku-kit/tests/play.ts dist`. On GitHub, `.github/workflows/test.yml`
runs both after every push.

No runtime dependencies; the UI is hand-built DOM. Generation runs on a web
worker with a localStorage cache, and the built site is an offline-capable PWA.

The files in `tools/kit/` and `src/kit/` are copies from
[dandoku-kit](https://github.com/THRD-GH/dandoku-kit), which the DanDoku games
share. Change them there, not here: the build stops if a copy has been edited.
`node tools/kit/kit.ts take <version>` moves this game to another version, and
`kit.lock.json` records which one it has.

## Where it is served

The game lives at **https://dandoku.com/solduku/**, built by the DanDoku hub
from this repo's default branch, which is `master` rather than `main`. Vite's
`base` is `./` so the built page asks for its assets relatively; the hub's
deploy refuses a build that asks for them from the root.

Its first address, `https://thrd-gh.github.io/Solduku/`, now redirects. What a
browser saves is saved per address, so the redirect carries the player's games
with it: `src/game/transfer.ts` squeezes everything `exportBackup` holds into
the link's fragment, and `mergeBackup` in `src/game/storage.ts` takes it in at
the other end *alongside* whatever is already there — the better of each score,
the newer of each parked deal — so arriving twice, or arriving after playing on
the new address, never costs anyone progress. Nothing is deleted at the old
address either, which is why the newest save taken in from a link is
remembered: the old address sends its copy of a deal on every visit, so without
that mark a deal finished or thrown away here would come back as unfinished on
every launch. The redirect only happens on the old host, and only once
dandoku.com has answered, so the same build serves both addresses without
looping and an installed copy still opens offline.

`src/game/transfer.ts` imports nothing from the rest of the app — the addresses
and the backup functions are passed in — so another DanDoku game can lift the
file as it stands. It came from kakuro's version of the same file.
