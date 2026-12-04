# ramp-designer

[![ci](https://github.com/andrew-myers-collab/ramp-designer/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/ramp-designer/actions/workflows/ci.yml)

> **WARNING: This is a planning aid, not a design.** A qualified builder and the local code office decide the design. It is not a structural design. A qualified builder or designer and the local building code office decide dimensions, materials, footings, and permits. Codes differ by place and change over time. The tool checks entered numbers against public values. It does not make a ramp compliant.

## Problem

Volunteers, families, and occupational therapists who plan a wheelchair ramp need a first layout fast: how long the ramp is, where the landings go, and what material to price. This tool takes the rise from the ground to the door and gives a ramp layout (runs, landings, footprint), a side-view drawing, a rule check list with the public source of each rule, a materials list, and a cut list. It runs as one HTML page from disk, or as a Node CLI. It makes no network call.

## Quick start

```
node demo.js --rise 30                       # straight ramp, exit 0
node demo.js --rise 100 --shape switchback   # four runs, two turn landings
node demo.js --file sample/fail-width-32.json  # planted fail, exit 1
node --test                                  # 41 tests, Node 20 or 22
```

Open `index.html` in a browser for the page: change the rise, width, slope (1:12, 1:16, 1:20 only), layout, rule profile, and the assumptions. The Print button prints the layout, rule check, materials list, cut list, and the disclaimer.

CLI exit codes: `0` no rule failed, `1` a rule failed, `2` bad input.

## Sample output

`node demo.js --rise 30`:

```
Ramp for 30 in rise, 36 in clear width, straight, profile ADA2010
Run 1: rise 30.0 in, length 360 in (30 ft 0 in), slope 1:12
Landings: bottom 60x36 in, top 60x36 in      Footprint: 480 x 43 in
RAMP001 PASS  Slope not steeper than 1:12 (2010 ADA Standards 405.2). All runs 1:12
RAMP002 PASS  Rise per run 30 in max (2010 ADA Standards 405.6). Rise split into 1 run(s) of 30 in
RAMP003 PASS  Landings top, bottom, and between runs (2010 ADA Standards 405.7). Needs 60 in long, as wide as the widest run; 60x60 in at a turn
RAMP004 PASS  Clear width 36 in min between handrails (2010 ADA Standards 405.5). Clear width 36 in
RAMP005 PASS  Handrails both sides, top 34 to 38 in (2010 ADA Standards 405.8, 505.4). Rail height 36 in
RAMP006 PASS  Edge protection 2 in curb min at open edges (2010 ADA Standards 405.9). Edge curb 3.5 in high on both sides
RAMP007 NOTE  Cross slope 1:48 max (2010 ADA Standards 405.3). Builder keeps the deck level across. The tool cannot check it.
Note: Check door landing and threshold with the builder (ADA 404 is not coded here).
Cut list: 126 pieces   Stock: 42 boards
This is a planning aid. A qualified builder and the local code office decide the design. It is not a structural design. A qualified builder or designer and the local building code office decide dimensions, materials, footings, and permits. Codes differ by place and change over time.
```

Full layout and rule output for this input is in `sample/ramp-30.output.json` (a test keeps it current).

## Rules

Profile `ADA2010` (default) uses the 2010 ADA Standards for Accessible Design (Department of Justice, 28 CFR Part 36 Subpart D; effective March 15, 2012), section 405. ADA does not cover a private home; the ADA values are used as a common reference. Profile `IRC` uses the International Residential Code, 2024 edition, R311.8 Ramps. Confirm the edition your town uses with the code office. ICC A117.1 is the model accessibility standard; this tool does not code it.

| Rule | Check | ADA2010 source | IRC source |
|---|---|---|---|
| RAMP001 | Slope not steeper than 1:12. Steeper slopes and "existing site" exceptions are not offered. | 405.2 | R311.8.1 |
| RAMP002 | Rise per run 30 in max; the rise is split into `ceil(rise / 30)` equal runs. | 405.6 | ADA 405.6 used as a planning limit; confirm with the code office |
| RAMP003 | Landings at top, bottom, and between runs. ADA: 60 in long, as wide as the widest run, 60x60 in at a turn. IRC: 36x36 in min. | 405.7 | R311.8.2 |
| RAMP004 | Clear width 36 in min between handrails. | 405.5 | NOTE: confirm with the code office |
| RAMP005 | Handrails on both sides when a run rises more than 6 in; top of gripping surface 34 to 38 in. Absent when no run rises more than 6 in. | 405.8, 505.4 | R311.8.3, NOTE: ask the code office |
| RAMP006 | Edge protection: curb or barrier 2 in high min at open edges. | 405.9 | NOTE: confirm with the code office |
| RAMP007 | Cross slope 1:48 max. The tool cannot check it; it is always a NOTE. | 405.3 | ADA 405.3 reference |

The tool does not compute door clearances (ADA 404). It shows the note "check door landing and threshold with the builder".

## What the takeoff assumes

All values are editable on the page and in the `assumptions` argument. **Sizes are placeholders, not a design.** The tool does not size any joist, beam, post, footing, or fastener, and it does not say that a size is adequate.

| Assumption | Default |
|---|---|
| `joistSpacingIn` | 16 |
| `postSpacingIn` | 48 |
| `joistNominal` / `postNominal` | "2x8" / "4x4" |
| `deckBoard`, `deckBoardActualWidthIn`, `deckGapIn` | "5/4x6", 5.5, 0.25 |
| `railHeightIn` | 36 |
| `railNominal` / `curbNominal` | "2x4" / "2x4" |
| `edgeCurbHeightIn` | 3.5 (2x4 on edge) |
| `stockLengthsIn` | 96, 120, 144, 192 |
| `waste` | 0.10 (deck board and handrail footage) |
| `railOffsetIn` (layout input) | 3.5 per side: outside width = clear width + 2 x 3.5 |

Per run and landing:
- Joists: `floor(width / joistSpacing) + 1`, each as long as the segment.
- Posts per side: `floor(length / postSpacing) + 1`. Post length = deck height at the post + rail height. Footing depth is extra.
- Deck boards: `ceil(length / (boardWidth + gap))`, each as long as the segment width.
- Handrails: one per side of each run, as long as the run. The takeoff adds them to every run, also where RAMP005 does not require them.
- Edge curb: a 2x4 on both sides of each run and landing, as long as the segment.

Cut list: every piece with its member, size, source segment, and length. Stock is bought by first-fit-decreasing per member and size, then each bar is cut down to the shortest stock length that holds its cuts. A piece longer than the longest stock is split into equal parts and marked `SPLICE: joint design by builder`. Saw kerf is not counted.

## Design notes

- Units are inches; the page also shows feet and inches. Inputs are rounded half up to 0.125 in, and all math runs on whole eighths of an inch (integers), so the output never prints values like 359.99999.
- The rise is split into whole eighths that sum to the input exactly. Run length is rounded up, so a run is never steeper than the chosen slope.
- `slopeRun` from 12 to 20 is accepted by the module; the page offers 12, 16, and 20. Below 12 throws `RampError("RAMP001")`. Rise of 0 or less, or above 120 in, throws `RampError("INPUT")`.
- Switchback layout: runs sit in two rows. Runs 1 and 2 are joined by a turn landing `landingLen` long and `2 x width + 4` in wide (4 in planning gap); runs 3 and 4 likewise; an intermediate landing joins run 2 to run 3. The footprint is the bounding box: 2 runs `R + 2L`, 3 runs `2R + 3L`, 4 runs `2R + 4L`; width `2 x width + 4 + 2 x railOffset`. With one run the switchback is the same as straight.
- Side view: the path is unfolded into one line, with a 4x vertical scale. Each run is one `<line class="run">`.
- `src/ramp.js` is a UMD module: `require("./src/ramp")` in Node and `window.Ramp` in the page. Functions: `layout`, `checkRules`, `takeoff`, `cutList`, `sideViewSvg`, `profiles`, `disclaimer` (plus `defaultAssumptions`, `ftIn`, `RampError`). No dependencies.

## Limits

- No structural design: no joist, beam, post, footing, or fastener sizing. No soil, frost, or wind loads.
- No door landing or threshold check (ADA 404), no permits, no cost prices.
- No concrete or aluminum modular ramps, stairs, or curb ramps. No slope steeper than 1:12. No rise above 120 in.
- Cross slope (RAMP007) cannot be checked from the inputs.
- IRC values for clear width and edge protection are not coded; the tool says "confirm with the code office". The IRC section numbers are from the 2024 edition as known to the author and were not checked online for this release; confirm them with the code office.

All data is synthetic.

## License

MIT. See [LICENSE](LICENSE).
