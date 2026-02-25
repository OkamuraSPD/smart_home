from flask import Flask, request, jsonify
import threading
import time
import random
import requests

SERVER_BASE = "http://127.0.0.1:8080"
DEVICE_PORT = 9200

DEVICE_ID = "VESP32_A1B2C4"
DEVICE_NAME = "Virtual-ESP32-C3"
FW_VERSION = "v0.1"
BOARD = "virtual-esp32-C3"

HEARTBEAT_SECS = 5

app = Flask(__name__)

pins = {
    26: {"mode": "output", "value": 0},
    2:  {"mode": "output", "value": 0},
    34: {"mode": "input",  "value": 0},
    35: {"mode": "input",  "value": 0},
}

def advertised_ip():
    return f"127.0.0.1:{DEVICE_PORT}"

def send_hello_loop():
    while True:
        payload = {
            "id": DEVICE_ID,
            "name": DEVICE_NAME,
            "fw": FW_VERSION,
            "board": BOARD,
            "ip": advertised_ip()
        }
        try:
            requests.post(f"{SERVER_BASE}/api/hello", json=payload, timeout=2)
        except Exception:
            pass
        time.sleep(HEARTBEAT_SECS)

def simulate_inputs_loop():
    last_toggle = time.time()
    while True:
        if time.time() - last_toggle > random.randint(4, 10):
            pins[34]["value"] = 0 if pins[34]["value"] else 1
            last_toggle = time.time()

        pins[35]["value"] = 1 if random.random() > 0.7 else 0
        time.sleep(0.5)

@app.get("/info")
def info():
    return jsonify({
        "id": DEVICE_ID,
        "name": DEVICE_NAME,
        "fw": FW_VERSION,
        "board": BOARD,
        "pins": {str(g): {"mode": p["mode"]} for g, p in pins.items()}
    })

@app.get("/state")
def state():
    return jsonify({
        "id": DEVICE_ID,
        "ts": int(time.time()),
        "pins": {str(g): p["value"] for g, p in pins.items()}
    })

@app.post("/set")
def set_pin():
    data = request.get_json(force=True, silent=True) or {}
    gpio = data.get("gpio")
    value = data.get("value")

    if gpio is None or value is None:
        return jsonify({"ok": False, "error": "missing gpio/value"}), 400

    try:
        gpio = int(gpio)
        value = 1 if int(value) else 0
    except ValueError:
        return jsonify({"ok": False, "error": "gpio/value must be int"}), 400

    if gpio not in pins:
        return jsonify({"ok": False, "error": "unknown gpio"}), 404
    if pins[gpio]["mode"] != "output":
        return jsonify({"ok": False, "error": "gpio is not output"}), 400

    pins[gpio]["value"] = value
    return jsonify({"ok": True, "gpio": gpio, "value": value})

if __name__ == "__main__":
    # potřebuje: pip install flask requests
    threading.Thread(target=send_hello_loop, daemon=True).start()
    threading.Thread(target=simulate_inputs_loop, daemon=True).start()
    app.run(host="0.0.0.0", port=DEVICE_PORT, debug=False)