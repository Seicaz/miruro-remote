# Miruro TV

An experimental standalone Samsung TV app for Miruro.cx, targeting Tizen 7.0 or newer. It installs under its own **Miruro TV** icon. It shares remote controls with the TizenBrew module in the parent folder. You can keep both installed.

## Install on a Samsung TV

1. Open [Build Miruro TV](https://github.com/Seicaz/miruro-remote/actions/workflows/build-tv.yml) while signed in to GitHub. Select a successful run on main and download the **MiruroTV** .wgt from Artifacts.
2. Set Developer Mode's **Host PC IP** to your computer's LAN address and restart the TV. Both devices need to be on the same network.
3. In [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung/wiki), select your TV, choose the local .wgt, and install. It signs the widget for the TV. Keep the signing certificate on your computer for future installs.
4. Keep Developer Mode **on**, set **Host PC IP** back to **127.0.0.1** and restart the TV again. An automatic first launch from the installer can show a setup reminder until this is done.
5. Open **Miruro TV** directly from Apps. Expect one brief close and reopen while the companion connects to the app's window. Choose **Browse Miruro** or **Search**. The site loads over the Internet.

Keep the working TizenBrew module available until you verify the new app on your own firmware. This is a developer build. There is no Samsung Store release, TV certification or guaranteed performance gain.

## Episode playback in Remote 0.1.18

Fully exit and reopen Miruro TV with automatic updates on. On widgets 1.0.2 through 1.0.10, press **Back** on Miruro and look for **Remote v0.1.18**. Widget 1.0.11 bundles the same controls if the update check fails.

The remote opens episode links directly and leaves the player's settings menu alone during startup. It blocks pop-ups and external links and limits the embedded strm.cx player's ability to navigate the TV window. The browser may restart the frame load once to apply those limits. These controls cannot remove ads included in a video stream.

### Video quality

Start an episode and open **Back → Video quality**.

- **Highest available** is the default preference. On Vidstack, the remote uses the playing video's list of renditions to select the highest resolution as playback starts. If several entries share a height, it prefers the highest bitrate. This works without opening the gear or pressing any buttons on startup.
- If the picture stays at 480p, highlight **Highest available** and press **OK**, even if it already has a checkmark. On the strm.cx player this also checks the Quality submenu, enables **Always HD** when the switch is confirmed off, and can select a resolution through the menu if the direct controls are unavailable. The player decides whether to remember Always HD across episodes.
- **Auto** lets the player adapt where available. On the same gear menu it also disables a confirmed Always HD switch when an Auto option exists. A switch with an unreadable state is left alone.
- The checkmark indicates your preference. **Playing** shows the decoded video resolution. **Highest offered** and its bitrate describe the menu option. Play for a few seconds to let buffered video finish. If the resolution stays low, check the status for a missing button, menu or list.
- **Anime4K Upscale** is automatic by default. After playback starts, the remote checks the active player for a labeled switch and turns it on once if it is off. This check leaves the gear closed and skips missing, disabled or unreadable switches. The player chooses the renderer. If the player turns the effect back off, the remote leaves it off for that source.
- **Back → Video quality** shows the detected Anime4K state separately from the saved **Auto-enable Anime4K** preference. Choose **Disable Anime4K Upscale** if playback stutters. This also stops automatic enabling on future episodes. **Enable Anime4K Upscale** restores it. The preference is saved locally on the Miruro site. On a player that only creates the switch when settings open, use **Enable Anime4K Upscale** manually.
- **Check again** reads status without opening settings. **Inspect player menu** opens the player's settings to read its list of resolutions and any available switch states without changing the selection. Look for a line such as **Player menu • Auto / 1080p / 480p**. Each server and episode can offer different resolutions. Upscaling does not change the source resolution.

## Subtitles

1. Start an episode with **Audio → Sub**. The remote respects an existing default caption track. A player can list several language names without supplying dialogue for each one.
2. Choose **Back → Subtitles → TV text • English**. Give it a few seconds during dialogue. Your choice is remembered in this Miruro site's local storage. If the player has a language control you can use **Player • English** to let it handle captions instead. **Player CC button** toggles the player's caption control and can turn captions off if already enabled.
3. Reopen **Subtitles** to see the result at the bottom. **Browser track** or **File reader** shows the number of timed entries. **Player text** means the remote saw the player's own dialogue. **0 lines** means no timed entries have been read. If the player is still loading, choose the first option to retry. If a file remains unavailable, try a different server. Subtitles embedded in the picture are independent of these controls.

TV text uses white lettering with a thin black outline and a transparent background. It first uses the browser's caption tracks or the player's own caption display. If the selected track is empty, the remote can read its declared subtitle file with a regular browser request. It omits credentials, respects browser access restrictions and limits the response to 2 MiB. The backup reader handles plain dialogue from WebVTT, SRT and standard ASS Dialogue entries. It does not preserve karaoke effects, fonts or positioning. All dialogue stays in the player document. The remote stores only the language preference, track label and mode.

## Updating from 1.0.0 or 1.0.1

Install the new widget over the old one with the same signing certificate. Startup changes are part of the widget and require a local install. A remote script update cannot replace the launcher. The startup screen shows the installed version, current step and any error code. Use OK to retry after an error.

Versions 1.0.2 and later check that the remote is present after the site opens. The TV home screen should say **What’s on tonight?**. Press **OK** on **Browse Miruro** to highlight the first visible title in mint. Move with the arrows, then press **OK** again to open it. Press **Back** on the website to open the remote menu. If the site only scrolls, check which version appeared on the startup screen, whether the TV home screen appeared and whether Back opens the menu.

| Code | Where startup stopped |
| --- | --- |
| S10 | The TV did not confirm service launch. Note the Samsung error name. |
| S11 | Samsung accepted the request. Neither the port nor the application control result was available. |
| S12 | The service port opened but there was no valid response. |
| S20 | Developer Mode or Host PC IP needs attention. |
| S21–S26 | Service restart, component loading, or local storage failed. |
| S30–S33 | The service answered but the developer relaunch or player connection failed. |
| S40 | The TV blocked navigation to the site. |

## Remote

| Button or menu | Action |
| --- | --- |
| Arrows and OK | Move and select. On the TV home screen, Back reveals the site. |
| Back on the website | Open the remote menu. Choose **Miruro TV home** to see your library. |
| Add to favorites | Save the current series from its episode page. Use the same menu to remove it. |
| Continue watching | Open a saved episode and attempt to resume once its player has a matching duration. |
| Full-screen video or player | Expand the player. OK toggles playback, Left and Right skip 10 seconds, Up shows time, Down leaves. |
| Video quality | See current resolution, choose Highest available or Auto, and toggle Anime4K Upscale. |
| Subtitles | Choose a language, TV text, player controls or Off. |
| Playback check | Inspect player connectivity, dropped frames where available, and keep-awake status. |
| Blue on initial startup | Toggle automatic remote updates. The setting is saved. If the check is already in progress it applies on the next launch. |

The TV library holds up to 40 favorites and the most recent episode per series for up to 12 series. It stores titles, watch paths and playback times in the current Miruro website's local storage. The website can access that storage. Another TV, another site origin or a different installation can have a separate library. Clearing site data erases it. Existing history is not imported. Playback progress is sampled at roughly 10-second intervals and on pause. A video that is nearly finished drops off the list. Controls and wake lock depend on the website's player, TV firmware and browser support. The app uses the site's existing HTML media player.

## How it works and updates

- The widget packages a launcher and a small companion service inspired by the [TizenBrew developer-mode launch design](https://github.com/reisxd/TizenBrew). The launcher explicitly starts the service and requests a reply through [Samsung AppControl](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/application-api.html). Independently, two [named trusted message ports](https://github.com/SamsungDForum/SampleWebApps-MessagePort) communicate using the same fixed app IDs. Either route can carry startup alone. The service requests a local developer launch only for this package, checks the window identity and attaches the remote. It has no listening server or arbitrary launch interface. Use Developer Mode on a trusted network.
- The site can load resources from external media and image hosts. The companion checks for the controls when the website document is created and after navigation. A short set of startup retries covers missed page events. Position data for nearby controls is reused across quick arrow presses and discarded when the page scrolls, resizes or changes routes. The adapter is restricted to HTTPS on miruro.cx, www.miruro.cx and the strm.cx player. No login credentials, signing keys or video sources are included.
- By default, startup checks this repository's main branch for a newer compatible **miruro.js** over HTTPS. This trusts changes to main. Remote code runs in the website frame, never in the companion service. A timeout, incompatible hooks or an unavailable update leaves the packaged remote in place. The check does not update the whole widget.
- For changes to the TV launcher, companion, home screen or package, download and install a fresh signed build. The GitHub workflow builds a new unsigned artifact on changes to the TV project or the shared remote. Signing happens locally. Use the same author certificate for updates.

If the setup prompt persists, check the loopback Host PC IP and restart the TV. If the TV service cannot start, check that the installer kept both app IDs and signed all files. If a site or remote change breaks controls, toggle remote updates off on the startup screen, relaunch and check **Playback check**. The app does not automate site verification, logins, or provider restrictions.

## Build and test

From this folder with Node 24 and Python 3 installed, run the commands below.

```sh
npm ci --ignore-scripts
npm run build
npm test
```

The output is an unsigned **dist/MiruroTV-1.0.11.wgt**. The build validates the widget files and makes a separate browser test script outside the archive. To run the offline playback test, install Playwright for Python, Chromium and ffmpeg, then run `python3 tests/playback.py`. Set `CHROME` to a browser executable path when using an existing installation.

CI exercises the Vidstack web components with generated 480p and 1080p clips. The Always HD and Anime4K switches are test controls modeled on the site. The widget does not bundle Vidstack. Other checks cover WebVTT captions in direct and embedded players, simulated Tizen startup and a 480-title catalog using Samsung key codes. Actual installation, sleep behavior and playback on the live site require hardware testing.

The companion bundles adbhost, chrome-remote-interface and ws. Their licenses are included in NOTICE.txt. This project is unofficial and unaffiliated with Miruro, Samsung or TizenBrew.
