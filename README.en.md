# LoL Audio Unpack Workbench

[简体中文](README.md) · [Online Workbench](https://lauw.oogoo.top/) · [Integration](contract/v1/README.md#english-quick-start) · [Packaging](RELEASING.md#handoff-in-english)

Standalone frontend workbench for [LoL Audio Unpack](https://github.com/Virace/lol-audio-unpack) V4. Search, filter, preview, and export League of Legends game audio either directly in the browser (WASM) or with the local desktop app (`lau-web`).

![LoL Audio Unpack Workbench showcase: Hextech 3-column workbench, Clean Light English UI, Star-Orbit source picker, and Clean Dark mobile view](docs/images/workbench-showcase.png)

## Quick Start

- **Online Workbench (No Install)**: Open [lauw.oogoo.top](https://lauw.oogoo.top/). Powered by the same-origin WASM backend from [LAU Web](https://github.com/Virace/lol-audio-unpack-web), it reads a **local game folder** in read-only mode (game files stay on your device) or loads audio directly from **Riot CDN** manifests (GAME required, LCU optional).
- **Offline Desktop App** — Download the V4 portable archive for your system from [LAU Releases](https://github.com/Virace/lol-audio-unpack/releases), extract it in full, and run `lau-web`. It supports local game folders, Riot CDN, and existing V4 libraries. The `lau` CLI runs independently. For 4.0.0-pre.1, choose the `full` archive. Later V4 releases provide one archive per platform. To install a build from this repository into a local LAU checkout, see [Packaging & Handoff](RELEASING.md#handoff-in-english).

With a local build that supports `lau web`, run `lau web --game ./game --locale zh_CN` to open a game temporarily or `lau web --cdn 16.24` to check a specific patch. Each window applies this choice once. Refreshing after switching sources leaves the startup choice behind. Use `--output ./clips` for the initial export folder. You still confirm the library location on first use.

## Key Features

- **3-Column Search & Preview**: Browse champions, maps, or items on the left (supporting localized names, titles, aliases, pinyin, and numeric IDs); filter by ability, event, audio type, or media ID in the center; inspect skin artwork with quick skin switching, waveform playback, audio parameters, raw events, and source details on the right.
- **Independent UI, Game Names & Export Naming**: Switch between English and Simplified Chinese without losing queries, selections, or playback. Game entity names and export folder/file names can independently follow either the UI language or the game audio locale, with per-export overrides.
- **Three Themes & Responsive Layout**: Includes **Hextech**, **Clean Light**, and **Clean Dark** themes (with portrait/cover dynamic accent tinting in Clean themes), optional compact row density, and a mobile-friendly layout with an expandable mini player.
- **Flexible Export & ZIP Packaging**: Export original WEM files, converted WAV, or both; organize folders by target, type, or event, filter out shared audio, and preview output paths or archive layouts before downloading.

### Online Workbench vs. Offline Desktop App

| Capability | Online Workbench (WASM) | Offline Desktop App (LAU V4) |
| --- | --- | --- |
| Game sources | Local read-only folder (desktop browsers) / Riot CDN | Local read-only folder / Riot CDN / existing library |
| Search, skin artwork & waveform preview | Supported (mobile uses Riot CDN) | Supported |
| Cross-list multi-select & export | Up to **500** distinct positions per ZIP (with progress & partial delivery) | Direct downloads & local disk writes |
| Favorites & offline library | Info only on desktop browsers, hidden on phones | Save originals & play offline |
| Batch export by champion / map | Info only on desktop browsers, hidden on phones | Background jobs, history & retries |
| Preferences & source recall | Stored in browser site storage | Persisted in local app config |

The local workbench defaults to WAV and keeps originals in the library. Choose **Original files** or **WAV + originals** to take the originals with you. For batches, **Save to library only** leaves the export folder untouched.

Local services with hard link checks default to linking originals unless you saved a preference. Deleting an export keeps the library original. Editing it in place changes both. Clear the checkbox for independent copies. If the folders are on different volumes, change the folder or choose **Turn off hard links and continue** to make copies the default. WAV files are always separate.

## Compatibility

**Web 1.5.0-pre.1** requires **API 1.3** or a later `1.x` minor release and resource format `1`.

The top left shows the channel and build on the web and preview sites. Open **About** to check the loaded site revision, Workbench, WASM and API versions, follow source commit links or copy version info. Open tabs keep their original version.

- Older LAU builds continue using their bundled UI; the static workbench archive cannot read game files without a compatible backend.
- Optional features (paired Riot CDN manifests, skin art, localized game names, download progress, partial ZIP delivery, etc.) are negotiated independently during the startup handshake. See [contract/v1/README.md](contract/v1/README.md#english-quick-start).

## Development & Integration

Building this repository requires **Node.js 24** (`mise` reads `.node-version`) and the **aube** version pinned by `devEngines.packageManager` in [package.json](package.json). No Python environment, game files, or other repositories are required.

```sh
aube install --frozen-lockfile
aube run check
aube run build
```

- `aube run check` runs TypeScript and Prettier checks plus regression tests for local startup choices, update channels and site delivery.
- `aube run build` / `aube run watch`: Builds (or watches) static output into `dist/`.
- After changes to LAU updates, build first and run `aube run test:updates`. A dedicated BSK session and a mock same-origin service check the three platforms, invalid assets, route changes and click targets without downloading archives. The build workflow runs this check after packaging.
- After changes to waiting feedback, search, or downloads, build first and run `aube run test:waiting`. The command creates a dedicated session in BSK's `default` browser, mounts the current `dist/` output, controls backend responses locally and closes the session it created. To debug, pass `--session <session-id>` with a dedicated foreground blank tab or waiting test page. Add `--trace <new-file>` to save frame data or `--fault replay` to confirm a restart fails the check.
- The [build workflow](.github/workflows/release.yml) runs the same command after packaging and before upload. Isolated runners set `WAITING_CHROME` to the Chrome executable name or path and use a fresh profile for each group. The default checks cover slow searches, stage changes, handoffs and concurrent downloads. New `*.case.mjs` files run automatically. Register required operations in [run.mjs](tests/waiting/run.mjs) so that missing or incomplete cases fail the check.
- Run `node tests/waiting/site.mjs --session <session-id> --site <site-zip>` in a dedicated foreground session to test both archived components against the real Riot CDN. It opens Amumu with the 16.24 manifest pair and switches to Ahri. By default it enters as soon as the early entry button appears. Add `--full` to wait for portraits or `--trace <new-file>` to save frame data.
- Keep [aube-workspace.yaml](aube-workspace.yaml) intact for React type resolution and third-party license collection, and commit `aube-lock.yaml` with dependency updates. Search terms, ability names, labels, and business messages are supplied by the backend at startup.

### Next Steps

- Import the [audio history module](docs/audio-history.md) to read two snapshots from a same-origin directory and compare them offline. The workbench does not load history on startup.
- Run `aube run site <workbench-manifest> <web-backend-manifest> --serve` to preview the site with the versions supplied by the WASM backend. See [Handoff in English](RELEASING.md#handoff-in-english).
- **Package for Local LAU**: Run `aube run package` and pass the generated manifest and static ZIP under `release/` to `tools/workbench.py install` in your LAU checkout. See [RELEASING.md](RELEASING.md#handoff-in-english).
- **Integrate a Custom Backend**: Extract `-contract.zip`, import `mountWorkbench` from `dist/workbench.js` in a same-origin host, and start with the [one-file example](contract/v1/examples/basic.js) and [integration guide](contract/v1/README.md#english-quick-start).

## Origin & License

Originally split from `frontend/` at LAU `v4-pre` baseline `8e52caa`. Licensed under [AGPL-3.0-only](LICENSE). Release packages include dependency notices and licenses. No game media is included in this repository or its releases.
