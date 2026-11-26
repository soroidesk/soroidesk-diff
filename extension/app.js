(() => {
  "use strict";

  const STORAGE_LANG_KEY = "soroidesk_diff_lang";
  const STORAGE_PRESETS_KEY = "soroidesk_diff_presets";
  const STORAGE_LICENSE_KEY = "soroidesk_diff_license";
  const REVALIDATE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
  const MAX_CSV_PREVIEW_ROWS = 500;
  const MAX_TEXT_PREVIEW_ROWS = 2000;

  const polarCfg = APP_CONFIG.polar[APP_CONFIG.polarMode] || APP_CONFIG.polar.production;

  let currentLang = (navigator.language || "").toLowerCase().startsWith("ja") ? "ja" : "en";
  let licenseState = null;
  let presets = [];

  // CSV State
  let csvOld = null; // { name, bytes, encoding, text, rawRows, headers, dataRows }
  let csvNew = null;
  let allColumns = [];
  let selectedKeyCols = new Set();
  let selectedIgnoreCols = new Set();
  let lastCsvResult = null;

  // Text State
  let textOldName = "old.txt";
  let textNewName = "new.txt";
  let lastTextResult = null;

  const $ = (id) => document.getElementById(id);

  // DOM refs
  const planBadgeBtn = $("planBadgeBtn");
  const langToggleBtn = $("langToggleBtn");
  const tabCsvBtn = $("tabCsvBtn");
  const tabTextBtn = $("tabTextBtn");
  const csvWorkspace = $("csvWorkspace");
  const textWorkspace = $("textWorkspace");

  const csvOldDrop = $("csvOldDrop");
  const csvNewDrop = $("csvNewDrop");
  const csvOldInput = $("csvOldInput");
  const csvNewInput = $("csvNewInput");
  const csvOldClearBtn = $("csvOldClearBtn");
  const csvNewClearBtn = $("csvNewClearBtn");
  const csvOldNameEl = $("csvOldName");
  const csvNewNameEl = $("csvNewName");
  const csvOldEncEl = $("csvOldEnc");
  const csvNewEncEl = $("csvNewEnc");
  const csvOldRowsEl = $("csvOldRows");
  const csvNewRowsEl = $("csvNewRows");

  const csvSwapBtn = $("csvSwapBtn");
  const csvClearAllBtn = $("csvClearAllBtn");
  const csvDelimiterEl = $("csvDelimiter");
  const csvMatchModeEl = $("csvMatchMode");
  const csvHasHeaderEl = $("csvHasHeader");
  const csvTrimWsEl = $("csvTrimWs");
  const csvIgnoreCaseEl = $("csvIgnoreCase");
  const csvDiffOnlyEl = $("csvDiffOnly");
  const csvColConfigBox = $("csvColConfigBox");
  const csvKeySelectorWrap = $("csvKeySelectorWrap");
  const csvKeyColsList = $("csvKeyColsList");
  const csvIgnoreColsList = $("csvIgnoreColsList");

  const presetSelect = $("presetSelect");
  const applyPresetBtn = $("applyPresetBtn");
  const deletePresetBtn = $("deletePresetBtn");
  const presetNameInput = $("presetNameInput");
  const savePresetBtn = $("savePresetBtn");
  const csvRunBtn = $("csvRunBtn");
  const presetMsg = $("presetMsg");

  const csvLimitBanner = $("csvLimitBanner");
  const csvLimitText = $("csvLimitText");
  const csvLimitUpgradeBtn = $("csvLimitUpgradeBtn");
  const csvDupWarn = $("csvDupWarn");
  const csvResultSection = $("csvResultSection");
  const sumCsvTotal = $("sumCsvTotal");
  const sumCsvChanged = $("sumCsvChanged");
  const sumCsvAdded = $("sumCsvAdded");
  const sumCsvRemoved = $("sumCsvRemoved");
  const sumCsvUnchanged = $("sumCsvUnchanged");
  const exportDiffCsvBtn = $("exportDiffCsvBtn");
  const exportCsvHtmlBtn = $("exportCsvHtmlBtn");
  const csvPreviewNote = $("csvPreviewNote");
  const csvEmptyState = $("csvEmptyState");
  const csvDiffTableHead = $("csvDiffTableHead");
  const csvDiffTableBody = $("csvDiffTableBody");

  const textOldArea = $("textOldArea");
  const textNewArea = $("textNewArea");
  const textOldFile = $("textOldFile");
  const textNewFile = $("textNewFile");
  const textOldMeta = $("textOldMeta");
  const textNewMeta = $("textNewMeta");
  const textIgnoreWsEl = $("textIgnoreWs");
  const textIgnoreCaseEl = $("textIgnoreCase");
  const textIgnoreBlankEl = $("textIgnoreBlank");
  const textDiffOnlyEl = $("textDiffOnly");
  const textSwapBtn = $("textSwapBtn");
  const textClearBtn = $("textClearBtn");
  const textRunBtn = $("textRunBtn");
  const textLimitBanner = $("textLimitBanner");
  const textLimitText = $("textLimitText");
  const textLimitUpgradeBtn = $("textLimitUpgradeBtn");
  const textResultSection = $("textResultSection");
  const sumTextChanged = $("sumTextChanged");
  const sumTextAdded = $("sumTextAdded");
  const sumTextRemoved = $("sumTextRemoved");
  const sumTextUnchanged = $("sumTextUnchanged");
  const exportTextHtmlBtn = $("exportTextHtmlBtn");
  const textEmptyState = $("textEmptyState");
  const textDiffBody = $("textDiffBody");

  const licenseModal = $("licenseModal");
  const closeModalBtn = $("closeModalBtn");
  const modalContextNotice = $("modalContextNotice");
  const licenseStatusBox = $("licenseStatusBox");
  const buyProLink = $("buyProLink");
  const licenseKeyInput = $("licenseKeyInput");
  const activateKeyBtn = $("activateKeyBtn");
  const revalidateBtn = $("revalidateBtn");
  const deactivateBtn = $("deactivateBtn");
  const licenseMessage = $("licenseMessage");

  // ==================== HELPERS ====================
  function t(key, ...args) {
    const dict = I18N[currentLang] || I18N.ja;
    const val = dict[key];
    if (typeof val === "function") return val(...args);
    return val !== undefined ? val : key;
  }

  function isPro() {
    return Boolean(licenseState && licenseState.key && licenseState.status === "granted");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showPresetMsg(msg, isError = false) {
    presetMsg.textContent = msg;
    presetMsg.style.color = isError ? "#dc2626" : "#059669";
  }

  function formatTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fileStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  function triggerDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==================== ENCODING & CSV PARSING ====================
  function detectAndDecode(bytes) {
    const hasUtf8Bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    let detected = "UTF8";
    if (hasUtf8Bom) {
      detected = "UTF8";
    } else {
      const sample = bytes.subarray(0, Math.min(bytes.length, 65536));
      detected = Encoding.detect(sample) || "UTF8";
    }
    const label = hasUtf8Bom ? "UTF-8 (BOM)" : detected === "SJIS" ? "Shift-JIS" : detected === "UTF8" ? "UTF-8" : detected;
    const unicodeArray = Encoding.convert(bytes, { to: "UNICODE", from: detected });
    let text = Encoding.codeToString(unicodeArray);
    if (text.startsWith("\uFEFF")) text = text.slice(1);
    return { encoding: label, text };
  }

  function detectDelimiter(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 10);
    if (!lines.length) return ",";
    const candidates = [",", "\t", ";"];
    let best = ",";
    let bestScore = -1;
    for (const delim of candidates) {
      const counts = lines.map((line) => {
        let inQuotes = false;
        let c = 0;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') inQuotes = !inQuotes;
          else if (ch === delim && !inQuotes) c++;
        }
        return c;
      });
      const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
      if (avg > bestScore) {
        bestScore = avg;
        best = delim;
      }
    }
    return bestScore > 0 ? best : ",";
  }

  function resolveDelimiter(text) {
    const val = csvDelimiterEl.value;
    if (val === "auto") return detectDelimiter(text);
    if (val === "tab") return "\t";
    return val;
  }

  function parseCSV(text, delimiter) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field);
          field = "";
        } else if (ch === "\r" || ch === "\n") {
          if (ch === "\r" && text[i + 1] === "\n") i++;
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
      rows.pop();
    }
    return rows;
  }

  function stringifyCSV(rows) {
    return rows
      .map((row) =>
        row
          .map((cell) => {
            const s = String(cell ?? "");
            if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
            return s;
          })
          .join(",")
      )
      .join("\r\n");
  }

  function readFileBytes(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });
  }

  // ==================== LANGUAGE & LICENSE UI ====================
  function applyLanguage() {
    document.documentElement.lang = currentLang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      el.textContent = t(key);
    });
    langToggleBtn.textContent = currentLang === "ja" ? "EN" : "日本語";
    presetNameInput.placeholder = t("presetPlaceholder");
    textOldArea.placeholder = t("oldTextPh");
    textNewArea.placeholder = t("newTextPh");

    updateCsvMetaUI();
    updateTextMetaUI();
    renderPresetDropdown();
    updateLicenseUI();
    if (lastCsvResult) renderCsvResult();
    if (lastTextResult) renderTextResult();
  }

  function updateLicenseUI() {
    if (isPro()) {
      planBadgeBtn.textContent = "Pro";
      planBadgeBtn.className = "plan-pill plan-pro";
      const dt = licenseState.verifiedAt ? new Date(licenseState.verifiedAt).toLocaleDateString() : "-";
      licenseStatusBox.textContent = t("statusPro", dt);
      revalidateBtn.classList.remove("hidden");
      deactivateBtn.classList.remove("hidden");
    } else {
      planBadgeBtn.textContent = "Free";
      planBadgeBtn.className = "plan-pill plan-free";
      licenseStatusBox.textContent = t("statusFree");
      revalidateBtn.classList.add("hidden");
      deactivateBtn.classList.add("hidden");
    }

    if (polarCfg.checkoutUrl) {
      buyProLink.href = polarCfg.checkoutUrl;
    } else {
      buyProLink.href = "#";
    }
  }

  // ==================== CSV LOADING & COLUMN CONFIG ====================
  function buildParsedCsvEntry(name, bytes) {
    const { encoding, text } = detectAndDecode(bytes);
    const delimiter = resolveDelimiter(text);
    const rawRows = parseCSV(text, delimiter);
    return finalizeCsvStructure({ name, bytes, encoding, text, rawRows });
  }

  function finalizeCsvStructure(entry) {
    if (!entry) return null;
    const delimiter = resolveDelimiter(entry.text);
    const rawRows = parseCSV(entry.text, delimiter);
    const hasHeader = csvHasHeaderEl.checked;
    const maxCols = rawRows.reduce((m, r) => Math.max(m, r.length), 0);

    let rawHeaders = [];
    let dataRows = [];
    if (hasHeader && rawRows.length > 0) {
      rawHeaders = rawRows[0].map((h, i) => (String(h).trim() ? String(h).trim() : `Col ${i + 1}`));
      while (rawHeaders.length < maxCols) rawHeaders.push(`Col ${rawHeaders.length + 1}`);
      dataRows = rawRows.slice(1);
    } else {
      for (let i = 0; i < maxCols; i++) rawHeaders.push(`Col ${i + 1}`);
      dataRows = rawRows;
    }

    // Ensure unique header names within the file
    const seen = new Map();
    const headers = rawHeaders.map((h) => {
      const cnt = (seen.get(h) || 0) + 1;
      seen.set(h, cnt);
      return cnt === 1 ? h : `${h} (${cnt})`;
    });

    return { ...entry, rawRows, headers, dataRows };
  }

  function updateCsvMetaUI() {
    if (csvOld) {
      csvOldNameEl.textContent = csvOld.name;
      csvOldNameEl.classList.remove("muted");
      csvOldEncEl.textContent = csvOld.encoding;
      csvOldRowsEl.textContent = t("rowsCount", csvOld.dataRows.length);
      csvOldEncEl.classList.remove("hidden");
      csvOldRowsEl.classList.remove("hidden");
      csvOldClearBtn.classList.remove("hidden");
    } else {
      csvOldNameEl.textContent = t("noFileSelected");
      csvOldNameEl.classList.add("muted");
      csvOldEncEl.classList.add("hidden");
      csvOldRowsEl.classList.add("hidden");
      csvOldClearBtn.classList.add("hidden");
    }

    if (csvNew) {
      csvNewNameEl.textContent = csvNew.name;
      csvNewNameEl.classList.remove("muted");
      csvNewEncEl.textContent = csvNew.encoding;
      csvNewRowsEl.textContent = t("rowsCount", csvNew.dataRows.length);
      csvNewEncEl.classList.remove("hidden");
      csvNewRowsEl.classList.remove("hidden");
      csvNewClearBtn.classList.remove("hidden");
    } else {
      csvNewNameEl.textContent = t("noFileSelected");
      csvNewNameEl.classList.add("muted");
      csvNewEncEl.classList.add("hidden");
      csvNewRowsEl.classList.add("hidden");
      csvNewClearBtn.classList.add("hidden");
    }
  }

  function rebuildCsvColumns(preserveSelection = true) {
    const cols = [];
    const seen = new Set();
    const pushCols = (arr) => {
      for (const c of arr || []) {
        if (!seen.has(c)) {
          seen.add(c);
          cols.push(c);
        }
      }
    };
    pushCols(csvOld?.headers);
    pushCols(csvNew?.headers);
    allColumns = cols;

    if (!preserveSelection) {
      selectedKeyCols.clear();
      selectedIgnoreCols.clear();
    } else {
      selectedKeyCols = new Set([...selectedKeyCols].filter((c) => seen.has(c)));
      selectedIgnoreCols = new Set([...selectedIgnoreCols].filter((c) => seen.has(c)));
    }

    if (selectedKeyCols.size === 0 && allColumns.length > 0) {
      selectedKeyCols.add(allColumns[0]);
    }

    renderColumnChips();
  }

  function renderColumnChips() {
    if (allColumns.length === 0) {
      csvColConfigBox.classList.add("hidden");
      return;
    }
    csvColConfigBox.classList.remove("hidden");
    csvKeySelectorWrap.classList.toggle("hidden", csvMatchModeEl.value !== "key");

    csvKeyColsList.innerHTML = "";
    csvIgnoreColsList.innerHTML = "";

    for (const col of allColumns) {
      // Key chip
      const kLabel = document.createElement("label");
      const kChecked = selectedKeyCols.has(col);
      kLabel.className = `col-chip${kChecked ? " checked-key" : ""}`;
      const kInput = document.createElement("input");
      kInput.type = "checkbox";
      kInput.checked = kChecked;
      kInput.addEventListener("change", () => {
        if (kInput.checked) {
          selectedKeyCols.add(col);
          selectedIgnoreCols.delete(col);
        } else {
          selectedKeyCols.delete(col);
        }
        renderColumnChips();
      });
      kLabel.appendChild(kInput);
      kLabel.appendChild(document.createTextNode(col));
      csvKeyColsList.appendChild(kLabel);

      // Ignore chip
      const iLabel = document.createElement("label");
      const iChecked = selectedIgnoreCols.has(col);
      iLabel.className = `col-chip${iChecked ? " checked-ignore" : ""}`;
      const iInput = document.createElement("input");
      iInput.type = "checkbox";
      iInput.checked = iChecked;
      iInput.addEventListener("change", () => {
        if (iInput.checked) {
          selectedIgnoreCols.add(col);
          selectedKeyCols.delete(col);
        } else {
          selectedIgnoreCols.delete(col);
        }
        renderColumnChips();
      });
      iLabel.appendChild(iInput);
      iLabel.appendChild(document.createTextNode(col));
      csvIgnoreColsList.appendChild(iLabel);
    }
  }

  async function loadCsvFile(side, file) {
    if (!file) return;
    const bytes = await readFileBytes(file);
    const entry = buildParsedCsvEntry(file.name, bytes);
    if (side === "old") csvOld = entry;
    else csvNew = entry;

    updateCsvMetaUI();
    rebuildCsvColumns(true);
    showPresetMsg("");
    if (csvOld && csvNew) runCsvDiff();
  }

  function reparseLoadedCsvs() {
    if (csvOld) csvOld = finalizeCsvStructure(csvOld);
    if (csvNew) csvNew = finalizeCsvStructure(csvNew);
    updateCsvMetaUI();
    rebuildCsvColumns(true);
    if (csvOld && csvNew) runCsvDiff();
  }

  // ==================== CSV DIFF ENGINE ====================
  function normalizeCell(val, trimWs, ignoreCase) {
    let s = String(val ?? "");
    if (trimWs) s = s.trim();
    if (ignoreCase) s = s.toLowerCase();
    return s;
  }

  function rowToMap(row, headers) {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = row[i] !== undefined ? row[i] : "";
    }
    return obj;
  }

  function runCsvDiff() {
    showPresetMsg("");
    if (!csvOld || !csvNew) {
      showPresetMsg(t("needBothCsv"), true);
      return;
    }

    const matchMode = csvMatchModeEl.value;
    const keyCols = [...selectedKeyCols];
    if (matchMode === "key" && keyCols.length === 0) {
      showPresetMsg(t("needKeyCol"), true);
      return;
    }

    const trimWs = csvTrimWsEl.checked;
    const ignoreCase = csvIgnoreCaseEl.checked;
    const pro = isPro();
    const maxRows = pro ? Infinity : APP_CONFIG.freeMaxCsvRows;

    const oldTotal = csvOld.dataRows.length;
    const newTotal = csvNew.dataRows.length;
    const hitLimit = !pro && (oldTotal > maxRows || newTotal > maxRows);

    if (hitLimit) {
      csvLimitText.textContent = t("csvLimitNotice", maxRows, oldTotal, newTotal);
      csvLimitBanner.classList.remove("hidden");
    } else {
      csvLimitBanner.classList.add("hidden");
    }

    const oldSlice = csvOld.dataRows.slice(0, maxRows).map((r) => rowToMap(r, csvOld.headers));
    const newSlice = csvNew.dataRows.slice(0, maxRows).map((r) => rowToMap(r, csvNew.headers));

    const results = [];
    let oldDups = 0;
    let newDups = 0;

    if (matchMode === "index") {
      const len = Math.max(oldSlice.length, newSlice.length);
      for (let i = 0; i < len; i++) {
        const oRow = oldSlice[i] || null;
        const nRow = newSlice[i] || null;
        results.push(comparePair(`#${i + 1}`, oRow, nRow, trimWs, ignoreCase));
      }
    } else {
      const buildIndex = (rows) => {
        const map = new Map();
        const counts = new Map();
        let dups = 0;
        const order = [];
        for (const r of rows) {
          const rawKey = keyCols.map((k) => String(r[k] ?? "")).join(" | ");
          const normKey = keyCols.map((k) => normalizeCell(r[k], trimWs, ignoreCase)).join("\u001F");
          const c = (counts.get(normKey) || 0) + 1;
          counts.set(normKey, c);
          if (c > 1) dups++;
          const uniqKey = c === 1 ? normKey : `${normKey}__#${c}`;
          const displayKey = c === 1 ? rawKey : `${rawKey} (#${c})`;
          map.set(uniqKey, { row: r, displayKey });
          order.push(uniqKey);
        }
        return { map, order, dups };
      };

      const oldIdx = buildIndex(oldSlice);
      const newIdx = buildIndex(newSlice);
      oldDups = oldIdx.dups;
      newDups = newIdx.dups;

      const visited = new Set();
      for (const uk of oldIdx.order) {
        visited.add(uk);
        const oItem = oldIdx.map.get(uk);
        const nItem = newIdx.map.get(uk) || null;
        results.push(comparePair(oItem.displayKey, oItem.row, nItem ? nItem.row : null, trimWs, ignoreCase));
      }
      for (const uk of newIdx.order) {
        if (visited.has(uk)) continue;
        const nItem = newIdx.map.get(uk);
        results.push(comparePair(nItem.displayKey, null, nItem.row, trimWs, ignoreCase));
      }
    }

    if (oldDups > 0 || newDups > 0) {
      csvDupWarn.textContent = t("dupKeyWarn", oldDups, newDups);
      csvDupWarn.classList.remove("hidden");
    } else {
      csvDupWarn.classList.add("hidden");
    }

    const summary = { total: results.length, changed: 0, added: 0, removed: 0, same: 0 };
    for (const item of results) {
      summary[item.status]++;
    }

    lastCsvResult = {
      columns: [...allColumns],
      ignoreCols: new Set(selectedIgnoreCols),
      keyCols: [...selectedKeyCols],
      matchMode,
      oldName: csvOld.name,
      newName: csvNew.name,
      oldEnc: csvOld.encoding,
      newEnc: csvNew.encoding,
      rows: results,
      summary
    };

    renderCsvResult();
  }

  function comparePair(displayKey, oRow, nRow, trimWs, ignoreCase) {
    if (!oRow && nRow) {
      return { key: displayKey, status: "added", oldRow: null, newRow: nRow, changedCols: [] };
    }
    if (oRow && !nRow) {
      return { key: displayKey, status: "removed", oldRow: oRow, newRow: null, changedCols: [] };
    }
    const changedCols = [];
    for (const col of allColumns) {
      if (selectedIgnoreCols.has(col)) continue;
      const ov = normalizeCell(oRow[col], trimWs, ignoreCase);
      const nv = normalizeCell(nRow[col], trimWs, ignoreCase);
      if (ov !== nv) changedCols.push(col);
    }
    return {
      key: displayKey,
      status: changedCols.length > 0 ? "changed" : "same",
      oldRow: oRow,
      newRow: nRow,
      changedCols
    };
  }

  function renderCsvResult() {
    if (!lastCsvResult) return;
    csvResultSection.classList.remove("hidden");

    const { columns, rows, summary } = lastCsvResult;
    sumCsvTotal.textContent = summary.total;
    sumCsvChanged.textContent = summary.changed;
    sumCsvAdded.textContent = summary.added;
    sumCsvRemoved.textContent = summary.removed;
    sumCsvUnchanged.textContent = summary.same;

    const diffOnly = csvDiffOnlyEl.checked;
    const filtered = diffOnly ? rows.filter((r) => r.status !== "same") : rows;

    csvDiffTableHead.innerHTML = "";
    csvDiffTableBody.innerHTML = "";

    if (filtered.length === 0) {
      csvEmptyState.classList.remove("hidden");
      csvPreviewNote.textContent = "";
      return;
    }
    csvEmptyState.classList.add("hidden");

    // Build table header
    const trHead = document.createElement("tr");
    const headLabels = [t("statusCol"), t("keyCol"), ...columns];
    for (const label of headLabels) {
      const th = document.createElement("th");
      th.textContent = label;
      trHead.appendChild(th);
    }
    csvDiffTableHead.appendChild(trHead);

    const shownRows = filtered.slice(0, MAX_CSV_PREVIEW_ROWS);
    csvPreviewNote.textContent =
      filtered.length > MAX_CSV_PREVIEW_ROWS ? t("previewTruncated", shownRows.length, filtered.length) : "";

    const frag = document.createDocumentFragment();
    for (const item of shownRows) {
      const tr = document.createElement("tr");
      if (item.status !== "same") tr.className = `row-${item.status}`;

      // Status cell
      const tdSt = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `status-pill st-${item.status}`;
      badge.textContent =
        item.status === "added"
          ? t("stAdded")
          : item.status === "removed"
          ? t("stRemoved")
          : item.status === "changed"
          ? t("stChanged")
          : t("stSame");
      tdSt.appendChild(badge);
      tr.appendChild(tdSt);

      // Key cell
      const tdKey = document.createElement("td");
      tdKey.textContent = item.key;
      tr.appendChild(tdKey);

      const changedSet = new Set(item.changedCols);
      for (const col of columns) {
        const td = document.createElement("td");
        if (item.status === "added") {
          td.textContent = item.newRow?.[col] ?? "";
        } else if (item.status === "removed") {
          td.textContent = item.oldRow?.[col] ?? "";
        } else if (changedSet.has(col)) {
          td.className = "cell-changed";
          const sOld = document.createElement("span");
          sOld.className = "val-old";
          sOld.textContent = item.oldRow?.[col] ?? "";
          const sArr = document.createElement("span");
          sArr.className = "val-arrow";
          sArr.textContent = "→";
          const sNew = document.createElement("span");
          sNew.className = "val-new";
          sNew.textContent = item.newRow?.[col] ?? "";
          td.append(sOld, sArr, sNew);
        } else {
          td.textContent = item.newRow?.[col] ?? "";
        }
        tr.appendChild(td);
      }
      frag.appendChild(tr);
    }
    csvDiffTableBody.appendChild(frag);
  }

  // ==================== PRESETS ====================
  function renderPresetDropdown() {
    const prev = presetSelect.value;
    presetSelect.innerHTML = "";
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = t("presetEmptyOption");
    presetSelect.appendChild(defOpt);

    for (const p of presets) {
      const opt = document.createElement("option");
      opt.value = p.name;
      opt.textContent = p.name;
      presetSelect.appendChild(opt);
    }
    if (presets.some((p) => p.name === prev)) presetSelect.value = prev;
  }

  function saveCurrentPreset() {
    const name = presetNameInput.value.trim();
    if (!name) {
      showPresetMsg(t("presetEnterName"), true);
      return;
    }
    const existingIdx = presets.findIndex((p) => p.name === name);
    if (existingIdx === -1 && !isPro() && presets.length >= APP_CONFIG.freeMaxPresets) {
      openLicenseModal(t("proRequiredPreset", APP_CONFIG.freeMaxPresets));
      return;
    }

    const entry = {
      name,
      delimiter: csvDelimiterEl.value,
      matchMode: csvMatchModeEl.value,
      hasHeader: csvHasHeaderEl.checked,
      trimWs: csvTrimWsEl.checked,
      ignoreCase: csvIgnoreCaseEl.checked,
      diffOnly: csvDiffOnlyEl.checked,
      keyCols: [...selectedKeyCols],
      ignoreCols: [...selectedIgnoreCols]
    };

    if (existingIdx >= 0) presets[existingIdx] = entry;
    else presets.push(entry);

    chrome.storage.local.set({ [STORAGE_PRESETS_KEY]: presets }, () => {
      renderPresetDropdown();
      presetSelect.value = name;
      presetNameInput.value = "";
      showPresetMsg(t("presetSaved", name));
    });
  }

  function applySelectedPreset() {
    const name = presetSelect.value;
    const p = presets.find((item) => item.name === name);
    if (!p) return;

    csvDelimiterEl.value = p.delimiter || "auto";
    csvMatchModeEl.value = p.matchMode || "key";
    csvHasHeaderEl.checked = Boolean(p.hasHeader);
    csvTrimWsEl.checked = Boolean(p.trimWs);
    csvIgnoreCaseEl.checked = Boolean(p.ignoreCase);
    csvDiffOnlyEl.checked = Boolean(p.diffOnly);

    selectedKeyCols = new Set(p.keyCols || []);
    selectedIgnoreCols = new Set(p.ignoreCols || []);
    reparseLoadedCsvs();
    showPresetMsg(t("presetApplied", name));
  }

  function deleteSelectedPreset() {
    const name = presetSelect.value;
    if (!name) return;
    presets = presets.filter((p) => p.name !== name);
    chrome.storage.local.set({ [STORAGE_PRESETS_KEY]: presets }, () => {
      renderPresetDropdown();
      showPresetMsg(t("presetDeleted"));
    });
  }

  // ==================== TEXT DIFF ENGINE ====================
  function updateTextMetaUI() {
    const oldLines = textOldArea.value ? textOldArea.value.replace(/\r\n?/g, "\n").split("\n").length : 0;
    const newLines = textNewArea.value ? textNewArea.value.replace(/\r\n?/g, "\n").split("\n").length : 0;
    textOldMeta.textContent = oldLines ? `${textOldName} (${t("linesCount", oldLines)})` : "";
    textNewMeta.textContent = newLines ? `${textNewName} (${t("linesCount", newLines)})` : "";
  }

  async function loadTextFile(side, file) {
    if (!file) return;
    const bytes = await readFileBytes(file);
    const { text } = detectAndDecode(bytes);
    if (side === "old") {
      textOldName = file.name;
      textOldArea.value = text;
    } else {
      textNewName = file.name;
      textNewArea.value = text;
    }
    updateTextMetaUI();
  }

  function normalizeLine(line, ignoreWs, ignoreCase) {
    let s = line;
    if (ignoreWs) s = s.trim();
    if (ignoreCase) s = s.toLowerCase();
    return s;
  }

  function computeLineOps(oldItems, newItems) {
    // Trim common prefix and suffix for speed
    let start = 0;
    while (start < oldItems.length && start < newItems.length && oldItems[start].norm === newItems[start].norm) {
      start++;
    }
    let oldEnd = oldItems.length - 1;
    let newEnd = newItems.length - 1;
    while (oldEnd >= start && newEnd >= start && oldItems[oldEnd].norm === newItems[newEnd].norm) {
      oldEnd--;
      newEnd--;
    }

    const ops = [];
    for (let i = 0; i < start; i++) {
      ops.push({ type: "same", oldItem: oldItems[i], newItem: newItems[i] });
    }

    const midOld = oldItems.slice(start, oldEnd + 1);
    const midNew = newItems.slice(start, newEnd + 1);
    const m = midOld.length;
    const n = midNew.length;

    if (m === 0) {
      for (const ni of midNew) ops.push({ type: "add", newItem: ni });
    } else if (n === 0) {
      for (const oi of midOld) ops.push({ type: "del", oldItem: oi });
    } else if (m * n <= 4000000) {
      // Exact LCS DP using typed array
      const cols = n + 1;
      const dp = new Int32Array((m + 1) * cols);
      for (let i = m - 1; i >= 0; i--) {
        const rowOff = i * cols;
        const nextRowOff = (i + 1) * cols;
        const a = midOld[i].norm;
        for (let j = n - 1; j >= 0; j--) {
          if (a === midNew[j].norm) {
            dp[rowOff + j] = dp[nextRowOff + j + 1] + 1;
          } else {
            const down = dp[nextRowOff + j];
            const right = dp[rowOff + j + 1];
            dp[rowOff + j] = down >= right ? down : right;
          }
        }
      }
      let i = 0;
      let j = 0;
      while (i < m && j < n) {
        if (midOld[i].norm === midNew[j].norm) {
          ops.push({ type: "same", oldItem: midOld[i], newItem: midNew[j] });
          i++;
          j++;
        } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
          ops.push({ type: "del", oldItem: midOld[i] });
          i++;
        } else {
          ops.push({ type: "add", newItem: midNew[j] });
          j++;
        }
      }
      while (i < m) ops.push({ type: "del", oldItem: midOld[i++] });
      while (j < n) ops.push({ type: "add", newItem: midNew[j++] });
    } else {
      // Fast windowed fallback for very large text blocks
      let i = 0;
      let j = 0;
      const windowSize = 80;
      while (i < m && j < n) {
        if (midOld[i].norm === midNew[j].norm) {
          ops.push({ type: "same", oldItem: midOld[i++], newItem: midNew[j++] });
          continue;
        }
        let foundI = -1;
        let foundJ = -1;
        for (let k = 1; k <= windowSize; k++) {
          if (j + k < n && midOld[i].norm === midNew[j + k].norm) {
            foundJ = j + k;
            break;
          }
          if (i + k < m && midOld[i + k].norm === midNew[j].norm) {
            foundI = i + k;
            break;
          }
        }
        if (foundJ !== -1) {
          while (j < foundJ) ops.push({ type: "add", newItem: midNew[j++] });
        } else if (foundI !== -1) {
          while (i < foundI) ops.push({ type: "del", oldItem: midOld[i++] });
        } else {
          ops.push({ type: "del", oldItem: midOld[i++] });
          ops.push({ type: "add", newItem: midNew[j++] });
        }
      }
      while (i < m) ops.push({ type: "del", oldItem: midOld[i++] });
      while (j < n) ops.push({ type: "add", newItem: midNew[j++] });
    }

    for (let k = 0; k < oldItems.length - 1 - oldEnd; k++) {
      ops.push({ type: "same", oldItem: oldItems[oldEnd + 1 + k], newItem: newItems[newEnd + 1 + k] });
    }
    return ops;
  }

  function buildInlineDiffHtml(oldStr, newStr) {
    if (oldStr.length + newStr.length > 1200) {
      return {
        oldHtml: `<mark class="mk-del">${escapeHtml(oldStr)}</mark>`,
        newHtml: `<mark class="mk-add">${escapeHtml(newStr)}</mark>`
      };
    }
    let pre = 0;
    const minLen = Math.min(oldStr.length, newStr.length);
    while (pre < minLen && oldStr[pre] === newStr[pre]) pre++;
    let oEnd = oldStr.length - 1;
    let nEnd = newStr.length - 1;
    while (oEnd >= pre && nEnd >= pre && oldStr[oEnd] === newStr[nEnd]) {
      oEnd--;
      nEnd--;
    }
    const oMid = oldStr.slice(pre, oEnd + 1);
    const nMid = newStr.slice(pre, nEnd + 1);
    const oldHtml =
      escapeHtml(oldStr.slice(0, pre)) +
      (oMid ? `<mark class="mk-del">${escapeHtml(oMid)}</mark>` : "") +
      escapeHtml(oldStr.slice(oEnd + 1));
    const newHtml =
      escapeHtml(newStr.slice(0, pre)) +
      (nMid ? `<mark class="mk-add">${escapeHtml(nMid)}</mark>` : "") +
      escapeHtml(newStr.slice(nEnd + 1));
    return { oldHtml, newHtml };
  }

  function runTextDiff() {
    const rawOld = textOldArea.value.replace(/\r\n?/g, "\n").split("\n");
    const rawNew = textNewArea.value.replace(/\r\n?/g, "\n").split("\n");

    const pro = isPro();
    const maxLines = pro ? Infinity : APP_CONFIG.freeMaxTextLines;
    const hitLimit = !pro && (rawOld.length > maxLines || rawNew.length > maxLines);
    if (hitLimit) {
      textLimitText.textContent = t("textLimitNotice", maxLines, rawOld.length, rawNew.length);
      textLimitBanner.classList.remove("hidden");
    } else {
      textLimitBanner.classList.add("hidden");
    }

    const ignoreWs = textIgnoreWsEl.checked;
    const ignoreCase = textIgnoreCaseEl.checked;
    const ignoreBlank = textIgnoreBlankEl.checked;

    const toItems = (arr) => {
      const out = [];
      const limit = Math.min(arr.length, maxLines);
      for (let i = 0; i < limit; i++) {
        if (ignoreBlank && arr[i].trim() === "") continue;
        out.push({ ln: i + 1, raw: arr[i], norm: normalizeLine(arr[i], ignoreWs, ignoreCase) });
      }
      return out;
    };

    const ops = computeLineOps(toItems(rawOld), toItems(rawNew));

    // Pair consecutive del + add blocks into side-by-side rows
    const rows = [];
    let idx = 0;
    while (idx < ops.length) {
      if (ops[idx].type === "same") {
        rows.push({ type: "same", oldItem: ops[idx].oldItem, newItem: ops[idx].newItem });
        idx++;
        continue;
      }
      const dels = [];
      const adds = [];
      while (idx < ops.length && (ops[idx].type === "del" || ops[idx].type === "add")) {
        if (ops[idx].type === "del") dels.push(ops[idx].oldItem);
        else adds.push(ops[idx].newItem);
        idx++;
      }
      const pairCount = Math.max(dels.length, adds.length);
      for (let p = 0; p < pairCount; p++) {
        const oi = dels[p] || null;
        const ni = adds[p] || null;
        if (oi && ni) rows.push({ type: "changed", oldItem: oi, newItem: ni });
        else if (oi) rows.push({ type: "removed", oldItem: oi, newItem: null });
        else rows.push({ type: "added", oldItem: null, newItem: ni });
      }
    }

    const summary = { changed: 0, added: 0, removed: 0, same: 0 };
    for (const r of rows) summary[r.type]++;

    lastTextResult = {
      oldName: textOldName,
      newName: textNewName,
      rows,
      summary
    };

    renderTextResult();
  }

  function renderTextResult() {
    if (!lastTextResult) return;
    textResultSection.classList.remove("hidden");

    const { rows, summary } = lastTextResult;
    sumTextChanged.textContent = summary.changed;
    sumTextAdded.textContent = summary.added;
    sumTextRemoved.textContent = summary.removed;
    sumTextUnchanged.textContent = summary.same;

    const diffOnly = textDiffOnlyEl.checked;
    const filtered = diffOnly ? rows.filter((r) => r.type !== "same") : rows;

    textDiffBody.innerHTML = "";
    if (filtered.length === 0) {
      textEmptyState.classList.remove("hidden");
      return;
    }
    textEmptyState.classList.add("hidden");

    const shown = filtered.slice(0, MAX_TEXT_PREVIEW_ROWS);
    const frag = document.createDocumentFragment();
    for (const r of shown) {
      const tr = document.createElement("tr");

      const tdOldLn = document.createElement("td");
      tdOldLn.className = "ln-col";
      tdOldLn.textContent = r.oldItem ? r.oldItem.ln : "";

      const tdOldTxt = document.createElement("td");
      const tdNewLn = document.createElement("td");
      tdNewLn.className = "ln-col";
      tdNewLn.textContent = r.newItem ? r.newItem.ln : "";

      const tdNewTxt = document.createElement("td");

      if (r.type === "same") {
        tdOldTxt.textContent = r.oldItem.raw;
        tdNewTxt.textContent = r.newItem.raw;
      } else if (r.type === "removed") {
        tdOldTxt.className = "td-del";
        tdOldTxt.textContent = r.oldItem.raw;
        tdNewTxt.className = "td-empty";
      } else if (r.type === "added") {
        tdOldTxt.className = "td-empty";
        tdNewTxt.className = "td-add";
        tdNewTxt.textContent = r.newItem.raw;
      } else {
        tdOldTxt.className = "td-del";
        tdNewTxt.className = "td-add";
        const inline = buildInlineDiffHtml(r.oldItem.raw, r.newItem.raw);
        tdOldTxt.innerHTML = inline.oldHtml;
        tdNewTxt.innerHTML = inline.newHtml;
      }

      tr.append(tdOldLn, tdOldTxt, tdNewLn, tdNewTxt);
      frag.appendChild(tr);
    }
    textDiffBody.appendChild(frag);
  }

  // ==================== PRO EXPORTS (CSV & STANDALONE HTML REPORT) ====================
  function exportDiffCsv() {
    if (!lastCsvResult) return;
    if (!isPro()) {
      openLicenseModal(t("proRequiredExport"));
      return;
    }

    const { columns, rows } = lastCsvResult;
    const diffOnly = csvDiffOnlyEl.checked;
    const targetRows = diffOnly ? rows.filter((r) => r.status !== "same") : rows;

    const header = ["Status", "Key", "Changed_Columns", ...columns];
    const outRows = [header];

    for (const item of targetRows) {
      const changedSet = new Set(item.changedCols);
      const row = [
        item.status.toUpperCase(),
        item.key,
        item.changedCols.join("; ")
      ];
      for (const col of columns) {
        if (item.status === "added") row.push(item.newRow?.[col] ?? "");
        else if (item.status === "removed") row.push(item.oldRow?.[col] ?? "");
        else if (changedSet.has(col)) row.push(`${item.oldRow?.[col] ?? ""} -> ${item.newRow?.[col] ?? ""}`);
        else row.push(item.newRow?.[col] ?? "");
      }
      outRows.push(row);
    }

    const csvText = "\uFEFF" + stringifyCSV(outRows);
    triggerDownload(csvText, `soroidesk_diff_${fileStamp()}.csv`, "text/csv;charset=utf-8");
  }

  function exportCsvHtmlReport() {
    if (!lastCsvResult) return;
    if (!isPro()) {
      openLicenseModal(t("proRequiredExport"));
      return;
    }

    const { columns, rows, summary, oldName, newName, oldEnc, newEnc } = lastCsvResult;
    const diffOnly = csvDiffOnlyEl.checked;
    const targetRows = diffOnly ? rows.filter((r) => r.status !== "same") : rows;

    const headCells = [t("statusCol"), t("keyCol"), ...columns].map((c) => `<th>${escapeHtml(c)}</th>`).join("");
    const bodyHtml = targetRows
      .map((item) => {
        const changedSet = new Set(item.changedCols);
        const cells = columns
          .map((col) => {
            if (item.status === "added") return `<td>${escapeHtml(item.newRow?.[col] ?? "")}</td>`;
            if (item.status === "removed") return `<td>${escapeHtml(item.oldRow?.[col] ?? "")}</td>`;
            if (changedSet.has(col)) {
              return `<td class="ch"><span class="old">${escapeHtml(item.oldRow?.[col] ?? "")}</span> &rarr; <span class="new">${escapeHtml(item.newRow?.[col] ?? "")}</span></td>`;
            }
            return `<td>${escapeHtml(item.newRow?.[col] ?? "")}</td>`;
          })
          .join("");
        return `<tr class="r-${item.status}"><td><span class="st st-${item.status}">${escapeHtml(item.status.toUpperCase())}</span></td><td>${escapeHtml(item.key)}</td>${cells}</tr>`;
      })
      .join("\n");

    const html = `<!DOCTYPE html>
<html lang="${currentLang}">
<head>
<meta charset="UTF-8">
<title>SoroiDesk Diff Report - ${escapeHtml(oldName)} vs ${escapeHtml(newName)}</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;margin:24px;font-size:13px;}
h1{font-size:18px;margin:0 0 8px;}
.meta{color:#475569;margin-bottom:14px;line-height:1.6;}
.badges{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;}
.b{padding:4px 10px;border-radius:6px;font-weight:700;font-size:12px;background:#f1f5f9;}
.b-ch{background:#fef3c7;color:#92400e;} .b-ad{background:#dcfce7;color:#166534;} .b-rm{background:#fee2e2;color:#991b1b;}
table{width:100%;border-collapse:collapse;font-size:12px;}
th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top;white-space:pre-wrap;word-break:break-word;}
th{background:#f8fafc;}
tr.r-added{background:#f0fdf4;} tr.r-removed{background:#fef2f2;} tr.r-changed{background:#fffbeb;}
td.ch{background:#fef3c7;}
.old{color:#b91c1c;text-decoration:line-through;background:#fee2e2;padding:1px 3px;border-radius:3px;}
.new{color:#15803d;background:#dcfce7;padding:1px 3px;border-radius:3px;font-weight:600;}
.st{font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;}
.st-added{background:#dcfce7;color:#166534;} .st-removed{background:#fee2e2;color:#991b1b;} .st-changed{background:#fef3c7;color:#92400e;} .st-same{background:#f1f5f9;color:#475569;}
</style>
</head>
<body>
<h1>SoroiDesk Diff - CSV Comparison Report</h1>
<div class="meta">
  Generated: ${escapeHtml(formatTimestamp())} (100% Local Offline Export)<br>
  Old: <strong>${escapeHtml(oldName)}</strong> (${escapeHtml(oldEnc)}) &nbsp;|&nbsp; New: <strong>${escapeHtml(newName)}</strong> (${escapeHtml(newEnc)})
</div>
<div class="badges">
  <span class="b">Total: ${summary.total}</span>
  <span class="b b-ch">Changed: ${summary.changed}</span>
  <span class="b b-ad">Added: ${summary.added}</span>
  <span class="b b-rm">Removed: ${summary.removed}</span>
  <span class="b">Unchanged: ${summary.same}</span>
</div>
<table>
<thead><tr>${headCells}</tr></thead>
<tbody>${bodyHtml}</tbody>
</table>
</body>
</html>`;

    triggerDownload(html, `soroidesk_csv_diff_report_${fileStamp()}.html`, "text/html;charset=utf-8");
  }

  function exportTextHtmlReport() {
    if (!lastTextResult) return;
    if (!isPro()) {
      openLicenseModal(t("proRequiredExport"));
      return;
    }

    const { rows, summary, oldName, newName } = lastTextResult;
    const diffOnly = textDiffOnlyEl.checked;
    const targetRows = diffOnly ? rows.filter((r) => r.type !== "same") : rows;

    const bodyHtml = targetRows
      .map((r) => {
        const oLn = r.oldItem ? r.oldItem.ln : "";
        const nLn = r.newItem ? r.newItem.ln : "";
        if (r.type === "same") {
          return `<tr><td class="ln">${oLn}</td><td>${escapeHtml(r.oldItem.raw)}</td><td class="ln">${nLn}</td><td>${escapeHtml(r.newItem.raw)}</td></tr>`;
        }
        if (r.type === "removed") {
          return `<tr><td class="ln">${oLn}</td><td class="del">${escapeHtml(r.oldItem.raw)}</td><td class="ln"></td><td class="emp"></td></tr>`;
        }
        if (r.type === "added") {
          return `<tr><td class="ln"></td><td class="emp"></td><td class="ln">${nLn}</td><td class="add">${escapeHtml(r.newItem.raw)}</td></tr>`;
        }
        const inline = buildInlineDiffHtml(r.oldItem.raw, r.newItem.raw);
        return `<tr><td class="ln">${oLn}</td><td class="del">${inline.oldHtml}</td><td class="ln">${nLn}</td><td class="add">${inline.newHtml}</td></tr>`;
      })
      .join("\n");

    const html = `<!DOCTYPE html>
<html lang="${currentLang}">
<head>
<meta charset="UTF-8">
<title>SoroiDesk Diff Text Report - ${escapeHtml(oldName)} vs ${escapeHtml(newName)}</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;margin:24px;font-size:13px;}
h1{font-size:18px;margin:0 0 8px;}
.meta{color:#475569;margin-bottom:14px;}
.badges{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;}
.b{padding:4px 10px;border-radius:6px;font-weight:700;font-size:12px;background:#f1f5f9;}
.b-ch{background:#fef3c7;color:#92400e;} .b-ad{background:#dcfce7;color:#166534;} .b-rm{background:#fee2e2;color:#991b1b;}
table{width:100%;border-collapse:collapse;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;table-layout:fixed;}
th,td{border:1px solid #e2e8f0;padding:3px 8px;vertical-align:top;white-space:pre-wrap;word-break:break-all;text-align:left;}
th{background:#f8fafc;}
.ln{width:44px;text-align:right;color:#94a3b8;background:#f8fafc;}
.del{background:#fef2f2;color:#991b1b;} .add{background:#f0fdf4;color:#166534;} .emp{background:#f8fafc;}
mark.mk-del{background:#fecaca;color:#7f1d1d;} mark.mk-add{background:#bbf7d0;color:#14532d;}
</style>
</head>
<body>
<h1>SoroiDesk Diff - Text Comparison Report</h1>
<div class="meta">Generated: ${escapeHtml(formatTimestamp())} | Old: <strong>${escapeHtml(oldName)}</strong> | New: <strong>${escapeHtml(newName)}</strong></div>
<div class="badges">
  <span class="b b-ch">Changed: ${summary.changed}</span>
  <span class="b b-ad">Added: ${summary.added}</span>
  <span class="b b-rm">Removed: ${summary.removed}</span>
  <span class="b">Unchanged: ${summary.same}</span>
</div>
<table>
<thead><tr><th class="ln">#</th><th>Old (${escapeHtml(oldName)})</th><th class="ln">#</th><th>New (${escapeHtml(newName)})</th></tr></thead>
<tbody>${bodyHtml}</tbody>
</table>
</body>
</html>`;

    triggerDownload(html, `soroidesk_text_diff_report_${fileStamp()}.html`, "text/html;charset=utf-8");
  }

  // ==================== POLAR.SH LICENSE ====================
  function openLicenseModal(contextMsg = "") {
    licenseMessage.textContent = "";
    if (contextMsg) {
      modalContextNotice.textContent = contextMsg;
      modalContextNotice.classList.remove("hidden");
    } else {
      modalContextNotice.classList.add("hidden");
    }
    updateLicenseUI();
    licenseModal.classList.remove("hidden");
  }

  function closeLicenseModal() {
    licenseModal.classList.add("hidden");
  }

  function setLicenseMsg(msg, isError = false) {
    licenseMessage.textContent = msg;
    licenseMessage.style.color = isError ? "#dc2626" : "#059669";
  }

  function extractPolarError(data, fallback) {
    if (!data) return fallback;
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail) && data.detail[0]?.msg) return data.detail[0].msg;
    if (data.error_description) return data.error_description;
    if (data.error) return data.error;
    return fallback;
  }

  async function handleActivateLicense() {
    const key = licenseKeyInput.value.trim();
    if (!key) {
      setLicenseMsg(t("msgEnterKey"), true);
      return;
    }
    activateKeyBtn.disabled = true;
    setLicenseMsg(t("msgActivating"));

    const deviceLabel = `SoroiDesk Diff (${navigator.platform || "Browser"})`;
    try {
      const res = await fetch(`${polarCfg.apiBase}/v1/customer-portal/license-keys/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, organization_id: polarCfg.organizationId, label: deviceLabel })
      });
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setLicenseMsg(extractPolarError(data, `Activation failed (HTTP ${res.status})`), true);
        return;
      }

      const keyObj = data.license_key || data;
      if (polarCfg.benefitId && keyObj.benefit_id && keyObj.benefit_id !== polarCfg.benefitId) {
        setLicenseMsg(t("msgWrongProduct"), true);
        return;
      }

      licenseState = {
        mode: APP_CONFIG.polarMode,
        key,
        activationId: data.id || null,
        label: deviceLabel,
        verifiedAt: Date.now(),
        status: keyObj.status || "granted"
      };

      chrome.storage.local.set({ [STORAGE_LICENSE_KEY]: licenseState }, () => {
        licenseKeyInput.value = "";
        modalContextNotice.classList.add("hidden");
        updateLicenseUI();
        setLicenseMsg(t("msgActivated"));
        if (csvOld && csvNew) runCsvDiff();
        if (lastTextResult) runTextDiff();
      });
    } catch (err) {
      setLicenseMsg(t("msgNetworkErr"), true);
    } finally {
      activateKeyBtn.disabled = false;
    }
  }

  async function validateCurrentLicense(showFeedback = false) {
    if (!isPro()) return;
    if (showFeedback) {
      revalidateBtn.disabled = true;
      setLicenseMsg(t("msgRevalidating"));
    }

    try {
      const payload = { key: licenseState.key, organization_id: polarCfg.organizationId };
      if (licenseState.activationId) payload.activation_id = licenseState.activationId;

      const res = await fetch(`${polarCfg.apiBase}/v1/customer-portal/license-keys/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.status >= 500) {
        if (showFeedback) setLicenseMsg(t("msgNetworkErr"), true);
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.status !== "granted") {
        licenseState = null;
        chrome.storage.local.remove(STORAGE_LICENSE_KEY, () => {
          updateLicenseUI();
          if (showFeedback) setLicenseMsg(t("msgRevoked"), true);
        });
        return;
      }

      licenseState.verifiedAt = Date.now();
      chrome.storage.local.set({ [STORAGE_LICENSE_KEY]: licenseState }, () => {
        updateLicenseUI();
        if (showFeedback) setLicenseMsg(t("msgRevalidated"));
      });
    } catch (err) {
      if (showFeedback) setLicenseMsg(t("msgNetworkErr"), true);
    } finally {
      if (showFeedback) revalidateBtn.disabled = false;
    }
  }

  function maybeBackgroundRevalidate() {
    if (!isPro()) return;
    if (Date.now() - (licenseState.verifiedAt || 0) > REVALIDATE_INTERVAL_MS) {
      validateCurrentLicense(false);
    }
  }

  async function handleDeactivateLicense() {
    if (!isPro()) return;
    deactivateBtn.disabled = true;
    setLicenseMsg(t("msgDeactivating"));

    try {
      if (licenseState.activationId) {
        await fetch(`${polarCfg.apiBase}/v1/customer-portal/license-keys/deactivate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: licenseState.key,
            organization_id: polarCfg.organizationId,
            activation_id: licenseState.activationId
          })
        });
      }
    } catch (err) {
    } finally {
      licenseState = null;
      chrome.storage.local.remove(STORAGE_LICENSE_KEY, () => {
        updateLicenseUI();
        setLicenseMsg(t("msgDeactivated"));
        deactivateBtn.disabled = false;
        if (csvOld && csvNew) runCsvDiff();
        if (lastTextResult) runTextDiff();
      });
    }
  }

  // ==================== EVENT BINDING & INIT ====================
  function bindDropZone(el, onFile) {
    el.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.classList.add("drag-over");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drag-over"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drag-over");
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    });
  }

  function bindEvents() {
    tabCsvBtn.addEventListener("click", () => {
      tabCsvBtn.classList.add("active");
      tabTextBtn.classList.remove("active");
      tabCsvBtn.setAttribute("aria-selected", "true");
      tabTextBtn.setAttribute("aria-selected", "false");
      csvWorkspace.classList.remove("hidden");
      textWorkspace.classList.add("hidden");
    });

    tabTextBtn.addEventListener("click", () => {
      tabTextBtn.classList.add("active");
      tabCsvBtn.classList.remove("active");
      tabTextBtn.setAttribute("aria-selected", "true");
      tabCsvBtn.setAttribute("aria-selected", "false");
      textWorkspace.classList.remove("hidden");
      csvWorkspace.classList.add("hidden");
    });

    langToggleBtn.addEventListener("click", () => {
      currentLang = currentLang === "ja" ? "en" : "ja";
      chrome.storage.local.set({ [STORAGE_LANG_KEY]: currentLang });
      applyLanguage();
    });

    planBadgeBtn.addEventListener("click", () => openLicenseModal());
    csvLimitUpgradeBtn.addEventListener("click", () => openLicenseModal());
    textLimitUpgradeBtn.addEventListener("click", () => openLicenseModal());
    closeModalBtn.addEventListener("click", closeLicenseModal);
    licenseModal.addEventListener("click", (e) => {
      if (e.target === licenseModal) closeLicenseModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !licenseModal.classList.contains("hidden")) closeLicenseModal();
    });

    buyProLink.addEventListener("click", (e) => {
      if (!polarCfg.checkoutUrl) {
        e.preventDefault();
        setLicenseMsg(t("checkoutNotReady"), true);
      }
    });

    activateKeyBtn.addEventListener("click", handleActivateLicense);
    revalidateBtn.addEventListener("click", () => validateCurrentLicense(true));
    deactivateBtn.addEventListener("click", handleDeactivateLicense);

    // CSV events
    bindDropZone(csvOldDrop, (f) => loadCsvFile("old", f));
    bindDropZone(csvNewDrop, (f) => loadCsvFile("new", f));
    csvOldInput.addEventListener("change", (e) => {
      loadCsvFile("old", e.target.files?.[0]);
      e.target.value = "";
    });
    csvNewInput.addEventListener("change", (e) => {
      loadCsvFile("new", e.target.files?.[0]);
      e.target.value = "";
    });

    csvOldClearBtn.addEventListener("click", () => {
      csvOld = null;
      lastCsvResult = null;
      csvResultSection.classList.add("hidden");
      csvLimitBanner.classList.add("hidden");
      csvDupWarn.classList.add("hidden");
      updateCsvMetaUI();
      rebuildCsvColumns(true);
    });
    csvNewClearBtn.addEventListener("click", () => {
      csvNew = null;
      lastCsvResult = null;
      csvResultSection.classList.add("hidden");
      csvLimitBanner.classList.add("hidden");
      csvDupWarn.classList.add("hidden");
      updateCsvMetaUI();
      rebuildCsvColumns(true);
    });
    csvClearAllBtn.addEventListener("click", () => {
      csvOld = null;
      csvNew = null;
      lastCsvResult = null;
      selectedKeyCols.clear();
      selectedIgnoreCols.clear();
      csvResultSection.classList.add("hidden");
      csvLimitBanner.classList.add("hidden");
      csvDupWarn.classList.add("hidden");
      showPresetMsg("");
      updateCsvMetaUI();
      rebuildCsvColumns(false);
    });
    csvSwapBtn.addEventListener("click", () => {
      const tmp = csvOld;
      csvOld = csvNew;
      csvNew = tmp;
      updateCsvMetaUI();
      rebuildCsvColumns(true);
      if (csvOld && csvNew) runCsvDiff();
    });

    csvDelimiterEl.addEventListener("change", reparseLoadedCsvs);
    csvHasHeaderEl.addEventListener("change", reparseLoadedCsvs);
    csvMatchModeEl.addEventListener("change", () => {
      renderColumnChips();
      if (csvOld && csvNew) runCsvDiff();
    });
    csvTrimWsEl.addEventListener("change", () => { if (csvOld && csvNew) runCsvDiff(); });
    csvIgnoreCaseEl.addEventListener("change", () => { if (csvOld && csvNew) runCsvDiff(); });
    csvDiffOnlyEl.addEventListener("change", () => { if (lastCsvResult) renderCsvResult(); });

    csvRunBtn.addEventListener("click", runCsvDiff);
    savePresetBtn.addEventListener("click", saveCurrentPreset);
    applyPresetBtn.addEventListener("click", applySelectedPreset);
    deletePresetBtn.addEventListener("click", deleteSelectedPreset);
    exportDiffCsvBtn.addEventListener("click", exportDiffCsv);
    exportCsvHtmlBtn.addEventListener("click", exportCsvHtmlReport);

    // Text events
    bindDropZone(textOldArea.closest(".text-card"), (f) => loadTextFile("old", f));
    bindDropZone(textNewArea.closest(".text-card"), (f) => loadTextFile("new", f));
    textOldFile.addEventListener("change", (e) => {
      loadTextFile("old", e.target.files?.[0]);
      e.target.value = "";
    });
    textNewFile.addEventListener("change", (e) => {
      loadTextFile("new", e.target.files?.[0]);
      e.target.value = "";
    });
    textOldArea.addEventListener("input", updateTextMetaUI);
    textNewArea.addEventListener("input", updateTextMetaUI);

    textSwapBtn.addEventListener("click", () => {
      const tmpText = textOldArea.value;
      const tmpName = textOldName;
      textOldArea.value = textNewArea.value;
      textOldName = textNewName;
      textNewArea.value = tmpText;
      textNewName = tmpName;
      updateTextMetaUI();
      if (lastTextResult) runTextDiff();
    });
    textClearBtn.addEventListener("click", () => {
      textOldArea.value = "";
      textNewArea.value = "";
      textOldName = "old.txt";
      textNewName = "new.txt";
      lastTextResult = null;
      textResultSection.classList.add("hidden");
      textLimitBanner.classList.add("hidden");
      updateTextMetaUI();
    });
    textRunBtn.addEventListener("click", runTextDiff);
    textDiffOnlyEl.addEventListener("change", () => { if (lastTextResult) renderTextResult(); });
    textIgnoreWsEl.addEventListener("change", () => { if (lastTextResult) runTextDiff(); });
    textIgnoreCaseEl.addEventListener("change", () => { if (lastTextResult) runTextDiff(); });
    textIgnoreBlankEl.addEventListener("change", () => { if (lastTextResult) runTextDiff(); });
    exportTextHtmlBtn.addEventListener("click", exportTextHtmlReport);
  }

  function init() {
    bindEvents();
    chrome.storage.local.get([STORAGE_LANG_KEY, STORAGE_PRESETS_KEY, STORAGE_LICENSE_KEY], (res) => {
      if (res[STORAGE_LANG_KEY]) currentLang = res[STORAGE_LANG_KEY];
      if (Array.isArray(res[STORAGE_PRESETS_KEY])) presets = res[STORAGE_PRESETS_KEY];
      if (res[STORAGE_LICENSE_KEY]) licenseState = res[STORAGE_LICENSE_KEY];
      applyLanguage();
      maybeBackgroundRevalidate();
    });
  }

  init();
})();
