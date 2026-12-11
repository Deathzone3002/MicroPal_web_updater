const BASE_VERSION = "1.0.0";
const $ = (id) => document.getElementById(id);

const compareVersions = (a, b) => {
  const aa = String(a || "0.0.0").replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const bb = String(b || "0.0.0").replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((aa[i] || 0) > (bb[i] || 0)) return 1;
    if ((aa[i] || 0) < (bb[i] || 0)) return -1;
  }
  return 0;
};

const manifestToObject = () => ({
  product: "MicroPal",
  version: $("version-input").value.trim(),
  title: $("title-input").value.trim(),
  firmware_url: $("url-input").value.trim(),
  md5: $("md5-input").value.trim().toLowerCase(),
  notes: $("notes-input").value.trim(),
  published: new Date().toISOString().slice(0, 10)
});

function isValidManifest(m) {
  if (!/^\d+\.\d+\.\d+$/.test(m.version)) return "Version must be in x.y.z format, for example 1.0.1.";
  if (!m.title) return "Enter a release title.";
  if (!/^https:\/\//i.test(m.firmware_url) || !m.firmware_url.toLowerCase().includes(".bin")) {
    return "Enter a direct HTTPS link to your MicroPal .bin firmware file.";
  }
  if (m.md5 && !/^[a-f0-9]{32}$/.test(m.md5)) return "MD5 must be exactly 32 hexadecimal characters, or leave it empty.";
  if (!m.notes) return "Add short release notes.";
  return "";
}

function downloadManifestText(text) {
  const blob = new Blob([text.endsWith("\n") ? text : text + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "manifest.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadManifest(m) {
  downloadManifestText(JSON.stringify(m, null, 2));
}

function populateFormFromObject(m) {
  if (m.version) $("version-input").value = m.version;
  if (m.title) $("title-input").value = m.title;
  if (m.firmware_url) $("url-input").value = m.firmware_url;
  $("md5-input").value = m.md5 || "";
  if (m.notes) $("notes-input").value = m.notes;
}

function switchEditorTab(mode) {
  const isJson = mode === "json";
  $("tab-form").classList.toggle("active", !isJson);
  $("tab-form").setAttribute("aria-selected", String(!isJson));
  $("tab-json").classList.toggle("active", isJson);
  $("tab-json").setAttribute("aria-selected", String(isJson));
  $("manifest-form").hidden = isJson;
  $("direct-json-editor").hidden = !isJson;
  if (isJson && !$("raw-json-textarea").value.trim()) {
    $("raw-json-textarea").value = JSON.stringify(manifestToObject(), null, 2);
  }
}

$("tab-form").addEventListener("click", () => switchEditorTab("form"));
$("tab-json").addEventListener("click", () => {
  $("raw-json-textarea").value = JSON.stringify(manifestToObject(), null, 2);
  switchEditorTab("json");
});

$("load-live-json").addEventListener("click", async () => {
  try {
    const res = await fetch(`./manifest.json?refresh=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    $("raw-json-textarea").value = text;
    $("json-editor-message").textContent = "Loaded live manifest.json from site.";
  } catch (err) {
    $("json-editor-message").textContent = `Could not load live manifest.json: ${err.message}`;
  }
});

$("format-json").addEventListener("click", () => {
  try {
    const parsed = JSON.parse($("raw-json-textarea").value);
    $("raw-json-textarea").value = JSON.stringify(parsed, null, 2);
    const err = isValidManifest(parsed);
    $("json-editor-message").textContent = err ? `Valid JSON, note: ${err}` : "Valid JSON and manifest fields!";
  } catch (e) {
    $("json-editor-message").textContent = `JSON Syntax Error: ${e.message}`;
  }
});

$("copy-json").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("raw-json-textarea").value);
    $("json-editor-message").textContent = "JSON copied to clipboard — paste directly into manifest.json on GitHub.";
  } catch (_) {
    $("raw-json-textarea").select();
    document.execCommand("copy");
    $("json-editor-message").textContent = "JSON copied to clipboard.";
  }
});

$("apply-json-to-form").addEventListener("click", () => {
  try {
    const parsed = JSON.parse($("raw-json-textarea").value);
    populateFormFromObject(parsed);
    switchEditorTab("form");
    $("builder-message").textContent = "Synced values from JSON editor to form.";
  } catch (e) {
    $("json-editor-message").textContent = `Cannot sync — JSON Syntax Error: ${e.message}`;
  }
});

$("download-raw-json").addEventListener("click", () => {
  try {
    const parsed = JSON.parse($("raw-json-textarea").value);
    const err = isValidManifest(parsed);
    if (err) {
      $("json-editor-message").textContent = err;
      return;
    }
    downloadManifestText($("raw-json-textarea").value);
    $("json-editor-message").textContent = "manifest.json downloaded! Replace manifest.json in your GitHub repository.";
  } catch (e) {
    $("json-editor-message").textContent = `Fix JSON Syntax Error first: ${e.message}`;
  }
});

async function loadPublishedManifest() {
  const status = $("release-status");
  status.textContent = "Checking";
  status.classList.remove("warning");
  try {
    const response = await fetch(`./manifest.json?refresh=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const m = await response.json();
    if (!m.version || !m.title) throw new Error("Manifest is missing release information.");
    $("release-title").textContent = m.title;
    $("release-version").textContent = `v${m.version}`;
    $("release-date").textContent = m.published ? `Published ${m.published}` : "Release date not set";
    $("release-notes").textContent = m.notes || "No release notes were added.";
    const newer = compareVersions(m.version, BASE_VERSION) > 0;
    status.textContent = newer ? "Update published" : "Base version";
    status.classList.toggle("warning", !newer);
    const firmware = $("download-firmware");
    if (m.firmware_url && /^https:\/\//i.test(m.firmware_url) && !m.firmware_url.includes("YOUR_GITHUB_USERNAME")) {
      firmware.href = m.firmware_url;
      firmware.textContent = "Download firmware";
      firmware.classList.remove("disabled");
      firmware.removeAttribute("aria-disabled");
    } else {
      firmware.href = "#";
      firmware.textContent = "Firmware not published";
      firmware.classList.add("disabled");
      firmware.setAttribute("aria-disabled", "true");
    }
    $("manifest-message").textContent = newer
      ? "A release newer than the base firmware is listed. On MicroPal, open Settings → iOS Updates."
      : `No release newer than the base firmware (${BASE_VERSION}) has been published yet.`;
  } catch (error) {
    status.textContent = "Manifest unavailable";
    status.classList.add("warning");
    $("release-title").textContent = "No release manifest found";
    $("release-version").textContent = "—";
    $("release-date").textContent = "Publish manifest.json to GitHub Pages";
    $("release-notes").textContent = "Upload the supplied website files to your public GitHub repository and enable GitHub Pages.";
    $("manifest-message").textContent = `Could not read manifest.json: ${error.message}`;
  }
}

$("refresh-release").addEventListener("click", loadPublishedManifest);

$("manifest-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const m = manifestToObject();
  const error = isValidManifest(m);
  if (error) {
    $("builder-message").textContent = error;
    return;
  }
  downloadManifest(m);
  $("builder-message").textContent = "manifest.json downloaded. Replace the file in your GitHub repository, then wait for Pages to publish it.";
});

$("preview-manifest").addEventListener("click", () => {
  const m = manifestToObject();
  const error = isValidManifest(m);
  $("builder-message").textContent = error || "Preview of the manifest that will be downloaded:";
  $("json-preview").textContent = JSON.stringify(m, null, 2);
  $("json-preview").hidden = false;
});

$("year").textContent = new Date().getFullYear();
$("raw-json-textarea").value = JSON.stringify(manifestToObject(), null, 2);
loadPublishedManifest();
