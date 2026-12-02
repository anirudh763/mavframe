---
version: 4
name: Mavframe packet bench
supersedes: "version 3 packet bench; protocol and local-tools upgrade 2026-11-14"
files: { base: docs/css/ui.css, app: docs/css/inspector.css, theme-before-paint: docs/js/theme.js }
dial: ENERGY 2 / RHYTHM 2 / MOTION 1
theme: { default: light, dark: "explicit, remembered 'Dark theme' toggle; never inferred from OS preference" }
colors:
  canvas: { light: "#f6f5f2", dark: "#1c1b26", use: "porcelain work surface" }
  surface: { light: "#ffffff", dark: "#252430", use: "opaque packet panes and commands" }
  rail: { light: "#eeece7", dark: "#2e2d3a", use: "table headers, status strip, narrow command menu" }
  ink: { light: "#25243a", dark: "#f2efea", use: "graphite text and frame-list heading" }
  muted: { light: "#595766", dark: "#c1bbc7", use: "secondary text and byte offsets" }
  input: { light: "#807c80", dark: "#928c98", use: "control boundaries" }
  divider: { light: "#d8d4cd", dark: "#4e4956", use: "data and pane separators" }
  primary: { light: "#9a4300", dark: "#ffb67c", use: "burnt-orange action, current route and linked field selection" }
  positive: { light: "#246043", dark: "#8ad4a8", use: "Valid CRC, always named" }
  warning: { light: "#855000", dark: "#f0c478", use: "sequence assumptions and CRC-region mark" }
  danger: { light: "#ae2823", dark: "#ffaaa2", use: "CRC failed, always named" }
typography:
  ui: { family: "system-ui, platform sans-serif", body: "16px / 1.5", h1: "28px / 1.2; 26px on phone", use: "commands, headings and prose" }
  mono: { family: "system monospace", size: 14px, use: "packet field names, bytes, byte offsets, hex values, IDs and code" }
controls: { target: "44 x 44px", radius: 4px, focus: "2px primary outline plus 2px offset" }
elevation: "opaque flat surfaces, no decorative shadows, gradients, blur or animation"
---

# Packet bench

The design read is a dense instrument for examining linked packet representations. Horizontal commands keep the entire
desktop width available to captures. Porcelain separates the working area from white data surfaces; graphite gives the
frame-list heading a clear anchor in grayscale. Burnt orange identifies actions and the current selection. It is separate
from the red, green and amber state colors, which always include words or region patterns. System sans keeps controls and
explanations readable; monospace gives fields and byte positions a stable alignment. ENERGY 2 / RHYTHM 2 / MOTION 1:
the selected packet is the focal point, with no entrance animation or decorative assets.

The UI/UX design search in `Downloads/active/design-searches/Mavframe-narrow.md` supports a data-dense dashboard style.
Its enterprise gateway/marketing composition, blue palette and remote font suggestions are rejected. The council's
capture command bar and linked packet bench determine composition, palette and type.

## Composition and reflow

- Desktop commands form one compact horizontal masthead: wordmark and purpose, Workbench / Frames / Format help, explicit
  theme choice and source link. There is one page banner. Location and Back are a labelled region, without a second banner.
- Workbench (`/workbench`, and `#/capture` for old links) begins with the real horizontal file/sample/format command bar and an adjoining status/progress strip. The
  loaded capture follows as a source line, numeric summary, qualified assumptions and a message-type table. Counts come
  from the parser; the sample is labelled synthetic and never presented as a real flight. Synthetic scenarios sit in one
  closed "Sample scenarios" disclosure after the capture on every Workbench view (handbook/ARCHITECTURE.md AD-8).
- At `(min-width: 1200px) and (min-height: 880px)`, Frames fills the available desktop height. The left column contains
  heading, qualified capture counts, timeline, filters (check chips, Message, "Filter rows") and independently
  scrolling frame rows, with every column visible and the selected row kept in view (AD-10). The right column contains
  CRC wire/computed/result, the independently scrolling field tree, bytes and payload-opt-in export. The existing
  threshold and route adaptation remain unchanged. The masthead replaces the old sidebar; the redundant location line
  is visually hidden on this screen, while its breadcrumb remains available to assistive technology.
- At 1440x900, eight 44px header field targets, room for at least eight byte rows, frame rows and Export fit in the
  viewport. Header fields come first in the tree. Notes, timestamp, CRC and payload fields remain reachable by pane scroll.
- Smaller or shorter displays keep Frames and Frame details as two steps. Details has Decoded / Bytes / Header tabs.
  The intermediate 600–999px range uses a compact Menu and contextual details, rather than a squeezed analyzer.
- Below 1000px the labelled Menu opens the existing modal command sheet: focus stays inside, Escape closes it, and
  focus returns to Menu. At 320px the controls wrap, metrics use two columns and wide tables scroll only in their named
  regions. At 768px the summary expands naturally. Hex adapts from 16 to 8 or 4 bytes per row including ASCII.

## Routes and interaction

| Route | Screen |
|---|---|
| `#/capture` | Workbench (old link; same screen as `/workbench`): open a file or the engineering sample; summary and message types |
| `#/frames?check=&msg=&q=&page=` | Timeline, filters and frame list; analyzer when it fits. `q` matches message name, `sys:comp`, or a number (decimal or `0x` hex) as a message id or byte offset. Next/Previous issue stay inside the filter. A numeric `q` is explained under the filters. Below 600 px the list shows Check, Message and Note |
| `#/frames/<index>?tab=&f=` | Selected frame in the wide analyzer; contextual Details otherwise |
| `#/help` | Format help |
| other `#/` paths | Not found, with a Workbench link |

Legacy `#view=issues&msg=30&sel=f12` links still map into these routes. Route, title, H1, breadcrumb and current navigation
agree. Back preserves filters and undoes a typed `q`. A click anywhere on a row selects it. Wide row selection keeps list focus, ArrowUp/Down moves the selection, selecting a field
highlights its byte range, and clicking a byte selects its field. Left/Right in the bytes provide the keyboard equivalent.
Selection, filter and tab state remain in the URL. No parser, analysis or export logic belongs in visual styling.

## Accessibility and truthful states

Normal text needs 4.5:1 and focus/control boundaries need 3:1. Targets stay at least 44px, including nav, filters, field
buttons, tabs, pager, export and the checkbox label. Prose links use the inline exception. Focus remains visible;
200% text/zoom reflows and the root font follows the browser's default. Reduced-motion users get no transitions.

Every data screen retains loading, empty, no-match, error and out-of-range selection states. Progress and cancellation
use existing status announcements. Unsupported IDs are not CRC failures. Signatures are present but not verified.
Sequence-gap estimates carry the fully-observed-channel and in-order-arrival assumptions; they do not establish radio loss.
The AI-assistance disclosure stays visible in Format help.

JSON exports omit all raw payloads unless the user explicitly opts in, including familiar message IDs and damaged headers.
Capture exports are schema `mavframe-capture/2`: `messages` lists only types with valid frames, and ids seen only on
CRC-failed candidates are in `rejected_only_message_ids`. Saved runs store the summary-only report, which has no
`messages`, so both `/1` and `/2` saved runs still reopen.
Header-only unsupported/bad-flags candidates export neither payload nor an inferred CRC. A visual change must not change
this boundary or the cancellation race fix. For a visual-only change the C source, headers, Wasm, analysis core, generated definitions
and sample capture remain byte-identical. The version 4 protocol upgrade deliberately changes the
parser and definitions; the synthetic sample bytes remain identical and its v1 frame is now accepted.

## Verification

Existing `test_finding.mjs`, `test_routes.mjs` and `test_ui.mjs` cover row and export behavior, real route transitions,
linked selection, 44px targets (including deliberate shrink sabotage), theme persistence, both-theme contrast and axe.
Only the obsolete 216px rail and blue-palette assertions change for version 3. Desktop, 768px and 320px screenshots,
including grayscale silhouettes, are inspected in `Downloads/active/mavframe-packet-bench-evidence`.

## Local tools in version 4

Workbench keeps live radio and finite fuzz controls in named, initially collapsed sections.
Live counters distinguish the full bounded session from the retained byte tail. Reports
download actual capture-wide counters without raw payloads. The byte mutation dialog
keeps the eight header targets and byte rows available in the desktop analyzer; its native
modal traps focus and returns it to the opener or current route heading. Support options
state MIT rights and proposed services without pretending there is checkout or email capture.

Navigation uses three pinned Lucide glyphs (capture file, scan frames, reference book)
to distinguish actual destinations; adjacent labels supply their accessible names.
There are no decorative numbered navigation prefixes. Theme text names the next action.


## November 15 exact-path product routes

The post-restart brief supersedes the old navy/cyan theme and typography: warm sand
`#f6f0e4`, pale surface `#fffcf5`, amber action `#8a4800`, obsidian text `#252018`,
with IBM Plex Sans for controls and IBM Plex Mono for packet data. Light is the default;
the explicit remembered dark theme uses obsidian surfaces and `#ffc267` actions.
The existing linked frame list / field tree / bytes composition remains the central
instrument. Avoid marketing heroes or a generic metrics-card dashboard on these routes.

Exact paths `/`, `/anomalies`, `/stream`, `/system` enter decoder, findings, selected
packet comparison and live service checks; `/system`, `/reports`, `/settings` and the profile hash routes exist only in
server mode and land on the Workbench on a static host (AD-5). Legacy `#/` still opens the public landing,
and existing hash/profile workflows retain their routes. Product navigation stays visible
at mobile widths; tables retain their named scrolling regions. Route-specific filters,
row selection and tab state remain in query parameters. The public scenario selector puts
readable heartbeat/GPS/position/command fields before expert inspection. Parser validation and
contextual rate observations have separate labels. Context checks use CRC-accepted decoded
fields and increasing capture timestamps; command receipt never establishes execution or
authorization. The four synthetic fixture IDs are allowlisted in URL query state, isolated
per tab, and available offline. Methods, thresholds and provenance remain in disclosures.

Local UI/UX Pro Max searches are preserved under `artifacts/verification/post-restart/`.
The narrower search matched Data-Dense Dashboard; its unrelated enterprise marketing,
blue palette and Fira recommendations were rejected in favor of the user's exact brief.


## November 16 navigation and utility review

The verified UI/UX Pro Max refinement matches aerospace / Minimalism & Swiss Style. Preserve the existing sand/amber/obsidian instrumentation palette and locally bundled mono/data typography rather than importing its blue/futuristic font suggestions. Keep 4/8/16/24/32 spacing, 44px controls, tabular offsets and semantic CRC/anomaly status. Direct product mode presents Decoder, Anomalies, Stream and System as primary navigation; existing hash inspection/help pages are accessible in Inspection tools. Legacy Pages navigation remains. App/support/installation/offline actions share a labelled disclosure so parser progress and Cancel remain uncluttered. The account menu and theme remain reachable. Mobile sheet focus includes summaries; Escape closes a utility before the whole sheet. Native parser and Wasm are untouched. Route and scenario suites add375/1024 to existing320/768/1440 coverage.


## November 16 canonical workspaces and private storage

The four product destinations are `/overview`, `/workbench`, `/reports` and
`/settings`; `/` renders Overview. A persistent 232px desktop rail becomes the
existing focus-contained Menu drawer below 1000px. Packet capture, frame selection,
anomalies, byte inspection and format help remain contextual workflows with their
existing URLs and history. Sand, amber, obsidian and bundled IBM Plex typography
remain unchanged. Overview uses actual parser/capture status, Reports contains
real exports and owned saved runs, Settings holds server accounts, snapshots,
service diagnostics and the separate browser profile/offline tools.

Saving is explicit. A run stores the actual C/Wasm summary, source SHA-256, parser
settings and capture artifact, together with custom entry/include XML when used.
Reports omit raw payloads; the separately saved source artifact contains capture
bytes. Detailed timelines remain available through local capture exports. The
256MiB local parser limit is separate from the 32MiB-per-artifact server bound.
Private APIs are no-store and excluded from the service worker. Browser-only
hosting exposes honest unavailable server storage, while local parsing continues.

Custom definitions use an XML source container: 1MiB per XML file, 4MiB combined decoded source and 32MiB serialized artifact. Intake and restore share these limits; file count is bounded by those byte budgets and parser limits rather than an arbitrary64-file cap. XMLSerializer text nodes preserve quotes and exact source/include strings.
