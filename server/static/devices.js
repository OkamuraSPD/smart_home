const tbody = document.getElementById("tbody");
const refreshBtn = document.getElementById("refreshBtn");

// Control panel elements (jsou v templates/devices.html)
const controlPanel = document.getElementById("controlPanel");
const selId = document.getElementById("selId");
const selIp = document.getElementById("selIp");
const selName = document.getElementById("selName");
const stateBox = document.getElementById("stateBox");

const btnState = document.getElementById("btnState");
const btnSet = document.getElementById("btnSet");
const btnHide = document.getElementById("btnHide");
const cfgLink = document.getElementById("cfgLink");

const gpioEl = document.getElementById("gpio");
const valueEl = document.getElementById("value");

let selected = null; // { id, ip, name }

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pill(online) {
  if (online) return `<span class="pill pill--ok"><span class="pill__dot"></span>online</span>`;
  return `<span class="pill pill--bad"><span class="pill__dot"></span>offline</span>`;
}

function setPanelVisible(v) {
  if (!controlPanel) return;
  controlPanel.style.display = v ? "" : "none";
}

function setStateBox(objOrText) {
  if (!stateBox) return;
  if (typeof objOrText === "string") {
    stateBox.textContent = objOrText;
  } else {
    stateBox.textContent = JSON.stringify(objOrText, null, 2);
  }
}

async function refreshList() {
  const r = await fetch("/api/devices", { cache: "no-store" });
  const j = await r.json();

  tbody.innerHTML = "";
  for (const d of j.devices) {
    const tr = document.createElement("tr");
    tr.style.cursor = "pointer";

    tr.innerHTML = `
      <td>${pill(d.online)}</td>
      <td>${escapeHtml(d.name || "")}</td>
      <td>${escapeHtml(d.room || "")}</td>
      <td>${escapeHtml(d.ip || "")}</td>
      <td>${escapeHtml(d.fw || "")}</td>
      <td><code>${escapeHtml(d.id)}</code></td>
      <td><a href="/devices/${encodeURIComponent(d.id)}/config">Konfigurace</a></td>
    `;

    // Klik na řádek: otevře ovládání
    tr.addEventListener("click", (ev) => {
      // když user klikne na odkaz "Konfigurace", nech ho jít na link
      if (ev.target && ev.target.closest("a")) return;
      selectDevice(d);
    });

    tbody.appendChild(tr);
  }
}

function selectDevice(d) {
  selected = { id: d.id, ip: d.ip, name: d.name };

  if (selId) selId.textContent = d.id;
  if (selIp) selIp.textContent = d.ip || "(bez IP)";
  if (selName) selName.textContent = d.name || "";

  if (cfgLink) cfgLink.href = `/devices/${encodeURIComponent(d.id)}/config`;

  setStateBox("{}");
  setPanelVisible(true);

  // vyplň default pro pohodlí
  if (gpioEl && !gpioEl.value) gpioEl.value = "26";
  if (valueEl && !valueEl.value) valueEl.value = "1";
}

async function loadState() {
  if (!selected) return;
  setStateBox("Loading...");

  const r = await fetch(`/api/device/${encodeURIComponent(selected.id)}/state`, { cache: "no-store" });
  const j = await r.json();

  if (!j.ok) {
    setStateBox(`Error: ${j.error || "unknown"}`);
    return;
  }
  setStateBox(j.state);
}

async function setPin() {
  if (!selected) return;

  const gpio = parseInt(gpioEl?.value ?? "", 10);
  const value = parseInt(valueEl?.value ?? "", 10);

  if (Number.isNaN(gpio) || Number.isNaN(value)) {
    alert("Zadej GPIO a value jako čísla.");
    return;
  }

  // MVP: digitální 0/1
  if (!(value === 0 || value === 1)) {
    if (!confirm("Value není 0/1. Poslat i tak?")) return;
  }

  setStateBox("Sending...");

  const r = await fetch(`/api/device/${encodeURIComponent(selected.id)}/set`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gpio, value })
  });

  const j = await r.json();

  if (!j.ok) {
    setStateBox(`Error: ${j.error || "unknown"}`);
    return;
  }

  // po setu znovu načti stav
  await loadState();
}

// --- Eventy ---
refreshBtn?.addEventListener("click", refreshList);
btnState?.addEventListener("click", loadState);
btnSet?.addEventListener("click", setPin);
btnHide?.addEventListener("click", () => setPanelVisible(false));

// Enter v inputech pošle set (komfort)
[gpioEl, valueEl].forEach((el) => {
  el?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") setPin();
  });
});

// initial
refreshList();
setInterval(refreshList, 5000);