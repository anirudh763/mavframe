# Usability audit: user council

Method: four personas walked the real app, served from `docs/` with the `vercel.json` rewrites and headers, using a
Playwright script (Chromium, 390x844 and 1440x900). The script records measurements; the persona notes interpret them.
The captures used were a 0-byte `.tlog`, 20,000 random bytes (`notmav.bin`), a damaged `.tlog` of 399,063 bytes
(CRC damage plus 38 timestamp reversals) and the synthetic sample. The walk script and those three files come from
the reviewer's scratch folder and are not committed, so the damaged-capture numbers here are observations, not AD-7
evidence. The committed tests rebuild equivalent cases (`tests/web/test_capture_first.mjs`). This is an automated walk written up in the personas' voices. No human user or
screen-reader user took part.

## First pass, on `main` at 7e6d334 (2026-12-02)

Measurements:

| Check | 390 px | 1440 px |
|---|---|---|
| First headings on Workbench after opening a capture | Workbench, **Try a packet scenario**, Message types | same |
| Frame list box after "Run synthetic demo" | (opens Frame details) | 540x224 px, **5 rows**, scrollWidth 965 vs 538 |
| Selected row visible after the demo | n/a | **no** |
| Rows visible on Anomalies in the first viewport | **0** | **0** |
| Tabs marked `aria-current="page"` on Anomalies | **2** (Frames and Anomalies) | 2 |
| Status for 20,000 random bytes | "...**Choose Normal heartbeat to compare**..." | same |
| Damaged `.tlog` duration / rates | "n/a, **no timestamps in raw streams**" / all n/a | same |
| Message types with Count 0 (rejected candidates only) | 7 | 7 |
| Tab presses from the demo to the first frame row | n/a (the phone demo opens Frame details, which has no list) | 12 |
| `/settings` and `/system` on the static host | **4 x 404** each | same |
| `/reports` copy | mentions "**this server**" | same |
| `/#/login` | renders the local-profile login shell | same |

Persona notes:

- **First-time phone user.** "I opened my file and the first thing under the title is a demo picker. On Anomalies I
  see no rows at all until I scroll past the demo. My random file told me to choose 'Normal heartbeat', which I never
  loaded."
- **Daily drone-log expert.** "Five rows and two hidden columns at 1440 is not a packet list. I cannot type a filter
  like `GPS` or `1:1` or an offset, and only the message link selects a row. One out-of-order timestamp makes every rate
  n/a and the summary claims my `.tlog` is a raw stream. Rejected candidates with Count 0 sit in the message list as if
  they were real traffic."
- **Keyboard and screen-reader user.** "Two tabs both say 'current page' on Anomalies. Twelve Tab presses at 1440 before a
  frame row. The frame table has no caption and does not say how many rows exist beyond the page."
- **Maintainer.** "Static `/settings` fires four 404s and `/reports` promises server uploads, against AD-5. The
  handbook cites stale line numbers and calls Phase 3 a draft."

### Ranked: how users can use this conveniently

1. Show the user's capture first; move sample scenarios into one closed disclosure after it (AD-8; findings 1).
2. Make the frame list the main pane: taller, every column visible, selected row in view, whole-row click (AD-10;
   finding 2).
3. Add one text filter for message name, `sys:comp` or offset, kept in the URL (AD-10; finding 2).
4. Keep time and rates for a damaged `.tlog` and label the reversals; never call a `.tlog` a raw stream (AD-11;
   finding 3).
5. Mark exactly one current item per navigation (AD-9; finding 1).
6. Give a random-bytes file its own advice, not demo advice (AD-8; finding 1).
7. Remove server-only views and server wording from the static host (AD-5; finding 4).
8. Keep rejected-only candidates out of the message types and the Message filter, and count them separately
   (finding 5).
9. Cut filler copy: "Run Interactive Demo", the "Parser: Ready" tile, the Quick start's profile wording (finding 8).
10. Caption the frame table and expose the total row count (finding 9).

## Second pass, on `feat/capture-first-workbench` (2026-12-02)

Same script and captures. Before and after screenshots: [handbook/assets/capture-first/](assets/capture-first/).

| Check | Before | After |
|---|---|---|
| First headings on Workbench after opening a capture | Workbench, Try a packet scenario | Workbench, Message types; "Sample scenarios" is a closed disclosure at the end |
| Frame list at 1440x900 after the demo | 540x224 px, 5 rows, scrollWidth 965 vs 538 | 568x417 px, **9 full rows** (10 counting the cut-off one; Fable measured 8 to 9), scrollWidth 566 vs 566 |
| Selected row visible after the demo (1440) | no | **yes**; Tab reaches it in 1 press |
| Rows in the first screen on Anomalies at 390x844 | 0 | **2** |
| Tabs marked current on Anomalies | 2 | **1** |
| Random-bytes status | "Choose Normal heartbeat to compare" | "No supported MAVLink frames found in notmav.bin: ... Check the Format setting, or open a .tlog or raw MAVLink v1/v2 capture." |
| Damaged `.tlog` duration | n/a, "no timestamps in raw streams" | its real first-to-last span, "38 timestamp reversals and 15 jumps over 60 s not counted; record-order time, not flight time" (warning style) |
| Damaged `.tlog` first five rates | n/a x 5 | 1.97, 2.75, 2.74, n/a, 60.33 Hz, on the same clock as the duration, with the same note |
| Message types with Count 0 | 7 | **0** |
| `/settings`, `/system`, `/reports` on the static host | 4 x 404 each; "this server" copy | land on Workbench; **no** health or API requests; no server copy |
| `#/login`, `#/signup`, `#/profile`, `#/saved` on the static host | local-profile shell | land on `#/capture`; server mode unchanged |
| Text filter, whole-row click | none; link only | `Filter rows` (name, `sys:comp`, or a decimal or `0x` number as message id or offset; `q` in the URL); any cell selects unless text is being selected |

The second pass found one regression before release, now fixed: the first build measured the damaged `.tlog` from its
earliest to its latest record, and one corrupted record time made the duration 2,533,274,793 s. A first fix used the
first and last records; Fable's review showed that still fails when the last record is 1 s before the first ("n/a")
or 1 day after the rest ("86400.0 s", no warning). It now uses one record-order clock (AD-11: steps of 0 to 60 s
count; reversals, larger jumps and single records that run ahead add nothing and are named), and tests pin both of
those files and a record 31 years ahead.

Persona notes:

- **First-time phone user.** "My file is first. Samples are one tap away at the bottom. Anomalies shows rows without
  scrolling, but the table still scrolls sideways at 390 px for the Seq and Note columns."
- **Daily drone-log expert.** "Nine full rows, every column, a filter I can type `GPS` or `1:1` into, and real rates on a
  damaged log with the reversal count beside them. There is no expression language like Wireshark's or mavlogdump's
  `--condition`; one text box covers my common cases."
- **Keyboard and screen-reader user.** "One current tab. The table has a caption and says how many rows exist. On
  Frames the selected row is one Tab away. No human screen-reader session was run."
- **Maintainer.** "No server traffic from the static site, and the server views still work behind the marker (20/20
  server-mode tests), and the profile screens appear only in server mode too; their code and tests are kept."

### Ranked: what is still inconvenient

1. ~~At 390 px the frame table scrolls sideways inside its region.~~ Fixed in the third pass.
2. No filter expressions (`msg == GPS_RAW_INT && seq > 10`). One text box only.
3. Gaps over 60 s in a real log are not counted in the duration, so a log with long pauses reads shorter than its
   wall-clock span; the jump count is shown next to it.

## Third pass, production `main` at 5d26a84 against `feat/phone-first-results` (2026-12-02)

Four personas walked https://mavframe.vercel.app through their real jobs with a Playwright script, then the same
script ran against this branch behind a local server that applies `vercel.json`. The damaged log is the review's
`damaged.tlog` (not committed); the phone is 390x844 with touch.

| Persona and job | Production (before) | This branch (after) |
|---|---|---|
| Phone hobbyist: open a `.tlog`, read the result | summary starts at 765 px on `/workbench` (847 px on `#/capture`), below Custom message definitions, Live radio and Fuzz | **557 px** on `/workbench` (639 px on `#/capture` in the test harness; Fable measured 669 px there), right after the status; the tools follow the result |
| Phone hobbyist: scan Anomalies | frame list 984 px wide in a 356 px region | **356 of 356**; Check, Message and Note, names break after `_` |
| PX4 developer: type `33` in Filter rows | 11 rows, no reason given for the odd one | same 11 rows, and "33 matches rows with message id 33 (GLOBAL_POSITION_INT) or that start at byte offset 33." |
| PX4 developer: Export JSON of the damaged log | 43 message types, 7 with zero valid frames | **36**, and the 7 under `rejected_only_message_ids` |
| PX4 developer: two-record log, second time earlier, or 1 day later | "no usable .tlog record timestamps" | "1 timestamp reversal: no step between records counts as time, so there is no duration" (or "1 jump over 60 s: ..."), warning style |
| Keyboard user: filter help | input has no description | `aria-describedby="filter-note"` |
| Maintainer: 9 routes, console, failed requests, server calls | 0 errors, 0 failed requests, 0 `/api` or health calls; CACHE -37 | same, CACHE -39 |

Persona notes:

- **Phone hobbyist.** "After I open my file, the numbers are the first thing I see. Anomalies no longer slides
  sideways; tapping a row shows time, offset and sender in the detail."
- **PX4 developer.** "The JSON's `messages` are now only types that really arrived; ids from failed checksums are
  apart, which is what I would grep for. The `33` note explains the row at byte 33."
- **Keyboard and screen-reader user.** "The filter's meaning is read with it. No human screen-reader session was run."
- **Maintainer.** "No regressions in the walk; 0 server calls on the static host."

### Logged in the third pass, fixed in the follow-up (`tests/web/test_keyboard_names.mjs`)

1. Below 880 px of height, Tab needed 12 presses from the Frames heading to the first row. A "Skip to rows" control is
   now the first stop after the heading: Tab, then Enter, lands on the first (or selected) row at 1280x800, 1024x768
   and 390x844.
2. The hash routes titled the Workbench screen "Capture". The h1, document title, breadcrumb, Not found link, empty
   Frames link and the Features menu now say "Workbench"; `#/capture` and `#/login` still open the same screen.
3. On phones, a "More columns" toggle (`aria-pressed`) shows Time, Offset, Sys:Comp and Seq as a table that scrolls
   inside its region; the choice is kept in `localStorage` (`mavframe_columns_v1`) and the page itself never scrolls
   sideways.
