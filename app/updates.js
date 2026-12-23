const { translate } = require("./i18n");
const { readNotes, newer, between } = require("./news");
// Releases come from this project's own GitHub repository.
const repository = /github\.com\/([^/]+\/[^/.]+)/.exec(
  require("../package.json").repository.url,
)[1];
const github = "https://github.com/" + repository + "/releases";
const catalog =
  "https://api.github.com/repos/" + repository + "/releases?per_page=30";
const day = 24 * 60 * 60 * 1000;
const versionPattern = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
// Away from the PC this long, Neon may restart itself for an update.
const away = 5 * 60;

// The newest release can target just one OS. Never offer a prerelease,
// downgrade, differently named asset, or a URL supplied by the renderer.
function findUpdate(releases, current, platform, arch) {
  if (!Array.isArray(releases) || !versionPattern.test(current))
    throw Error("Unexpected release data.");
  let best;
  for (const release of releases) {
    if (
      !release ||
      typeof release !== "object" ||
      release.draft ||
      release.prerelease ||
      typeof release.tag_name !== "string" ||
      !release.tag_name.startsWith("v") ||
      !Array.isArray(release.assets)
    )
      continue;
    const version = release.tag_name.slice(1);
    if (
      !versionPattern.test(version) ||
      !newer(version, best?.version ?? current)
    )
      continue;
    const assets = new Set(
      release.assets
        .filter((a) => a?.state === "uploaded" && typeof a.name === "string")
        .map((a) => a.name),
    );
    const target = {
      darwin: ["mac-" + arch + ".zip", "latest-mac.yml"],
      win32: ["win-" + arch + "-Setup.exe", "latest.yml"],
      linux: [
        "linux-" + arch + ".AppImage",
        arch === "x64" ? "latest-linux.yml" : "latest-linux-" + arch + ".yml",
      ],
    }[platform];
    if (!target) continue;
    const prefix = "Neon-" + version + "-";
    const file = prefix + target[0];
    const manual =
      platform === "linux"
        ? prefix + "linux-" + arch + ".tar.gz"
        : platform === "darwin"
          ? prefix + "mac-" + arch + ".dmg"
          : file;
    if (!assets.has(file) && !assets.has(manual)) continue;
    best = {
      version,
      file,
      automatic: assets.has(file) && assets.has(target[1]),
    };
  }
  // What someone gets with it, also from the versions they skipped.
  if (best)
    best.news = between(
      releases
        .filter(
          (release) =>
            release &&
            !release.draft &&
            !release.prerelease &&
            typeof release.tag_name === "string" &&
            versionPattern.test(release.tag_name.slice(1)),
        )
        .map((release) => readNotes(release.tag_name.slice(1), release.body)),
      current,
      best.version,
    );
  return best;
}

function verifyManifest(info, target) {
  if (
    info?.version !== target.version ||
    !Array.isArray(info.files) ||
    !info.files.some((f) => f?.url === target.file) ||
    info.files.some(
      (f) =>
        !f ||
        ![target.file, target.file.replace(/\.zip$/, ".dmg")].includes(f.url) ||
        typeof f.sha512 !== "string" ||
        !/^[a-zA-Z0-9+/]{86}==$/.test(f.sha512),
    )
  )
    throw Error("The update manifest does not match the release.");
}

class Updates {
  constructor({
    tr = (text, values) => translate("en", text, values),
    app,
    ask,
    shell,
    Notification,
    busy,
    beforeRestart,
    request = fetch,
    platform = process.platform,
    arch = process.arch,
    progress = () => {},
    // Seconds since the last key or mouse move.
    idle = () => 0,
    engine = () => require("electron-updater").autoUpdater,
  }) {
    Object.assign(this, {
      tr,
      app,
      ask,
      shell,
      Notification,
      busy,
      beforeRestart,
      request,
      platform,
      arch,
      engine,
      progress,
      idle,
    });
    this.current = app.getVersion();
  }
  // The dashboard passes its saved preference. Never poll development builds.
  schedule(choice, scan = () => this.check(false)) {
    clearTimeout(this.launchTimer);
    clearInterval(this.timer);
    this.enabled = choice === true && this.app.isPackaged;
    if (!this.enabled) return;
    this.launchTimer = setTimeout(scan, 30000);
    this.timer = setInterval(scan, day);
    this.launchTimer.unref();
    this.timer.unref();
  }
  publish(phase, percent) {
    this.status = {
      phase,
      version: this.offer?.version,
      percent,
      news: this.offer?.news,
    };
    this.changed?.();
  }
  async scan(silent = false) {
    if (this.checking || this.ready || (silent && !this.enabled)) return;
    this.checking = true;
    if (!silent) this.publish("checking");
    try {
      const candidate = await this.latest();
      if (silent && !this.enabled) return;
      this.offer = candidate;
      if (!candidate) return this.publish("current");
      this.publish(
        candidate.automatic &&
          this.app.isPackaged &&
          (this.platform !== "linux" || process.env.APPIMAGE)
          ? "available"
          : "manual",
      );
      // Installing by itself needs no message. "What's new" comes after it.
      // A version that failed to install waits for a click.
      if (
        this.auto &&
        this.status.phase === "available" &&
        this.tried !== candidate.version
      ) {
        this.checking = false;
        return await this.prepare();
      }
      if (silent && this.notified !== candidate.version) {
        this.notified = candidate.version;
        this.announce?.(candidate);
      }
    } catch {
      if (this.status?.phase === "checking" || !this.offer) {
        this.offer = null;
        this.publish("offline");
      }
    } finally {
      this.checking = false;
    }
  }
  // Updates that install themselves: download now, restart when nobody is at
  // the PC. Closing Neon installs it too.
  automatic(choice) {
    this.auto = choice === true && this.app.isPackaged;
    if (this.updater) this.updater.autoInstallOnAppQuit = this.auto;
    clearInterval(this.awayTimer);
    if (!this.auto) return;
    this.awayTimer = setInterval(() => this.whenAway(), 60000);
    this.awayTimer.unref?.();
    if (this.status?.phase === "available") return this.prepare();
  }
  async prepare() {
    const target = this.offer;
    if (this.checking || this.ready || !target) return;
    this.checking = true;
    try {
      this.publish("downloading", 0);
      await this.download(target);
      this.ready = target;
      this.publish("ready");
    } catch {
      this.publish("retry");
    } finally {
      this.checking = false;
    }
  }
  whenAway() {
    if (
      !this.auto ||
      !this.ready ||
      this.checking ||
      this.status?.phase !== "ready" ||
      this.busy() ||
      this.idle() < away
    )
      return;
    this.restart(true);
  }
  restart(quiet) {
    this.publish("installing");
    this.beforeRestart(quiet);
    this.updater.quitAndInstall(true, true);
  }
  async install(version) {
    const target = this.offer;
    if (this.checking || !target || target.version !== version) return;
    if (this.status.phase === "manual")
      return this.shell.openExternal(github + "/tag/v" + target.version);
    if (!["available", "retry", "waiting", "ready"].includes(this.status.phase))
      return;
    this.checking = true;
    try {
      if (!this.ready) {
        this.publish("downloading", 0);
        await this.download(target);
        this.ready = target;
      }
      if (this.busy()) return this.publish("waiting");
      this.restart(false);
    } catch {
      this.ready = null;
      this.publish("retry");
    } finally {
      this.checking = false;
    }
  }
  shouldTell(choice) {
    return typeof choice !== "boolean" && this.app.isPackaged && !this.later;
  }
  async latest() {
    const response = await this.request(catalog, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Neon-update-check",
      },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw Error("Cannot reach GitHub Releases.");
    return findUpdate(
      await response.json(),
      this.current,
      this.platform,
      this.arch,
    );
  }
  async confirm(title, text, action) {
    const accepted = await this.ask({
      title,
      text,
      action: action && this.tr(action),
    });
    return !!action && accepted === true;
  }
  async check(manual = true) {
    if (this.checking) return;
    this.checking = true;
    if (manual) this.progress(this.tr("Checking for updates…"));
    try {
      const update = this.ready || (await this.latest());
      if (!update) {
        if (manual)
          await this.confirm(
            this.tr("Neon is up to date"),
            this.tr(
              "You’re running {version}. No newer compatible download is available.",
              { version: this.current },
            ),
          );
        return;
      }
      const available = this.tr("Neon {version} is available", {
        version: update.version,
      });
      if (!manual) {
        if (
          !this.enabled ||
          this.notified === update.version ||
          !this.Notification.isSupported()
        )
          return;
        const notice = new this.Notification({
          title: available,
          body: this.tr("Review the update or install it later from the tray."),
        });
        notice.on("click", () => this.check());
        notice.show();
        this.notified = update.version;
        return;
      }
      if (!this.ready) {
        const canInstall =
          this.app.isPackaged &&
          update.automatic &&
          (this.platform !== "linux" || !!process.env.APPIMAGE);
        const accept = await this.confirm(
          available,
          this.tr(
            canInstall
              ? "Current version {version}. Download the update now? You’ll choose when to restart."
              : "Current version {version}. Open the release page to update this installation manually.",
            { version: this.current },
          ),
          canInstall ? "Download update" : "View release",
        );
        if (!accept) return;
        if (!canInstall)
          return await this.shell.openExternal(
            github + "/tag/v" + update.version,
          );
        await this.download(update);
        this.ready = update;
      }
      if (this.busy())
        return await this.confirm(
          this.tr("Update downloaded"),
          this.tr(
            "Stop what Neon is doing, then check for updates again to restart.",
          ),
        );
      if (
        await this.confirm(
          this.tr("Neon {version} is ready", { version: update.version }),
          this.tr("It restarts in a few seconds and keeps your settings."),
          "Restart",
        )
      ) {
        // An updater error can clear the download while the dialog is open.
        if (this.ready !== update) return;
        if (this.busy())
          return await this.confirm(
            this.tr("A session is active"),
            this.tr("Stop the session before restarting."),
          );
        this.beforeRestart();
        this.updater.quitAndInstall();
      }
    } catch {
      if (manual) await this.failure();
    } finally {
      this.checking = false;
      if (manual) this.progress("");
    }
  }
  async failure() {
    if (
      await this.confirm(
        this.tr("Couldn’t complete the update"),
        this.tr("Check your connection or download a release from GitHub."),
        "View releases",
      )
    )
      await this.shell.openExternal(github);
  }
  async download(update) {
    if (!this.updater) {
      const engine = (this.updater = this.engine());
      engine.autoDownload = false;
      engine.autoInstallOnAppQuit = !!this.auto;
      engine.allowDowngrade = false;
      engine.allowPrerelease = false;
      engine.disableDifferentialDownload = true;
      engine.on("download-progress", (info) => {
        const percent = info?.percent;
        if (typeof percent !== "number" || !Number.isFinite(percent)) return;
        const clamped = Math.max(0, Math.min(100, Math.round(percent)));
        if (this.status?.phase === "downloading") {
          if (this.status.percent !== clamped)
            this.publish("downloading", clamped);
          return;
        }
        this.progress(
          this.tr("Getting Neon {version}", { version: this.getting }),
          clamped,
        );
      });
      // Squirrel can still reject the signature after quitAndInstall is called.
      engine.on("error", () => {
        if (this.ready) {
          this.ready = null;
          if (this.offer) return this.publish("retry");
          this.failure().catch(() => {});
        }
      });
    }
    const engine = this.updater;
    engine.setFeedURL({
      provider: "generic",
      url: github + "/download/v" + update.version + "/",
      useMultipleRangeRequest: false,
    });
    const check = await engine.checkForUpdates();
    if (!check?.isUpdateAvailable) throw Error("Update unavailable");
    verifyManifest(check.updateInfo, update);
    this.getting = update.version;
    const dashboard = this.status?.phase === "downloading";
    if (!dashboard)
      this.progress(
        this.tr("Getting Neon {version}", { version: update.version }),
        0,
      );
    await engine.downloadUpdate();
    this.downloaded?.();
    if (!dashboard) this.progress("");
  }
}
module.exports = { findUpdate, verifyManifest, Updates };
