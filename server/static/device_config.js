const devId = document.getElementById("devId").textContent.trim();
const nameEl = document.getElementById("name");
const roomEl = document.getElementById("room");
const pinsBody = document.getElementById("pinsBody");

const addPinBtn = document.getElementById("addPinBtn");
const resetPinsBtn = document.getElementById("resetPinsBtn");
const saveBtn = document.getElementById("saveBtn");

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pinRowTemplate(pin = {}) {
  const gpio = pin.gpio ?? "";
  const direction = pin.direction ?? "output";
  const signal = pin.signal ?? "digital";
  const label = pin.label ?? "";
  const thing = pin.thing ?? "";
  const inverted = !!pin.inverted;
  const pull = pin.pull ?? "none";
  const min = (pin.min ?? "");
  const max = (pin.max ?? "");
  const defv = (pin.default_value ?? "");

  // note: u analog output by to bylo PWM; zatím necháme default_value jako číslo
  return `
    <tr>
      <td><input class="input input--sm" data-k="gpio" type="number" min="0" max="48" value="${escapeHtml(gpio)}"></td>
      <td>
        <select class="input input--sm" data-k="direction">
          <option value="input"  ${direction==="input"?"selected":""}>input</option>
          <option value="output" ${direction==="output"?"selected":""}>output</option>
        </select>
      </td>
      <td>
        <select class="input input--sm" data-k="signal">
          <option value="digital" ${signal==="digital"?"selected":""}>digital</option>
          <option value="analog"  ${signal==="analog"?"selected":""}>analog</option>
        </select>
      </td>
      <td><input class="input input--sm" data-k="label" value="${escapeHtml(label)}" placeholder="např. Světlo"></td>
      <td>
        <select class="input input--sm" data-k="thing">
          <option value="" ${thing===""?"selected":""}>—</option>
          <option value="relay" ${thing==="relay"?"selected":""}>relay</option>
          <option value="led" ${thing==="led"?"selected":""}>led</option>
          <option value="switch" ${thing==="switch"?"selected":""}>switch</option>
          <option value="sensor" ${thing==="sensor"?"selected":""}>sensor</option>
          <option value="analog_sensor" ${thing==="analog_sensor"?"selected":""}>analog_sensor</option>
          <option value="pwm" ${thing==="pwm"?"selected":""}>pwm</option>
        </select>
      </td>
      <td style="text-align:center;">
        <input type="checkbox" data-k="inverted" ${inverted?"checked":""}>
      </td>
      <td>
        <select class="input input--sm" data-k="pull">
          <option value="none" ${pull==="none"?"selected":""}>none</option>
          <option value="pullup" ${pull==="pullup"?"selected":""}>pullup</option>
          <option value="pulldown" ${pull==="pulldown"?"selected":""}>pulldown</option>
        </select>
      </td>
      <td><input class="input input--sm" data-k="min" type="number" value="${escapeHtml(min)}" placeholder="0"></td>
      <td><input class="input input--sm" data-k="max" type="number" value="${escapeHtml(max)}" placeholder="4095"></td>
      <td><input class="input input--sm" data-k="default_value" type="number" value="${escapeHtml(defv)}" placeholder="0/1"></td>
      <td><button class="btn btn--ghost btn--sm" type="button" data-action="remove">✕</button></td>
    </tr>
  `;
}

function addRow(pin) {
  const tr = document.createElement("tr");
  tr.innerHTML = pinRowTemplate(pin);
  // pinRowTemplate vrací <tr>...</tr>, takže tu vznikne tr uvnitř tr; proto použijeme tbody insert přes innerHTML:
  // Elegantněji: vlož řádek přes insertAdjacentHTML do tbody:
}

function addRowHTML(pin) {
  pinsBody.insertAdjacentHTML("beforeend", pinRowTemplate(pin));
}

function collectPinsToObject() {
  const rows = Array.from(pinsBody.querySelectorAll("tr"));
  const pinsObj = {};

  for (const row of rows) {
    const getVal = (k) => row.querySelector(`[data-k="${k}"]`);
    const gpioEl = getVal("gpio");
    if (!gpioEl) continue;

    const gpio = parseInt(gpioEl.value, 10);
    if (Number.isNaN(gpio)) continue;

    const direction = getVal("direction").value;
    const signal = getVal("signal").value;
    const label = getVal("label").value.trim();
    const thing = getVal("thing").value;
    const inverted = !!getVal("inverted").checked;
    const pull = getVal("pull").value;

    const minRaw = getVal("min").value;
    const maxRaw = getVal("max").value;
    const defRaw = getVal("default_value").value;

    const pin = {
      direction,
      signal,
      label,
      thing,
    };

    // ukládej jen když má smysl
    if (inverted) pin.inverted = true;
    if (direction === "input" && pull !== "none") pin.pull = pull;

    if (signal === "analog") {
      const min = minRaw === "" ? null : Number(minRaw);
      const max = maxRaw === "" ? null : Number(maxRaw);
      if (min !== null && !Number.isNaN(min)) pin.min = min;
      if (max !== null && !Number.isNaN(max)) pin.max = max;
    }

    if (direction === "output") {
      const dv = defRaw === "" ? null : Number(defRaw);
      if (dv !== null && !Number.isNaN(dv)) pin.default_value = dv;
    }

    // key je string (kvůli JSON objektu)
    pinsObj[String(gpio)] = pin;
  }

  return pinsObj;
}

function loadPinsFromObject(pinsObj) {
  pinsBody.innerHTML = "";
  const keys = Object.keys(pinsObj || {});
  keys.sort((a, b) => Number(a) - Number(b));
  for (const gpio of keys) {
    const p = pinsObj[gpio] || {};
    addRowHTML({ gpio: Number(gpio), ...p });
  }
  if (keys.length === 0) {
    // default prázdný řádek pro pohodlí
    addRowHTML({ gpio: "", direction: "output", signal: "digital", label: "", thing: "relay", inverted: false, pull: "none", min: "", max: "", default_value: 0 });
  }
}

async function loadDevice() {
  const r = await fetch(`/api/device/${encodeURIComponent(devId)}`, { cache: "no-store" });
  const j = await r.json().catch(() => null);

  if (!j || !j.ok) {
    nameEl.value = "";
    roomEl.value = "";
    loadPinsFromObject({});
    return;
  }

  nameEl.value = j.device.name || "";
  roomEl.value = j.device.room || "";
  loadPinsFromObject(j.device.pins || {});
}

async function saveDevice() {
  const pins = collectPinsToObject();

  const body = {
    name: nameEl.value,
    room: roomEl.value,
    pins
  };

  const r = await fetch(`/api/device/${encodeURIComponent(devId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  const j = await r.json().catch(() => null);
  if (!j || !j.ok) {
    alert("Chyba uložení");
    return;
  }
  alert("Uloženo");
}

// remove row
pinsBody.addEventListener("click", (e) => {
  const btn = e.target.closest('[data-action="remove"]');
  if (!btn) return;
  const tr = btn.closest("tr");
  if (tr) tr.remove();
});

addPinBtn.addEventListener("click", () => {
  addRowHTML({ gpio: "", direction: "output", signal: "digital", label: "", thing: "", inverted: false, pull: "none", min: "", max: "", default_value: 0 });
});

resetPinsBtn.addEventListener("click", () => {
  if (!confirm("Opravdu vymazat všechny piny?")) return;
  loadPinsFromObject({});
});

saveBtn.addEventListener("click", saveDevice);

loadDevice();