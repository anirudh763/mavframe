# Usability audit: user council

Method: four personas walked the real app, served from `docs/` with the `vercel.json` rewrites and headers, using a
Playwright script (Chromium, 390x844 and 1440x900). The script records measurements; the persona notes interpret them.
The captures used were a 0-byte `.tlog`, 4 KiB of random bytes, a damaged `.tlog` (CRC damage plus timestamp
reversals) and the synthetic sample. This is an automated walk written up in the personas' voices. No human user or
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
| Status for 4 KiB of random bytes | "...**Choose Normal heartbeat to compare**..." | same |
| Damaged `.tlog` duration / rates | "n/a, **no timestamps in raw streams**" / all n/a | same |
| Message types with Count 0 (rejected candidates only) | 7 | 7 |
| Tab presses from the demo to the first frame row | 81 | 12 |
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
- **Keyboard and screen-reader user.** "Two tabs both say 'current page' on Anomalies. 81 Tab presses on a phone before a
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
