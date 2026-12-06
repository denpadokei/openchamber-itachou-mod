"use strict";

/*
 * Local service for the 痛PC MOD OpenChamber extension.
 *
 * The service is deliberately thin: it only runs the PowerShell scripts that
 * already live in this package (install.ps1 / uninstall.ps1) and reports what
 * it can see on disk. All renderer patching stays in those scripts, so there
 * is one implementation of the MOD, not two.
 *
 * Host contract: packages/sdk/GUEST_SERVICES.md
 *   OPENCHAMBER_SERVICE_PORT / OPENCHAMBER_SERVICE_TOKEN
 *   GET /health, Authorization: Bearer <token>
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");

const PORT = Number(process.env.OPENCHAMBER_SERVICE_PORT || 0);
const TOKEN = process.env.OPENCHAMBER_SERVICE_TOKEN || "";
const DATA_DIR = process.env.OPENCHAMBER_SERVICE_DATA_DIR
  || path.join(os.tmpdir(), "openchamber-itachou-mod");
const PACKAGE_ROOT = path.resolve(__dirname, "..");
const VERSION = readPackageVersion();

// Keep these in sync with install.ps1 / uninstall.ps1.
const MARKER = "<!-- itachou-mod -->";
const CSS_NAME = "itachou.css";
const DEFAULT_BAND_WIDTH = "48rem";

const MAX_BODY = 1_000_000;
const MAX_OUTPUT = 64 * 1024;
const SCRIPT_TIMEOUT_MS = 180_000;
const KILL_GRACE_MS = 5_000;
const MAX_LOG_BYTES = 512 * 1024;
const LOG_TAIL_BYTES = 256 * 1024;

let busy = false;
let runningChild = null;
let logOk = true;
let stderrFallbackUsed = false;
let lastSettingsError = null;

if (!PORT || !TOKEN) {
  log("missing OPENCHAMBER_SERVICE_PORT or OPENCHAMBER_SERVICE_TOKEN; exiting");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    log(`unhandled: ${error && error.stack ? error.stack : error}`);
    const status = Number(error && error.status) || 500;
    try {
      sendJson(res, status, { ok: false, error: errorMessage(error) });
    } catch (sendError) {
      log(`could not send the error response: ${errorMessage(sendError)}`);
    }
  });
});

server.listen(PORT, "127.0.0.1", () => {
  log(`listening on 127.0.0.1:${PORT} (package ${PACKAGE_ROOT})`);
});

server.on("error", (error) => {
  log(`listen failed: ${error && error.message ? error.message : error}`);
  process.exit(1);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    log(`received ${signal}; shutting down`);
    const child = runningChild;
    if (child && child.exitCode === null) {
      try {
        if (!child.kill()) log(`could not signal PowerShell (pid ${child.pid}) on ${signal}`);
      } catch (error) {
        log(`could not stop PowerShell on ${signal}: ${errorMessage(error)}`);
      }
    }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}

async function handle(req, res) {
  const url = new URL(req.url || "/", "http://127.0.0.1");

  if (!isAuthorized(req)) {
    log(`unauthorized ${req.method} ${url.pathname}`);
    sendJson(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, version: VERSION });
    return;
  }

  if (req.method === "GET" && url.pathname === "/status") {
    sendJson(res, 200, { ok: true, ...statusPayload() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/apply") {
    const body = await readBody(req);
    const result = await apply(body);
    sendJson(res, 200, { ok: true, ...result });
    return;
  }

  if (req.method === "POST" && url.pathname === "/uninstall") {
    const body = await readBody(req);
    const result = await uninstall(body);
    sendJson(res, 200, { ok: true, ...result });
    return;
  }

  if (req.method === "GET" && url.pathname === "/log") {
    sendText(res, 200, readLog());
    return;
  }

  sendJson(res, 404, { ok: false, error: "not found" });
}

function isAuthorized(req) {
  const expected = `Bearer ${TOKEN}`;
  const actual = req.headers.authorization || "";
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let tooLarge = false;
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      if (tooLarge) return;
      raw += chunk;
      if (raw.length > MAX_BODY) {
        tooLarge = true;
        raw = "";
        // Drain instead of destroying so the 413 response can still be sent.
        req.resume();
        reject(httpError(413, "リクエストが大きすぎます。"));
      }
    });
    req.on("end", () => {
      if (tooLarge) return;
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        let value = JSON.parse(raw);
        // The host forwards the guest's `body` string as-is, and a proxy may
        // serialize the payload once more. Unwrap a few string layers, but
        // never silently accept a body that cannot be parsed.
        for (let depth = 0; typeof value === "string" && depth < 4; depth += 1) {
          value = JSON.parse(value);
        }
        if (typeof value === "string") {
          throw httpError(400, "リクエストの JSON を読めません。");
        }
        resolve(value && typeof value === "object" ? value : {});
      } catch {
        reject(httpError(400, "リクエストの JSON を読めません。"));
      }
    });
    req.on("error", reject);
  });
}

async function apply(body) {
  if (busy) throw httpError(409, "別の処理を実行中です。");

  const bandWidth = normalizeBandWidth(body.bandWidth);
  const requestedWebDist = typeof body.webDist === "string" ? body.webDist.trim() : "";
  const saved = readSettings();
  const webDist = resolveForWrite(requestedWebDist, saved);
  if (!webDist) {
    throw httpError(400, "OpenChamber の web-dist が見つかりません。");
  }

  const result = await runScript("install.ps1", ["-WebDist", webDist, "-BandWidth", bandWidth]);
  let settingsSaved = false;
  if (result.ok) {
    settingsSaved = saveSettings({ bandWidth, webDist });
  }
  return { ...result, settingsSaved, status: inspectWebDist(webDist) };
}

function normalizeBandWidth(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  const candidate = raw || DEFAULT_BAND_WIDTH;
  const match = /^(\d{1,4}(?:\.\d+)?)(px|rem|em|%)$/i.exec(candidate);
  if (!match) {
    throw httpError(400, "帯の幅は 48rem や 100% のように指定してください。");
  }

  const number = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(number) || number <= 0) {
    throw httpError(400, "帯の幅は 0 より大きくしてください。");
  }
  if (unit === "%" && number > 100) {
    throw httpError(400, "帯の幅のパーセントは 100% 以下にしてください。");
  }
  if (unit !== "%" && number > 10000) {
    throw httpError(400, "帯の幅が大きすぎます。");
  }

  return `${match[1]}${unit}`;
}

async function uninstall(body) {
  if (busy) throw httpError(409, "別の処理を実行中です。");

  const requestedWebDist = typeof body.webDist === "string" ? body.webDist.trim() : "";
  const saved = readSettings();
  const webDist = resolveForWrite(requestedWebDist, saved);
  if (!webDist) {
    throw httpError(400, "OpenChamber の web-dist が見つかりません。");
  }

  const result = await runScript("uninstall.ps1", ["-WebDist", webDist]);
  return { ...result, status: inspectWebDist(webDist) };
}

function runScript(scriptName, args) {
  return new Promise((resolve, reject) => {
    const powershell = findPowerShell();
    if (!powershell) {
      reject(httpError(500, "PowerShell が見つかりません（pwsh または powershell が必要です）。"));
      return;
    }

    const scriptPath = path.join(PACKAGE_ROOT, scriptName);
    if (!fs.existsSync(scriptPath)) {
      reject(httpError(500, `${scriptName} がパッケージ内に見つかりません。`));
      return;
    }

    busy = true;
    const startedAt = Date.now();
    const child = spawn(
      powershell,
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, ...args],
      {
        cwd: PACKAGE_ROOT,
        windowsHide: true,
        env: process.env,
      },
    );
    runningChild = child;

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    let killTimer = null;

    function clearTimers() {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (runningChild === child) runningChild = null;
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout = (stdout + chunk).slice(-MAX_OUTPUT);
    });
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-MAX_OUTPUT);
    });

    const timer = setTimeout(() => {
      timedOut = true;
      if (!child.kill()) {
        log(`could not signal ${scriptName} (pid ${child.pid}); waiting for exit`);
      }
      // A killed child still has to report `close`; if it never does, stop
      // waiting so `busy` cannot stay stuck and every later call gets a 409.
      killTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        clearTimers();
        busy = false;
        logRun(scriptName, args, null, true, stdout, stderr);
        log(`${scriptName} did not exit after kill; giving up`);
        reject(httpError(504, "PowerShell が応答しません。"));
      }, KILL_GRACE_MS);
      killTimer.unref();
    }, SCRIPT_TIMEOUT_MS);

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimers();
      busy = false;
      logRun(scriptName, args, null, false, stdout, stderr);
      reject(httpError(500, `PowerShell を起動できません: ${error.message}`));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimers();
      busy = false;
      const ok = code === 0 && !timedOut;
      logRun(scriptName, args, code, timedOut, stdout, stderr);
      const payload = {
        ok,
        exitCode: code,
        timedOut,
        durationMs: Date.now() - startedAt,
        stdout: tail(stdout),
        stderr: tail(stderr),
        script: scriptName,
        powershell,
      };
      if (!ok) payload.error = timedOut ? "タイムアウト" : `exit ${code}`;
      resolve(payload);
    });
  });
}

function statusPayload() {
  const saved = readSettings();
  const settingsError = lastSettingsError;
  let webDist = null;
  let webDistSource = "auto";
  if (saved.webDist) {
    try {
      webDist = resolveWebDist(saved.webDist, saved.webDist);
      webDistSource = "saved";
    } catch (error) {
      log(`discarding saved webDist ${saved.webDist}: ${errorMessage(error)}`);
      webDist = resolveWebDist(null, saved.webDist);
      webDistSource = "fallback";
    }
  } else {
    webDist = resolveWebDist(null, saved.webDist);
  }

  const powershell = findPowerShell();
  return {
    version: VERSION,
    platform: process.platform,
    webDist,
    webDistSource,
    ...inspectWebDist(webDist),
    lastBandWidth: typeof saved.bandWidth === "string" && saved.bandWidth ? saved.bandWidth : null,
    powershell,
    powershellName: powershell ? path.basename(powershell) : null,
    scripts: {
      install: fs.existsSync(path.join(PACKAGE_ROOT, "install.ps1")),
      uninstall: fs.existsSync(path.join(PACKAGE_ROOT, "uninstall.ps1")),
    },
    dataDir: DATA_DIR,
    logPath: logPath(),
    logOk,
    settingsError,
  };
}

function inspectWebDist(webDist) {
  if (!webDist) {
    return {
      webDist: null,
      marker: false,
      css: false,
      bandWidth: null,
      installed: false,
      readError: null,
    };
  }

  let html = "";
  let readError = null;
  try {
    html = fs.readFileSync(path.join(webDist, "index.html"), "utf8");
  } catch (error) {
    const code = error && error.code ? error.code : "UNKNOWN";
    readError = `${code}: ${errorMessage(error)}`;
  }

  const marker = html.includes(MARKER);
  const cssPath = path.join(webDist, "assets", CSS_NAME);
  const css = fs.existsSync(cssPath);
  let bandWidth = null;
  if (css) {
    try {
      const stylesheet = fs.readFileSync(cssPath, "utf8");
      const match = /--itachou-stream-width:\s*([^;]+);/.exec(stylesheet);
      if (match) bandWidth = match[1].trim();
    } catch (error) {
      const code = error && error.code ? error.code : "UNKNOWN";
      log(`could not read ${cssPath}: ${code} ${errorMessage(error)}`);
    }
  }

  return {
    webDist,
    marker,
    css,
    bandWidth,
    installed: marker && css,
    readError,
  };
}

// An explicit web-dist is a write target: install.ps1 rewrites its index.html
// and drops files in assets. Only accept locations that came from this service
// itself, the detected installs, or the user's saved settings. Without this,
// any caller holding the token could point /apply at an arbitrary folder that
// merely happens to contain an index.html.
function isTrustedWebDist(candidate, savedWebDist) {
  const normalized = path.resolve(candidate);
  if (savedWebDist && path.resolve(savedWebDist) === normalized) return true;
  if (webDistCandidates().some((item) => path.resolve(item) === normalized)) return true;
  const dataRoot = path.resolve(DATA_DIR);
  return normalized === dataRoot || normalized.startsWith(dataRoot + path.sep);
}

function resolveWebDist(explicit, savedWebDist) {
  if (explicit) {
    const full = path.resolve(explicit);
    if (!isTrustedWebDist(full, savedWebDist)) {
      throw httpError(400, `指定された web-dist は許可されていません: ${full}`);
    }
    if (!fs.existsSync(path.join(full, "index.html"))) {
      throw httpError(400, `index.html が見つかりません: ${full}`);
    }
    return full;
  }

  for (const candidate of webDistCandidates()) {
    if (fs.existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  return null;
}

// A saved path can go stale after an app move or reinstall. An explicit path
// from the caller is an error when invalid; a saved one falls back to the
// auto-detected install.
function resolveForWrite(requestedWebDist, saved) {
  if (requestedWebDist) return resolveWebDist(requestedWebDist, saved.webDist);
  if (saved.webDist) {
    try {
      return resolveWebDist(saved.webDist, saved.webDist);
    } catch (error) {
      log(`discarding saved webDist ${saved.webDist}: ${errorMessage(error)}`);
    }
  }
  return resolveWebDist(null, saved.webDist);
}

function webDistCandidates() {
  const candidates = [];
  const exeDir = path.dirname(process.execPath || "");
  if (exeDir) candidates.push(path.join(exeDir, "resources", "web-dist"));

  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, "Programs", "@openchamberelectron", "resources", "web-dist"));
  }
  if (process.env.ProgramFiles) {
    candidates.push(path.join(process.env.ProgramFiles, "@openchamberelectron", "resources", "web-dist"));
  }

  return [...new Set(candidates)];
}

function findPowerShell() {
  const pwsh = [];
  const windowsPowerShell = [];

  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const pwshPath = path.join(dir, "pwsh.exe");
    if (fs.existsSync(pwshPath) && !pwsh.includes(pwshPath)) pwsh.push(pwshPath);
    const psPath = path.join(dir, "powershell.exe");
    if (fs.existsSync(psPath) && !windowsPowerShell.includes(psPath)) windowsPowerShell.push(psPath);
  }

  const systemPowerShell = path.join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  if (fs.existsSync(systemPowerShell) && !windowsPowerShell.includes(systemPowerShell)) {
    windowsPowerShell.push(systemPowerShell);
  }

  return pwsh[0] || windowsPowerShell[0] || null;
}

function settingsPath() {
  return path.join(DATA_DIR, "settings.json");
}

function readSettings() {
  try {
    const value = JSON.parse(fs.readFileSync(settingsPath(), "utf8"));
    lastSettingsError = null;
    return value && typeof value === "object" ? value : {};
  } catch (error) {
    const code = error && error.code ? error.code : "UNKNOWN";
    if (code === "ENOENT") {
      // No settings yet: first run, not a failure.
      lastSettingsError = null;
      return {};
    }
    lastSettingsError = `${code}: ${errorMessage(error)}`;
    log(`could not read settings (${lastSettingsError})`);
    return {};
  }
}

function saveSettings(patch) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const next = { ...readSettings(), ...patch };
    fs.writeFileSync(settingsPath(), `${JSON.stringify(next, null, 2)}\n`, "utf8");
    return true;
  } catch (error) {
    log(`could not save settings: ${errorMessage(error)}`);
    return false;
  }
}

function readPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8"));
    return typeof pkg.version === "string" ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function logPath() {
  return path.join(DATA_DIR, "service.log");
}

function log(line) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    trimLogIfNeeded();
    fs.appendFileSync(logPath(), `${new Date().toISOString()} ${line}\n`, "utf8");
    logOk = true;
  } catch (error) {
    logOk = false;
    // Logging must never take the service down; report the failure once.
    if (!stderrFallbackUsed) {
      stderrFallbackUsed = true;
      try {
        process.stderr.write(`itachou-mod service log unavailable: ${errorMessage(error)}\n`);
      } catch {
        // Nothing left to write to.
      }
    }
  }
}

function trimLogIfNeeded() {
  try {
    if (fs.statSync(logPath()).size <= MAX_LOG_BYTES) return;
    const content = fs.readFileSync(logPath());
    fs.writeFileSync(logPath(), content.subarray(content.length - LOG_TAIL_BYTES));
  } catch {
    // A missing or unreadable log needs no trimming.
  }
}

function readLog() {
  try {
    return tail(fs.readFileSync(logPath(), "utf8"));
  } catch (error) {
    return `ログを読み取れません: ${errorMessage(error)}\n`;
  }
}

function logRun(scriptName, args, code, timedOut, stdout, stderr) {
  const outcome = timedOut
    ? `timeout${code === null ? "" : ` (exit ${code})`}`
    : (code === null ? "spawn-error" : String(code));
  log(`${scriptName} ${args.join(" ")} -> ${outcome}`);
  if (stdout.trim()) log(`stdout: ${tail(stdout).trim()}`);
  if (stderr.trim()) log(`stderr: ${tail(stderr).trim()}`);
}

function tail(value) {
  return value.length > MAX_OUTPUT ? value.slice(-MAX_OUTPUT) : value;
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function errorMessage(error) {
  if (!error) return "unknown error";
  return error.message || String(error);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(text),
  });
  res.end(text);
}
