from flask import Flask, render_template, jsonify, request
import json
import os
import time
import requests

app = Flask(__name__)

REGISTRY_PATH = os.path.join(os.path.dirname(__file__), "devices_registry.json")
ONLINE_SECS = 30
DEFAULT_DEVICE_PORT = 80
HTTP_TIMEOUT = 2.5


def now_ts() -> int:
    return int(time.time())


def load_registry():
    if not os.path.exists(REGISTRY_PATH):
        return {"devices": {}}
    with open(REGISTRY_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def save_registry(registry):
    tmp = REGISTRY_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(registry, f, ensure_ascii=False, indent=2)
    os.replace(tmp, REGISTRY_PATH)


def device_base_url(ip_field: str) -> str:
    """
    ip_field může být:
      - "192.168.0.159"
      - "192.168.0.159:8081"
      - "127.0.0.1:9100"  (virtuální esp)
    """
    if not ip_field:
        return ""
    host = ip_field.strip()
    if ":" in host:
        return f"http://{host}"
    return f"http://{host}:{DEFAULT_DEVICE_PORT}"


# ----------------------------
# PAGES
# ----------------------------
@app.get("/")
def page_index():
    return render_template("index.html")


@app.get("/devices")
def page_devices():
    return render_template("devices.html")


@app.get("/devices/<dev_id>/config")
def page_device_config(dev_id):
    return render_template("device_config.html", dev_id=dev_id)


# ----------------------------
# API - registry + config
# ----------------------------
@app.post("/api/hello")
def api_hello():
    data = request.get_json(force=True, silent=True) or {}
    dev_id = (data.get("id") or "").strip()
    if not dev_id:
        return jsonify({"ok": False, "error": "missing id"}), 400

    ip = (data.get("ip") or request.remote_addr or "").strip()
    fw = (data.get("fw") or "").strip()
    name = (data.get("name") or "").strip()
    board = (data.get("board") or "").strip()

    registry = load_registry()
    dev = registry["devices"].get(dev_id, {})

    dev["ip"] = ip
    dev["fw"] = fw or dev.get("fw", "")
    dev["name"] = name or dev.get("name", dev_id)
    dev["board"] = board or dev.get("board", "")
    dev["last_seen"] = now_ts()

    dev.setdefault("room", dev.get("room", ""))
    dev.setdefault("pins", dev.get("pins", {}))

    registry["devices"][dev_id] = dev
    save_registry(registry)
    return jsonify({"ok": True})


@app.get("/api/devices")
def api_devices():
    registry = load_registry()
    ts = now_ts()

    out = []
    for dev_id, dev in registry["devices"].items():
        last_seen = int(dev.get("last_seen") or 0)
        out.append({
            "id": dev_id,
            "name": dev.get("name", dev_id),
            "room": dev.get("room", ""),
            "ip": dev.get("ip", ""),
            "fw": dev.get("fw", ""),
            "last_seen": last_seen,
            "online": (ts - last_seen) <= ONLINE_SECS
        })

    out.sort(key=lambda x: (not x["online"], (x["name"] or "").lower()))
    return jsonify({"devices": out})


@app.get("/api/device/<dev_id>")
def api_get_device(dev_id):
    registry = load_registry()
    dev = registry["devices"].get(dev_id)
    if not dev:
        return jsonify({"ok": False, "error": "not found"}), 404
    return jsonify({"ok": True, "id": dev_id, "device": dev})


@app.post("/api/device/<dev_id>")
def api_update_device(dev_id):
    data = request.get_json(force=True, silent=True) or {}
    registry = load_registry()

    dev = registry["devices"].get(dev_id) or {
        "name": dev_id,
        "room": "",
        "pins": {},
        "ip": "",
        "fw": "",
        "board": "",
        "last_seen": 0
    }

    if "name" in data:
        dev["name"] = str(data["name"])
    if "room" in data:
        dev["room"] = str(data["room"])
    if "pins" in data and isinstance(data["pins"], dict):
        dev["pins"] = data["pins"]

    registry["devices"][dev_id] = dev
    save_registry(registry)
    return jsonify({"ok": True})


# ----------------------------
# API - device communication
# ----------------------------
@app.get("/api/device/<dev_id>/info")
def api_device_info(dev_id):
    registry = load_registry()
    dev = registry["devices"].get(dev_id)
    if not dev:
        return jsonify({"ok": False, "error": "not found"}), 404

    base = device_base_url(dev.get("ip", ""))
    if not base:
        return jsonify({"ok": False, "error": "device has no ip"}), 400

    try:
        r = requests.get(f"{base}/info", timeout=HTTP_TIMEOUT)
        return jsonify({"ok": True, "info": r.json()})
    except Exception as e:
        return jsonify({"ok": False, "error": f"info request failed: {e}"}), 502


@app.get("/api/device/<dev_id>/state")
def api_device_state(dev_id):
    registry = load_registry()
    dev = registry["devices"].get(dev_id)
    if not dev:
        return jsonify({"ok": False, "error": "not found"}), 404

    base = device_base_url(dev.get("ip", ""))
    if not base:
        return jsonify({"ok": False, "error": "device has no ip"}), 400

    try:
        r = requests.get(f"{base}/state", timeout=HTTP_TIMEOUT)
        return jsonify({"ok": True, "state": r.json()})
    except Exception as e:
        return jsonify({"ok": False, "error": f"state request failed: {e}"}), 502


@app.post("/api/device/<dev_id>/set")
def api_device_set(dev_id):
    body = request.get_json(force=True, silent=True) or {}
    gpio = body.get("gpio")
    value = body.get("value")

    if gpio is None or value is None:
        return jsonify({"ok": False, "error": "missing gpio/value"}), 400

    registry = load_registry()
    dev = registry["devices"].get(dev_id)
    if not dev:
        return jsonify({"ok": False, "error": "not found"}), 404

    base = device_base_url(dev.get("ip", ""))
    if not base:
        return jsonify({"ok": False, "error": "device has no ip"}), 400

    try:
        r = requests.post(f"{base}/set", json={"gpio": gpio, "value": value}, timeout=HTTP_TIMEOUT)
        return jsonify({"ok": True, "device_response": r.json()})
    except Exception as e:
        return jsonify({"ok": False, "error": f"set request failed: {e}"}), 502


if __name__ == "__main__":
    # potřebuje: pip install flask requests
    app.run(host="0.0.0.0", port=8080, debug=True)