#!/usr/bin/env python3
"""
============================================================================
DBL GANDHISAGAR WebSCADA - 37 OHT MQTT Telemetry Publisher (Python Version)
============================================================================

Ye Python script MQTT broker pe 4 sensors ka telemetry data bhejti hai:
 1. Level (%)      - level_pct
 2. Chlorine (mg/L) - chlorine_mg_l
 3. Flow (m3/h)     - flow_m3h
 4. Totalizer (m3)  - totalizer_m3

Requirements:
   pip install paho-mqtt

Usage:
   python scripts/publish_oht_telemetry.py             (All 37 OHTs continuous)
   python scripts/publish_oht_telemetry.py --once      (Single-shot test)
   python scripts/publish_oht_telemetry.py --oht OHT-01 (Single OHT)
   python scripts/publish_oht_telemetry.py --interval 2 (Every 2 seconds)
============================================================================
"""

import os
import sys
import time
import math
import json
import random
import argparse
from datetime import datetime, timezone

try:
    import paho.mqtt.client as mqtt
except ImportError:
    print("Error: 'paho-mqtt' library not found. Install it via: pip install paho-mqtt")
    sys.exit(1)

# ============================================================================
# 1. BROKER DETAILS (Configured via environment variables; zero hardcoded secrets)
# ============================================================================
BROKER_HOST = os.environ.get("MQTT_HOST", "127.0.0.1")
BROKER_PORT = int(os.environ.get("MQTT_PORT", "1883"))
BROKER_USER = os.environ.get("MQTT_USERNAME") or None
BROKER_PASS = os.environ.get("MQTT_PASSWORD") or None
USE_TLS = os.environ.get("MQTT_TLS", "").lower() in ("1", "true", "yes")

# ============================================================================
# 2. LIVE TOPIC MAPPING FOR EACH OHT
# (Aap jab bhi live topic dein, yahan OHT-01 se OHT-37 tak topic replace kar sakte hain)
# ============================================================================
OHT_TOPIC_MAP = {
    "OHT-01": "dbl/gandhisagar/oht/v1/OHT-01/telemetry",
    "OHT-02": "dbl/gandhisagar/oht/v1/OHT-02/telemetry",
    "OHT-03": "dbl/gandhisagar/oht/v1/OHT-03/telemetry",
    "OHT-04": "dbl/gandhisagar/oht/v1/OHT-04/telemetry",
    "OHT-05": "dbl/gandhisagar/oht/v1/OHT-05/telemetry",
    "OHT-06": "dbl/gandhisagar/oht/v1/OHT-06/telemetry",
    "OHT-07": "dbl/gandhisagar/oht/v1/OHT-07/telemetry",
    "OHT-08": "dbl/gandhisagar/oht/v1/OHT-08/telemetry",
    "OHT-09": "dbl/gandhisagar/oht/v1/OHT-09/telemetry",
    "OHT-10": "dbl/gandhisagar/oht/v1/OHT-10/telemetry",
    "OHT-11": "dbl/gandhisagar/oht/v1/OHT-11/telemetry",
    "OHT-12": "dbl/gandhisagar/oht/v1/OHT-12/telemetry",
    "OHT-13": "dbl/gandhisagar/oht/v1/OHT-13/telemetry",
    "OHT-14": "dbl/gandhisagar/oht/v1/OHT-14/telemetry",
    "OHT-15": "dbl/gandhisagar/oht/v1/OHT-15/telemetry",
    "OHT-16": "dbl/gandhisagar/oht/v1/OHT-16/telemetry",
    "OHT-17": "dbl/gandhisagar/oht/v1/OHT-17/telemetry",
    "OHT-18": "dbl/gandhisagar/oht/v1/OHT-18/telemetry",
    "OHT-19": "dbl/gandhisagar/oht/v1/OHT-19/telemetry",
    "OHT-20": "dbl/gandhisagar/oht/v1/OHT-20/telemetry",
    "OHT-21": "dbl/gandhisagar/oht/v1/OHT-21/telemetry",
    "OHT-22": "dbl/gandhisagar/oht/v1/OHT-22/telemetry",
    "OHT-23": "dbl/gandhisagar/oht/v1/OHT-23/telemetry",
    "OHT-24": "dbl/gandhisagar/oht/v1/OHT-24/telemetry",
    "OHT-25": "dbl/gandhisagar/oht/v1/OHT-25/telemetry",
    "OHT-26": "dbl/gandhisagar/oht/v1/OHT-26/telemetry",
    "OHT-27": "dbl/gandhisagar/oht/v1/OHT-27/telemetry",
    "OHT-28": "dbl/gandhisagar/oht/v1/OHT-28/telemetry",
    "OHT-29": "dbl/gandhisagar/oht/v1/OHT-29/telemetry",
    "OHT-30": "dbl/gandhisagar/oht/v1/OHT-30/telemetry",
    "OHT-31": "dbl/gandhisagar/oht/v1/OHT-31/telemetry",
    "OHT-32": "dbl/gandhisagar/oht/v1/OHT-32/telemetry",
    "OHT-33": "dbl/gandhisagar/oht/v1/OHT-33/telemetry",
    "OHT-34": "dbl/gandhisagar/oht/v1/OHT-34/telemetry",
    "OHT-35": "dbl/gandhisagar/oht/v1/OHT-35/telemetry",
    "OHT-36": "dbl/gandhisagar/oht/v1/OHT-36/telemetry",
    "OHT-37": "dbl/gandhisagar/oht/v1/OHT-37/telemetry",
}

# OHTs without an installed flow meter / totalizer (OHMBR-01 Besala, OHT N03 Besla)
NO_FLOW_OHTS = {"OHT-03", "OHT-15"}

# 4 SENSORS BASELINES
SENSOR_BASELINES = {
    "OHT-01": {"level": 82.0, "chlorine": 0.45, "flow": 25.8, "totalizer": 25400.0},
    "OHT-02": {"level": 75.0, "chlorine": 0.42, "flow": 20.0, "totalizer": 19850.0},
    "OHT-03": {"level": 68.0, "chlorine": 0.40, "flow": None, "totalizer": None},
    "OHT-04": {"level": 91.0, "chlorine": 0.48, "flow": 24.2, "totalizer": 31200.0},
    "OHT-05": {"level": 57.0, "chlorine": 0.38, "flow": 12.9, "totalizer": 14100.0},
    "OHT-06": {"level": 73.0, "chlorine": 0.44, "flow": 20.8, "totalizer": 22600.0},
    "OHT-07": {"level": 64.0, "chlorine": 0.41, "flow": 15.8, "totalizer": 18350.0},
    "OHT-08": {"level": 88.0, "chlorine": 0.46, "flow": 25.4, "totalizer": 28900.0},
    "OHT-09": {"level": 79.0, "chlorine": 0.43, "flow": 22.5, "totalizer": 24150.0},
    "OHT-10": {"level": 61.0, "chlorine": 0.39, "flow": 15.0, "totalizer": 15700.0},
    "OHT-11": {"level": 84.0, "chlorine": 0.47, "flow": 24.6, "totalizer": 27800.0},
    "OHT-12": {"level": 70.0, "chlorine": 0.42, "flow": 18.3, "totalizer": 21300.0},
    "OHT-13": {"level": 66.0, "chlorine": 0.41, "flow": 16.4, "totalizer": 17200.0},
    "OHT-14": {"level": 77.0, "chlorine": 0.43, "flow": 21.2, "totalizer": 23100.0},
    "OHT-15": {"level": 59.0, "chlorine": 0.39, "flow": None, "totalizer": None},
    "OHT-16": {"level": 81.0, "chlorine": 0.45, "flow": 23.1, "totalizer": 26450.0},
    "OHT-17": {"level": 63.0, "chlorine": 0.40, "flow": 14.8, "totalizer": 16900.0},
    "OHT-18": {"level": 74.0, "chlorine": 0.44, "flow": 19.6, "totalizer": 20750.0},
    "OHT-19": {"level": 78.0, "chlorine": 0.43, "flow": 21.5, "totalizer": 22400.0},
    "OHT-20": {"level": 71.0, "chlorine": 0.42, "flow": 18.8, "totalizer": 19200.0},
    "OHT-21": {"level": 74.0, "chlorine": 0.41, "flow": 22.0, "totalizer": 20400.0},
    "OHT-22": {"level": 67.0, "chlorine": 0.40, "flow": 17.2, "totalizer": 18100.0},
    "OHT-23": {"level": 80.0, "chlorine": 0.44, "flow": 23.4, "totalizer": 23800.0},
    "OHT-24": {"level": 76.0, "chlorine": 0.42, "flow": 23.7, "totalizer": 21500.0},
    "OHT-25": {"level": 69.0, "chlorine": 0.43, "flow": 20.5, "totalizer": 19600.0},
    "OHT-26": {"level": 72.0, "chlorine": 0.41, "flow": 14.2, "totalizer": 13200.0},
    "OHT-27": {"level": 64.0, "chlorine": 0.39, "flow": 15.0, "totalizer": 11800.0},
    "OHT-28": {"level": 60.0, "chlorine": 0.38, "flow": 14.0, "totalizer": 10900.0},
    "OHT-29": {"level": 62.0, "chlorine": 0.40, "flow": 15.0, "totalizer": 10400.0},
    "OHT-30": {"level": 65.0, "chlorine": 0.41, "flow": 16.0, "totalizer": 9800.0},
    "OHT-31": {"level": 63.0, "chlorine": 0.40, "flow": 12.0, "totalizer": 8500.0},
    "OHT-32": {"level": 61.0, "chlorine": 0.39, "flow": 18.0, "totalizer": 7200.0},
    "OHT-33": {"level": 67.0, "chlorine": 0.41, "flow": 15.0, "totalizer": 6400.0},
    "OHT-34": {"level": 64.0, "chlorine": 0.40, "flow": 14.0, "totalizer": 5800.0},
    "OHT-35": {"level": 62.0, "chlorine": 0.40, "flow": 15.4, "totalizer": 5200.0},
    "OHT-36": {"level": 60.0, "chlorine": 0.39, "flow": 12.3, "totalizer": 4600.0},
    "OHT-37": {"level": 58.0, "chlorine": 0.42, "flow": 14.0, "totalizer": 4100.0},
}


def main():
    parser = argparse.ArgumentParser(description="MQTT 4-Sensor Publisher for DBL OHT SCADA")
    parser.add_argument("--once", action="store_true", help="Publish once and exit")
    parser.add_argument("--oht", type=str, default=None, help="Target specific OHT (e.g. OHT-01)")
    parser.add_argument("--interval", type=float, default=3.0, help="Interval in seconds (default: 3.0)")
    parser.add_argument("--format", type=str, choices=["SCADA_STANDARD", "FLAT"], default="SCADA_STANDARD", help="Payload format")
    args = parser.parse_args()

    if args.interval < 0.5:
        print("Error: --interval must be >= 0.5 seconds")
        sys.exit(1)

    if args.oht and args.oht.upper() not in OHT_TOPIC_MAP:
        print(f"Error: invalid --oht '{args.oht}'. Expected OHT-01 through OHT-37.")
        sys.exit(1)

    active_ohts = [args.oht.upper()] if args.oht else list(OHT_TOPIC_MAP.keys())
    boot_id = f"py-rtu-{int(time.time())}"
    client_id = f"py-dbl-pub-{random.randint(1000, 9999)}"

    scheme = "mqtts" if USE_TLS else "mqtt"
    print("=" * 70)
    print(" DBL GANDHISAGAR WebSCADA - Python MQTT Publisher")
    print("=" * 70)
    print(f" Broker URL : {scheme}://{BROKER_HOST}:{BROKER_PORT}")
    print(f" Auth       : {'configured' if BROKER_USER else 'anonymous'}")
    print(f" Client ID  : {client_id}")
    print(f" Target OHTs: {', '.join(active_ohts)}")
    print(f" Interval   : {args.interval}s")
    print(f" Format     : {args.format}")
    print("=" * 70 + "\n")

    # Initialize MQTT client (supports paho-mqtt v1 and v2)
    try:
        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=client_id)
    except AttributeError:
        client = mqtt.Client(client_id=client_id)

    if USE_TLS:
        client.tls_set()

    if BROKER_USER and BROKER_PASS:
        client.username_pw_set(BROKER_USER, BROKER_PASS)

    print(f"Connecting to {BROKER_HOST}...")
    client.connect(BROKER_HOST, BROKER_PORT, keepalive=60)
    client.loop_start()

    seq = 1
    live_states = {
        oht: dict(SENSOR_BASELINES.get(oht, {"level": 70.0, "chlorine": 0.45, "flow": 20.0, "totalizer": 20000.0}))
        for oht in active_ohts
    }

    try:
        while True:
            now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
            now_local = datetime.now().strftime("%H:%M:%S")
            print(f"\n--- [Batch Seq #{seq} | {now_local} Local ({now_iso})] ---")

            for idx, oht_id in enumerate(active_ohts):
                topic = OHT_TOPIC_MAP.get(oht_id)
                if not topic:
                    continue

                state = live_states[oht_id]
                has_flow_meter = oht_id not in NO_FLOW_OHTS
                base = SENSOR_BASELINES.get(oht_id, {"level": 70.0, "flow": 20.0, "chlorine": 0.45})
                delta_sine = math.sin((seq + idx * 3) * 0.1) * 0.2

                # Micro fluctuations
                state["level"] = round(max(5.0, min(99.5, base["level"] + delta_sine * 1.5)), 1)
                state["chlorine"] = round(max(0.1, min(2.0, base["chlorine"] + delta_sine * 0.05)), 3)
                if has_flow_meter and base["flow"] is not None:
                    state["flow"] = round(max(0.0, base["flow"] + delta_sine * 1.2), 1)
                    state["totalizer"] = round(state["totalizer"] + (state["flow"] / 3600.0) * args.interval, 2)
                else:
                    state["flow"] = None
                    state["totalizer"] = None

                if args.format == "SCADA_STANDARD":
                    metrics = {
                        "level_pct": state["level"],
                        "chlorine_mg_l": state["chlorine"],
                    }
                    quality = {
                        "level_pct": "good",
                        "chlorine_mg_l": "good",
                        "flow_m3h": "good" if has_flow_meter else "missing",
                        "totalizer_m3": "good" if has_flow_meter else "missing",
                    }
                    if has_flow_meter:
                        metrics["flow_m3h"] = state["flow"]
                        metrics["totalizer_m3"] = state["totalizer"]
                    payload = {
                        "schema_version": 1,
                        "device_id": oht_id,
                        "boot_id": boot_id,
                        "seq": seq,
                        "ts": now_iso,
                        "metrics": metrics,
                        "quality": quality,
                    }
                else:
                    payload = {
                        "device_id": oht_id,
                        "level": state["level"],
                        "chlorine": state["chlorine"],
                        "timestamp": now_iso,
                        "seq": seq,
                    }
                    if has_flow_meter:
                        payload["flow"] = state["flow"]
                        payload["totalizer"] = state["totalizer"]

                payload_str = json.dumps(payload)
                info = client.publish(topic, payload_str, qos=1)
                info.wait_for_publish(timeout=2.0)

                flow_summary = (
                    f" | Flow: {state['flow']} m3/h | Total: {state['totalizer']} m3"
                    if has_flow_meter
                    else " | Flow/Total: N/A (no meter)"
                )
                print(
                    f" ✔️ [{oht_id}] -> Topic: \"{topic}\" | Level: {state['level']}% | "
                    f"Chlorine: {state['chlorine']} mg/L{flow_summary}"
                )

            seq += 1

            if args.once:
                print("\nSingle shot publish complete.")
                break

            time.sleep(args.interval)

    except KeyboardInterrupt:
        print("\nStopping publisher gracefully...")
    finally:
        client.loop_stop()
        client.disconnect()
        print("Disconnected from MQTT broker.")


if __name__ == "__main__":
    main()
