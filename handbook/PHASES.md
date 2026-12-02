# Phases: four-role plan

Written 2026-11-29 against `main` at `e31bca6`. Each phase is one GitHub issue, one branch from the latest `main`, one
pull request. Roles and rules are in the "Four-role workflow" section of [AGENTS.md](../AGENTS.md); requirements are in
[PRD.md](PRD.md); invariants (AD-1 to AD-7) are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Audit at `e31bca6` (Phase 0)

Gates run locally on macOS (Apple clang, Python 3.12 venv with `requirements-dev.txt`, Node 24, Playwright Chromium),
one suite at a time.

| Check | Command | Result |
|---|---|---|
| C build and tests | `cmake -S . -B build -DMAVFRAME_WERROR=ON && cmake --build build && ctest --test-dir build` | 3/3 (`test_mavframe`: 1,022 checks, 0 failures) |
| Python | `python3 -m pytest tests -v` | 21 passed |
| Wasm and helpers | `node --test tests/web/test_wasm.mjs … test_display_fields.mjs` | 27/27 |
| Browser gate | `node --test --test-concurrency=1 tests/web/test_finding.mjs test_routes.mjs test_ui.mjs test_upgrade.mjs` | 62 passed, 1 skipped (screenshots) |
| PWA MIME (CI only) | `node --test tests/web/test_pwa_mime.mjs` | 2/2 |
| ASan + UBSan | `cmake … -DMAVFRAME_SANITIZE=ON`, ctest, pytest with the sanitized dump | ctest 3/3, pytest 21 passed |
| ASan Wasm comparison | `MAVFRAME_DUMP=… MAVFRAME_GLUE_DUMP=… node --test tests/web/test_wasm.mjs` | 5 passed, then the run hung (a sanitized `glue_dump` sat idle at 0% CPU); cause not diagnosed; stopped after 11 min. Green in CI on Linux. |
| Install consumer | `CC=clang sh tests/install/check_install.sh` | passed |
| Generated files | `gen_crc_extra.py`, `gen_web_defs.py`, `gen_sample_tlog.py` diffs | no differences |
| Wasm reproducibility | `sh tools/build_wasm.sh` (ziglang 0.17.1) then `cmp` | identical to `docs/mavframe.wasm` |
| HTTP runtime | `pytest -q tests/http_server_regression.py` (Python 3.13) | 25 passed, 9 subtests |
| Reference sync policy | `pytest -q tests/cloud_rls_regression.py` against a disposable `postgres:16` | 60 passed |
| Fuzz | libFuzzer targets | not run locally: Apple clang has no libFuzzer runtime. Green in CI. |

Web tests that no gate runs, run one at a time:

| File | Result |
|---|---|
| `test_auxiliary_privacy.mjs` | 9/9 |
| `test_custom_dialect.mjs` | 6/6 |
| `test_link_health.mjs` | 3/3 |
| `test_local_profile.mjs` | 21/21 |
| `test_pages_scenarios.mjs` | **0/1**: waits for `.nav a[data-route="frames"]`, which the current navigation no longer has. The selector was stale, but updating it showed a product regression too: the new Frames tab dropped the loaded scenario from its link, so a copied URL lost it. Agent 3 fixed both (see Phase 3). |
| `test_private_operations.mjs` | 6/6 |
| `test_product_routes.mjs` | 18/18 |
| `test_scenario_ui.mjs` | 10/10 |
| `test_scenarios.mjs` | 11/11 |
| `test_sync_provider.mjs` | 4/4 |
| `test_workspace_races.mjs` | 7/7 |
| `test_workspace.mjs` | 4/4 |

### Gaps found

1. **Stale measurements.** `README.md` says its performance and size numbers describe an earlier baseline and must
   not be quoted. It also cites 967 and 1,014 native checks; the current build prints 1,022. → Agent 1, Agent 4.
2. **No real-capture comparison.** The differential test uses generated frames only. `docs/sample/real-flight-provenance.md`
   names a public capture (dronekit-la-testdata `flight.tlog`, SHA-256 `16c79fed…1523`) that no test compares with
   pymavlink. → Agent 1.
3. **Hard-coded local paths.** Chrome defaults to `/Applications/Google Chrome.app/...` in `test_auxiliary_privacy.mjs`,
   `test_workspace.mjs` and `test_workspace_races.mjs`; `test_upgrade.mjs` writes to `/tmp/...`; the README quickstart
   and `docs/verification/runtime.md` create venvs under `/tmp`. → Agent 2.
4. **Links to other apps and github.io.** Two "Other apps" menus in `docs/index.html` link to FlightSeal on github.io;
   canonical and share-card URLs point at `anirudh763.github.io/mavframe`. → Agent 3 removes the menus; Agent 4 repoints
   canonical, share-card and any remaining app links.
5. **Account and sign-in wording on the public page.** The landing header offers "Log in" and a local-profile form;
   a "Team and cloud interest" section and an optional cloud-sync panel are reachable. → Agent 3.
6. **Stale test and a scenario-link regression.** `test_pages_scenarios.mjs` (above). → Agent 3, which owns navigation; fixed there.
7. **Published non-app documents.** `docs/CLOUD_SYNC.md`, `docs/ENVIRONMENT.md`, `docs/SUPABASE_SYNC_SETUP.sql`,
   `docs/UPGRADE_CONTRACT.md` and `docs/verification/*.md` ship with the site. Root `FINOPS_AND_PRICING.md`,
   `SERVER_WORKSPACES.md` and `INTERVIEW_BRIEF.md` describe proposals or older code. → Agent 4.
8. **No Vercel project; no repository homepage.** → Agent 4.
9. **Root `ARCHITECTURE.md` mixed hosted and local-server modes.** Fixed in Phase 0: moved to
   [handbook/ARCHITECTURE.md](ARCHITECTURE.md) with the data flow and trust boundary.

10. **Tests outside CI.** 12 web test files (table above) run in neither CI nor an AGENTS.md gate, including
    `test_auxiliary_privacy.mjs`, which PRD R5 cites. → Agent 4 adds them to CI or says why not.

No broken relative links were found in the 30 tracked Markdown and HTML files on `main`.

## Rules for every phase

- Branch from the latest `origin/main`. Stage explicit paths; never commit `.vercel/`, `.vibe-wise/`, `_bmad/`,
  `_bmad-output/` or `.claude/`.
- Run test suites one at a time. Report exact commands and counts from the final head.
- Show an empty diff for `src/ include/ web/wasm/ docs/mavframe.wasm` and the CI `cmp`, unless a new failing test proves
  a parser defect (AD-3).
- Any shipped `docs/` change bumps `CACHE` in `docs/sw.js`; verify offline readiness and the waiting-worker update (AD-6).
- For each failing test, decide whether the test or the product is wrong and say which, with evidence. Never loosen an
  assertion to pass.
- Two independent critics and green CI on the exact head SHA before a merge.
- Merging, creating issues, linking hosting and changing repository settings are out of scope for agents
  ([AGENTS.md](../AGENTS.md)). For the 2026-11-29 task the owner authorized: creating issues; squash-merging the
  Phase 0, 1, 2 and 4 pull requests once CI is green; and setting the repository homepage. Linking the Vercel project
  and connecting GitHub `main` is a task instruction for Agent 4. Phase 3
  stays a draft for the owner. That authorization ends with that task.

## Phase 1: Agent 1, System Engineer (`feat/sys-measure-and-real-capture`)

Work:
- `tools/measure.sh` (or similar) runs `bench/bench.c` (`mavframe-bench`) and `tests/report.py` and writes one dated file
  per run to `handbook/bench/` with CPU model, core count, OS, compiler versions, Python and pymavlink versions, commit
  SHA and date.
- A CI job on `ubuntu-latest` runs it on `workflow_dispatch`. A `workflow_dispatch` trigger only becomes runnable once the
  workflow is on the default branch, so the job also runs on `pull_request` when the script or bench sources change.
  The committed output comes from that CI run, never from a laptop; the PR names the run and its head SHA.
- `tools/fetch_real_capture.py` downloads the dronekit-la-testdata `flight.tlog` to a git-ignored cache and refuses it
  unless its SHA-256 is `16c79fedb900a61e9f67bca6133dd49a40a66f6b431e75138c8d9023c9a31523`.
- A Python test compares `mavframe-dump` and pymavlink (ArduPilotMega dialect, MAVLink v1) on that file, frame by frame,
  and classifies every difference. Tlog timestamps (8 bytes before each record) are accounted for, not counted as errors.

Acceptance checks:
- The real-capture test runs in CI (not skipped) and fails if a difference is unexplained.
- `handbook/bench/` holds a CI-produced file whose header names the runner CPU, cores, OS, compilers, SHA and date.
- Sanitizer and fuzz jobs stay green; frozen paths unchanged (or a failing test proves a defect, per AD-3).

## Phase 2: Agent 2, Back-end / CLI Engineer (`feat/api-cli-ergonomics`)

Work:
- From a fresh shell, `cmake -S . -B build && cmake --build build` then one documented `mavframe-dump` command on the
  bundled sample works.
- Confirm exit status 0 on success and non-zero on unreadable input, with a test if one is missing.
- Use the existing machine-readable output if `mavframe-dump` has one (one line per frame on stdout, counters on stderr);
  add JSON lines only if none exists, with a test.
- Remove hard-coded local or macOS-only paths from tools and tests (gap 3): default to Playwright's bundled Chromium
  unless `CHROME_PATH` is set, and to `os.tmpdir()` for scratch output.
- Replace the three-command `/tmp` venv quickstart with one documented command.
- Done in Agent 2 except `docs/verification/runtime.md`, whose `/tmp` venv paths are left for Agent 4, which moves
  that file out of `docs/` (editing it in place would force a `CACHE` bump for a file about to move).

Acceptance checks:
- The documented commands run verbatim in a new shell; the PR shows their output.
- `git grep` finds no `/Users/`, `/Applications/` or `/tmp/` default in `tools/` or `tests/`.
- Frozen paths unchanged.

## Phase 3: Agent 3, Front-end / UX Engineer (`feat/ui-linear-flow`, merged as #28 on 2026-12-02)

Navigation rules (checked by a new Playwright crawl test from a fresh context, recorded failing on `main` first):
- Every navigation item shows usable content to a first-time visitor with no prior state.
- No two items lead to the same view.
- No view's primary action returns the user to the view they came from.
- Help and offline text lives in one place.
- "Anywhere" means everything reachable by clicking from a fresh visit, including the public landing menus.

Work:
- Remove the "Other apps" menus and every reference to other apps or a portfolio from the page, manifest and service
  worker.
- Remove "Account and service settings", local-profile, team and cloud-sync entry points from the hosted UI. Their code
  and tests stay, unlinked; the PR lists them, and any screen still reachable only by direct URL, for the owner.
- No offline banner on first load.
- Overview: one primary action, "Run synthetic demo", landing on Workbench with the sample loaded and the first finding
  selected; one secondary action, "Open capture".
- Reports appears in the navigation only if it shows content without prior state.
- No "unavailable on this host", account or sign-in wording.
- Update tests that assert the old navigation, including `test_pages_scenarios.mjs`; list every changed assertion.

Acceptance checks:
- Crawl test passes on the branch and fails on `main`. It records network requests and fails on any request to
  `/api/*`, `/healthz`, `/readyz`, `/metrics` or a sync provider, and on any 404 (AD-5). Settings, if it stays in the
  navigation, shows usable content without those requests.
- Keyboard, focus, axe (light and dark) and 320/768/1440 px checks pass; before and after screenshots at 390 and 1440 px.
- `CACHE` bumped; frozen paths unchanged.
- Built after Agent 4 merged (a change from the original order, so that the branch starts from the newest `main` and
  its Vercel preview exists on first push). Live `main` keeps the Agent 3 items until the owner merges it.

Outcome (PR #28, issue #27, merged 2026-12-02):
- Navigation is Overview, Workbench and Help. Help holds format help, offline use and support. Reports and Settings
  appear only where the server stores data (the `server-persistence` marker); on the static site Reports has no
  content without a capture, and Workbench already exports.
- Unlinked, code and tests kept: the account menu, Log in / Create account links (header, landing, workspace bar),
  Save to profile, the landing "Team and cloud interest" form and the `<server-workspace>` panels. The "Other apps"
  menus and the landing's separate offline line were removed.
- Reachable only by typing the URL: `/settings`, `/reports`, `/system`, `#/login`, `#/signup`, `#/profile`, `#/saved`.
  `/settings` and `/system` still request `/healthz`, `/readyz`, `/api/system` and `/metrics`; on Vercel those are 404.
- On the GitHub Pages copy (`/mavframe/`), the main navigation links are absolute (`/workbench`) and leave the prefix.
  Vercel is the hosted target, so this was left.
- `test_crawl.mjs` passes 8/8 on the branch and fails 5 of 8 on `main`'s `docs/` (its axe, width and target-size checks
  pass on both). Screenshots before and after, at 390 and 1440 px, are in `handbook/assets/agent3/`.

## Phase 4: Agent 4, DevOps and Docs (`chore/ci-vercel-readme`)

Work:
- All CI jobs green.
- `.gitignore` gains `.vercel` before the project is linked. `.vercelignore` and `vercel.json` serve `docs/` with
  rewrites so `/overview`, `/workbench`, `/reports` and `/settings` load on refresh; `.wasm` served as
  `application/wasm`; `X-Content-Type-Options: nosniff` and a `Referrer-Policy`. `/api/*` and missing assets are not
  rewritten to the app shell (AD-5). A header Content-Security-Policy is added only if the live smoke test passes with
  it.
- Link the Vercel project and connect GitHub `main`; no deploy from the local folder; no tokens in any file. Read the
  production domain from the project rather than assuming one.
- Canonical and share-card URLs point at the Vercel address; no app link points to github.io.
- Before merging, run the smoke script against `docs/` served locally with the same rewrites and headers. After merge,
  smoke-test the live URL with Playwright (zero console errors, wasm loads, synthetic demo runs, 320/768/1440 px), then
  `gh repo edit --homepage <vercel-url>`.
- Rewrite `README.md` (600 to 900 words by `wc -w`, one CI badge) in the order the owner set: pitch, live link, one
  command, screenshot, Problem, Idea, Mermaid architecture, Try it, Evidence (at most five numbers, each linked to the
  Agent 1 file), Design decisions, Limits, Next steps, AI-assistance disclosure naming HashWing (anirudh763/flightseal)
  as a product that ships this parser.
- Move reference material to `handbook/` and undeployed proposals (pricing, server workspaces, cloud sync) to
  `proposals/`. Rewrite `INTERVIEW_BRIEF.md` against current code with `file:line` references and move it to `handbook/`.

Acceptance checks:
- Zero broken relative links, including in `AGENTS.md` and CI.
- README word count and command run literally from a fresh shell.
- The live smoke test (`tests/web/smoke_live.mjs`) passes: zero console errors on boot and the synthetic demo at
  320/768/1440 px, HTTP 200 on refresh of the product paths, 404 (not the app shell) for `/api/*`, health paths and
  missing assets, and the Wasm MIME, nosniff and Referrer-Policy headers. Opening Settings on the static host logs four
  404 console errors for the server health checks until Agent 3 removes them; the smoke test does not hide that.
- No Content-Security-Policy header: the page already enforces its CSP through a `<meta>` tag, and previews are behind
  Vercel deployment protection, so a header policy could not be checked live before merge.
- The repository homepage is the Vercel URL. GitHub Pages still serves the old site; turning it off is a settings
  change outside this task's authorization.
- Until the owner merges Agent 3, live `main` still has the Agent 3 items; the final report says so. (Agent 3 merged
  as #28 on 2026-12-02.)
- Hazard: Vercel serves at the root, so production shows the canonical workspace mode (`parseHash` in `app.js`), never
  publicly hosted before, with the pre-Agent-3 UI. Before merging, record what the app requests on boot and on
  Settings at the root; the smoke test covers boot, the synthetic demo and the four routes, and says what it does not.
