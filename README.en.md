# LoL Audio Unpack Workbench

[简体中文](README.md) · [Integration](contract/v1/README.md#english-quick-start) · [Packaging](RELEASING.md#handoff-in-english)

This is the V4 workbench for [LoL Audio Unpack](https://github.com/Virace/lol-audio-unpack). Choose a champion, map or item in the left column. Filter by ability, event or media ID in the middle, then listen, check the source and save from the right column. Choose Simplified Chinese or English and use the Clean theme in light or dark mode, or switch to Hextech.

Select the record or title in the upper left to open **About** on either the source screen or the workbench. Check versions, components and licenses without losing your selection or playback. The three icons beside Virace open the author's GitHub profile, blog and Bilibili page. The GitHub icon in the workbench header opens the [LAU repository](https://github.com/Virace/lol-audio-unpack). **Download offline app** opens [Releases](https://github.com/Virace/lol-audio-unpack/releases). The offline app processes audio faster, keeps originals for offline playback and supports batch exports by champion or map.

The tour starts the first time you enter the web workbench or complete offline setup. It covers search and playback, favorites and the library, batch processing and job history. Use **Next**, **Back** or the arrow keys. Select **Skip tour** or press Esc to exit. In **Settings → Help**, choose a chapter or select **Restart tour** to replay the full guide. On the web, open **Library** or **Batch** to see what each feature does and where to download the offline app. The tour marks unavailable steps **Offline app only**.

On a phone, switch workspaces in the top bar. Tap the current name to open the directory, or the skin name to change skins. In **Filters**, tap an event category with an arrow to select it and show its options. Tap it again to collapse the options.

Swipe up on the mini player or tap the track title to expand the player and details. Swipe down on the header or tap the down arrow to collapse the player. You can also pull down on the details once you’ve scrolled to the top. Keep listening, skip tracks or export while browsing.

In **Settings → Appearance & layout**, enable **Compact rows** and choose **Save settings** to return to the workbench. **Reset column widths** closes Settings immediately and discards other unsaved changes.

**Web 1.2.0** requires API 1.3 or a later 1.x release and resource format 1. A same-origin WASM backend supplies game data and audio on the website. Older LAU releases keep their bundled UI. The static ZIP alone cannot read a game installation.

The [online workbench](https://lauw.oogoo.top/) uses the [LAU Web](https://github.com/Virace/lol-audio-unpack-web) WASM backend. Once the preview opens, select your installation in a browser that supports directory access. Game files stay on your device. The site updates independently of the bundled desktop UI. See [website delivery](RELEASING.md#handoff-in-english).

Find sounds and Batch share one champion and map list for the current game. Library lists saved entries. Switch to **Library** in the top bar to see a wave of sound around the record. Switch back to **Game** and the ring flips over. With reduced motion enabled, the top bar highlights the active source without playing the animation.

Opening Riot CDN selects Amumu and loads the base skin's sound list without starting playback. If Amumu is missing, the workbench selects the first champion in the regular roster. When you open a game folder, it waits for you to choose an entry before loading sounds. A specific entry from the library takes priority when you return. On narrow screens, tap the current name or **Choose a champion** to open the directory.

When a champion or skin takes time to load, the center pane shows the target, current step and elapsed time. You can still choose another entry in the left pane. Badges before event names identify the audio types in the filtered results. In **Mixed** groups and Media view, look for the type next to each sound.

Switching the interface language updates the results and sort order while keeping the query, selections and audio pack. Search for `Wukong`, `the Monkey King`, `MonkeyKing` or `62` to find the same champion. The Chinese interface also matches local names, titles, nicknames and pinyin.

When browsing one skin, hover over the right cover to reveal the arrows. Touch devices keep them visible. Click an arrow to switch skins and load the matching sounds. You can also focus an arrow and use the left and right keys. The arrows favor the base skin and skins with unique audio. The player shows a row of dots that expands into a waveform when you start listening. The cover, player and export controls stay in place while you scroll through the event, audio details and source.

You can search and select known skins as soon as the picker opens. Unverified skins stay in the list while the workbench checks which ones have unique audio. Retry the check, artwork or sound list separately. You can play a sound as soon as it is listed, even while the artwork loads.

When the backend supports [skin images](contract/v1/operations.md#皮肤原画), both Find sounds and Batch show artwork from the current source. Click a card or use the arrow keys to browse. Badges flag unique voice lines and sound effects. Choose **Browse audio** or **Only this skin** for one skin, or tick the upper-right boxes and choose **Apply** for several. In **Settings → Appearance & layout**, switch from loading portraits to square icons or turn off **Show skin preview strip** for a larger slideshow.

## Interface, audio, game names and exports

- **Interface language** starts with your browser preference. Use the globe to choose English or 简体中文. Confirm to save your choice. Changing the interface language keeps your selection and playback.
- **Game names** follow the interface by default. Use the language button beside roster search or **Settings → General** to follow game audio instead. Champion, skin, ability, map and item names change together. The shortcut disappears when both choices use the same names.
- **Default export names** in the export settings independently follow the interface or game audio. Override this for one export and check the path or batch example before confirming. Action labels follow the interface by default. Typed file names, locale folders, existing files and running jobs stay intact.
- With Japanese audio and Japanese names on screen, a Chinese interface can still export to `ja_JP/亚索/西部牛仔 亚索/`. Exporting again in another language may create a second copy.

[Game names](contract/v1/README.md#english-quick-start) come from the current client or a saved library snapshot. A notice explains when the original names must be used. The preference resumes when the requested data is available. Older providers retain their existing behavior. In **Paste IDs**, use aliases or numeric IDs. Use `hero:11` or `map:11` to resolve an ambiguous number.

**To use the offline app**, download the `full` archive for your system from [LAU releases](https://github.com/Virace/lol-audio-unpack/releases). Extract the complete archive and run `lau-web`. Each full bundle uses its own embedded page, which may differ from this version. Check the [installation requirements](RELEASING.md#handoff-in-english) before using a standalone workbench. Access to game files is read-only. You can also open an existing V4 library without a game installation.

### Game sources and audio languages

Choose a game folder or Riot CDN on either side of the record. In a browser, you can also drop a game folder onto this screen. During initial offline setup, click the record or focus it with Tab and press Enter to open an existing library. On phones, the CDN form opens directly and the folder option is locked. With site storage enabled, you can remember a read-only folder handle and your audio language. The browser checks for permission when you return. Use **Forget folder** in the source selector to remove the saved entry.

Open the game source selector in the top right. Choose an available audio language under the current folder or manifest, using its locale code to distinguish regional variants. A successful change of source or audio language stops playback and clears the selection. If the change fails, you can keep using the current list.

**[Riot CDN](contract/v1/riot-cdn.md)** lists versions from the backend and shows the major and minor numbers, such as `16.24`. Selecting a pair fills in both GAME and LCU. Different pairs can share a version. Each pair appears once. When there are no candidates, the input fields appear directly.

If the list is visible, select **Enter IDs or choose files**. Enter a 16-digit hexadecimal ID or use the folder button in either row to choose a `.manifest` file. **GAME supplies the audio and is required. LCU supplies game data and is optional.** Their major and minor versions must match. Revisions can differ. With GAME alone you can preview audio, but champion and skin lists may be incomplete. If LCU fails validation, correct or remove it before retrying.

The bundle URL is optional. Select **Check availability** to see the voice languages and, for manual input, the detected version. For the last successfully opened combination, the workbench restores the saved audio language. For other combinations, it tries the language you used with those IDs in this session, then the current audio language, then Simplified Chinese if available. GAME-only providers keep the single input. Checking is disabled when the provider lacks CDN support.

Choose an audio language and confirm. The workbench shows progress while it opens the source and prepares the roster and portraits. If loading takes too long, choose **Enter and load the rest in the background**. You can pause, resume or retry failed portraits. Sources without portrait data use default icons.

The offline app and web hosts with site preferences enabled keep recent manifest IDs in this browser for this site. The same GAME paired with different LCU IDs has separate entries. **Forget entry** also disables automatic startup for that entry and leaves the current source open.

The web workbench remembers the last source and audio language you opened successfully. With IDs and the default URL, it goes straight to the orbit animation while checking the manifests and audio language. Even with cached manifests and portraits, checking the version and loading the roster and champion sounds may require additional CDN requests. Cancel while waiting, or clear **Open these manifests automatically next time** in the source selector. If the check fails or the audio language is unavailable, the form reopens so you can retry or choose another language. After using files or a custom URL, reselect the files or reenter the URL before checking the prefilled IDs. If site storage is unavailable, changes last only for the session. See [manifest handling](contract/v1/riot-cdn.md).

With read feedback enabled, the workbench shows bytes received and the transfer rate in KB/s. During a read, “— KB/s” means the rate is not yet available. In **Settings → Help → Recent reads**, search for an action, request ID, bundle or byte range to distinguish retries, errors and cancellations. The log stays on this page. Retry failed audio details in place. If the browser blocks playback, click **Play** to continue.

### Browser selection and downloads

With a compatible [browser provider](contract/v1/README.md#english-quick-start), select sounds across champions, skins and maps with the same source and audio language. The web workbench allows **500 distinct audio positions** at once. If adding a group would exceed the limit, the entire addition is declined and your previous selection stays intact. Choose fewer sounds, download in smaller groups or use the offline app for larger jobs.

Review the selection before exporting. Group by target, type or event, keep only unique sounds, or choose separate languages for game names and action labels. Grouping by event puts a copy in each linked event folder. You can name a single sound after a voice line. Multiple files or folders automatically produce a ZIP. Preview its paths before confirming and check the download in your browser.

You can select all results and export without scrolling through the list. After you click **Download ZIP**, the dialog shows the number of selected sounds, the planned file count and elapsed time. The browser fetches uncached audio from Riot CDN as needed. You can cancel during preparation and keep your selection.

With [progress feedback](contract/v1/delivery.md#provider-checklist), preview and download show the current stage, positions or files processed, and any read retries. A progress bar appears when the stage total is known. Without progress reports, the moving light indicates that the ZIP is still being prepared. The browser starts the download when the archive is ready.

With partial delivery, if one of 500 WAV conversions fails, the browser automatically downloads one ZIP with 499 WAV files and a failure report. Exporting both formats preserves successful originals. The dialog lists successful and failed file counts, filtered positions and reasons for each failure. No download starts if all files fail, the filter excludes everything or the archive cannot be finalized. Older providers still require all files to succeed.

When enabled, site preferences remember the language, layout, playback settings and whether you finished or skipped the tour. Clearing site data removes these records. Download files on the web or select the heart in a row or the offline player to save the original to your library. Removing a favorite keeps its audio in **All saved**.

## Develop the interface

Use Node.js 24 and the aube version pinned by `devEngines.packageManager` in [package.json](package.json). Run these commands at the repository root. No Python environment, game data or other checkout is required. Keep the local virtual store setting in [aube-workspace.yaml](aube-workspace.yaml) for React type resolution and license collection. Include `aube-lock.yaml` with dependency changes.

~~~sh
aube install --frozen-lockfile
aube run check
aube run build
~~~

The checks cover the UI, contract, examples and public entry point. Vite writes the page to `dist/`. Use `aube run watch` to rebuild on changes. To preview the local LAU build, install the package in LAU as described below and open the URL printed by `lau-web`. The provider supplies current aliases, ability terms, labels and business messages at startup.

- To preview the website, run `aube run site <workbench-manifest> <web-backend-manifest> --serve` with the [matching attachments](RELEASING.md#handoff-in-english). Open the printed loopback URL. Local previews supplement backend candidates with a static list. Add `--backend-only` to match the deployed site.
- For local LAU, run `aube run package`. Pass the matching manifest and static ZIP under `release/` to `tools/workbench.py install` in the LAU checkout. Restart `lau-web` and check both version numbers. See [handoff instructions](RELEASING.md).
- For your own provider, extract the contract ZIP and import `mountWorkbench` from `dist/workbench.js` in a same-origin host. Try the [one-file example](contract/v1/examples/basic.js) and implement the [public backend interface](contract/v1/index.ts). Optional features are enabled individually.
- Check the actual event, source and exported bytes with an isolated local profile. Test keyboard controls, playback, autosave and background requests under a minimal provider. Keep simulated permissions separate from native picker results.

The original files came from `frontend/` at LAU `v4-pre` baseline `8e52caa`. This repository retains the [AGPL-3.0-only license](LICENSE). Packages include dependency notices and licenses. No game media is included.
