import { connectHost, HostRequestError } from "@openchamber/sdk";

const els = {
  badge: document.getElementById("badge"),
  notice: document.getElementById("notice"),
  state: document.getElementById("state"),
  webdist: document.getElementById("webdist"),
  bandWidthState: document.getElementById("bandWidthState"),
  powershell: document.getElementById("powershell"),
  bandWidth: document.getElementById("bandWidth"),
  bandWidthValue: document.getElementById("bandWidthValue"),
  fullWidth: document.getElementById("fullWidth"),
  apply: document.getElementById("apply"),
  uninstall: document.getElementById("uninstall"),
  refresh: document.getElementById("refresh"),
  logBox: document.getElementById("logBox"),
  log: document.getElementById("log"),
};

let host = null;
let status = null;
let busy = false;
let statusLoaded = false;

try {
  host = connectHost();
} catch (error) {
  showFatal(error);
}

if (host) {
  host.onReady((context) => applyTheme(context.theme));

  els.apply.addEventListener("click", () => run("apply"));
  els.uninstall.addEventListener("click", () => run("uninstall"));
  els.refresh.addEventListener("click", () => refresh());
  els.bandWidth.addEventListener("input", updateWidthLabel);
  els.fullWidth.addEventListener("change", updateWidthLabel);
  updateWidthLabel();

  refresh();
}

async function refresh() {
  if (!host) return;

  els.refresh.disabled = true;
  try {
    const data = await call("GET", "/status");
    status = data;
    renderStatus();
  } catch (error) {
    status = null;
    renderError(error);
  } finally {
    els.refresh.disabled = false;
    updateActions();
  }
}

async function run(action) {
  if (!host || busy) return;

  if (action === "apply" && !status) {
    toast("ローカルサービスに接続できていません。再確認してから実行してください。", "error");
    return;
  }

  const bandWidth = els.fullWidth.checked ? "100%" : `${els.bandWidth.value}rem`;

  setBusy(true, action);
  let logged = false;
  try {
    const data = action === "apply"
      ? await call("POST", "/apply", { bandWidth })
      : await call("POST", "/uninstall", {});

    showLog(data);
    logged = true;
    if (!data.ok) {
      throw new Error(data.error || data.stderr || "処理に失敗しました。");
    }
    if (action === "apply" && data.status && !data.status.installed) {
      throw new Error("スクリプトは終了しましたが、適用状態を確認できませんでした（marker/css のいずれかが不足）。実行ログを確認してください。");
    }

    toast(
      action === "apply"
        ? "適用しました。Ctrl+R で反映されます。"
        : "解除しました。Ctrl+R で反映されます。",
      "success",
    );
    await refresh();
  } catch (error) {
    const message = errorMessage(error);
    if (!logged) showLog({ error: message });
    toast(message, "error");
  } finally {
    setBusy(false, action);
  }
}

async function call(method, path, body) {
  const request = { method, path };
  if (body !== undefined) request.body = JSON.stringify(body);

  const result = await host.serviceRequest(request);
  let data = {};

  if (result && result.body) {
    try {
      data = JSON.parse(result.body);
    } catch {
      data = { ok: false, error: String(result.body) };
    }
  }

  if (result && result.status >= 400) {
    const hasBody = Boolean(result.body && String(result.body).trim());
    const fallback = hasBody
      ? `HTTP ${result.status}`
      : `HTTP ${result.status}（応答本文がありません）`;
    throw new Error((data && data.error) || fallback);
  }

  return data && typeof data === "object" ? data : {};
}

function renderStatus() {
  const s = status;
  if (!s) return;

  clearNotice();

  if (!statusLoaded) {
    statusLoaded = true;
    applyBandWidth(s.bandWidth || s.lastBandWidth);
  }

  els.state.textContent = s.installed
    ? "適用済み"
    : (s.marker || s.css ? "未完了（一部のみ）" : "未適用");

  setBadge(s.installed ? "success" : "neutral", s.installed ? "適用済み" : "未適用");

  els.webdist.textContent = s.webDist || "見つかりません";
  els.webdist.title = s.webDist || "";

  els.bandWidthState.textContent = s.bandWidth || "—";

  els.powershell.textContent = s.powershellName || "見つかりません";
  els.powershell.title = s.powershell || "";

  if (!s.webDist) {
    showNotice("warning", "OpenChamber の web-dist が見つかりません。インストール先を確認してください。");
  } else if (!s.powershell) {
    showNotice("error", "PowerShell が見つかりません。pwsh または powershell を PATH に通してください。");
  } else if (!s.scripts || !s.scripts.install) {
    showNotice("error", "install.ps1 がパッケージ内に見つかりません。");
  } else if (s.settingsError) {
    showNotice("warning", `設定の読み込みに失敗しました: ${s.settingsError}`);
  } else if (s.readError) {
    showNotice("warning", `適用状態の読み込みに失敗しました: ${s.readError}`);
  } else if (s.logOk === false) {
    showNotice("warning", "実行ログを取得できませんでした。");
  } else if (s.webDistSource === "fallback") {
    showNotice("warning", "web-dist の自動検出に失敗したため、代替パスを使用しています。");
  }

  updateActions();
}

function renderError(error) {
  setBadge("error", "エラー");
  els.state.textContent = "接続できません";
  els.webdist.textContent = "—";
  els.bandWidthState.textContent = "—";
  els.powershell.textContent = "—";
  showNotice("error", errorMessage(error));
  updateActions();
}

function updateActions() {
  const s = status;
  const ready = Boolean(s && s.webDist && s.powershell && s.scripts && s.scripts.install);

  els.apply.disabled = busy || !ready;
  els.uninstall.disabled = busy || !ready;
  els.refresh.disabled = busy;
}

function updateWidthLabel() {
  const full = els.fullWidth.checked;
  els.bandWidth.disabled = full;
  els.bandWidthValue.textContent = full ? "100%" : `${els.bandWidth.value}rem`;
}

function applyBandWidth(value) {
  if (!value) {
    updateWidthLabel();
    return;
  }
  if (value === "100%") {
    els.fullWidth.checked = true;
    updateWidthLabel();
    return;
  }

  const match = /min\(100%,\s*(\d+(?:\.\d+)?)rem\)|^(\d+(?:\.\d+)?)rem$/.exec(value);
  if (match) {
    const number = Number(match[1] || match[2]);
    if (Number.isFinite(number) && number > 0) {
      els.bandWidth.value = String(Math.min(120, Math.max(24, Math.round(number))));
    }
  }
  els.fullWidth.checked = false;
  updateWidthLabel();
}

function setBusy(value, action) {
  busy = value;
  document.body.dataset.busy = value ? "true" : "false";
  els.apply.textContent = value && action === "apply" ? "適用中…" : "適用";
  els.uninstall.textContent = value && action === "uninstall" ? "解除中…" : "解除";
  updateActions();
}

function showLog(data) {
  const lines = [];
  if (data && data.error) lines.push(data.error);
  if (data && data.stdout && data.stdout.trim()) lines.push(data.stdout.trim());
  if (data && data.stderr && data.stderr.trim()) lines.push(data.stderr.trim());
  if (data && typeof data.exitCode === "number") {
    lines.push(`exit ${data.exitCode}`);
  }
  if (data && data.timedOut) {
    lines.push("タイムアウト（180 秒）で強制終了しました。");
  }
  if (lines.length === 0) return;

  els.log.textContent = lines.join("\n\n").slice(-8000);
  els.logBox.hidden = false;
  els.logBox.open = true;
}

function setBadge(tone, text) {
  els.badge.dataset.tone = tone;
  els.badge.textContent = text;
}

function showNotice(tone, text) {
  els.notice.dataset.tone = tone;
  els.notice.textContent = text;
  els.notice.hidden = false;
}

function clearNotice() {
  els.notice.hidden = true;
  els.notice.textContent = "";
}

function toast(message, kind) {
  const tone = kind === "error" ? "error" : "warning";
  if (!host) {
    showNotice(tone, message);
    return;
  }
  host.toast({ kind, message }).catch(() => {
    showNotice(tone, message);
    if (kind === "error") showLog({ error: message });
  });
}

function applyTheme(theme) {
  if (!theme || !theme.tokens) return;

  const root = document.documentElement;
  root.dataset.mode = theme.mode === "light" ? "light" : "dark";

  const tokens = theme.tokens;
  const set = (name, value) => {
    if (typeof value === "string" && value) root.style.setProperty(name, value);
  };

  set("--oc-bg", tokens.background);
  set("--oc-elevated", tokens.elevated);
  set("--oc-fg", tokens.foreground);
  set("--oc-muted-surface", tokens.mutedSurface);
  set("--oc-muted-fg", tokens.muted);
  set("--oc-border", tokens.border);
  set("--oc-hover", tokens.hover);
  set("--oc-focus", tokens.focus);
  set("--oc-primary", tokens.primary);
  set("--oc-primary-fg", tokens.primaryForeground);
  set("--oc-success", tokens.successText);
  set("--oc-error", tokens.errorText);
}

function errorMessage(error) {
  if (error instanceof HostRequestError) {
    switch (error.code) {
      case "NO_SERVICE":
        return "ローカルサービスの権限がありません。Settings → Extensions で承認してください。";
      case "DISABLED":
        return "この拡張は一時停止されています。Settings → Extensions で有効にしてください。";
      case "SERVICE_FAILED":
        return "ローカルサービスを起動できませんでした。Settings → Extensions で権限を確認してください。";
      case "HOST_UNAVAILABLE":
        return "OpenChamber から開いてください。";
      default:
        return `${error.code}: ${error.message || ""}`.trim();
    }
  }

  if (error && error.message) return error.message;
  return String(error);
}

function showFatal(error) {
  setBadge("error", "エラー");
  els.state.textContent = "接続できません";
  showNotice("error", errorMessage(error));
  updateActions();
}
