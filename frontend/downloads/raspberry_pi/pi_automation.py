"""Raspberry Pi automation: sensors -> rule engine -> actuators -> CSV log (+ optional API risk call).
Wiring (BCM): HC-SR04 TRIG=23 ECHO=24 | fan relay=17 | buzzer=27 | status LED=22 | DS18B20 temperature on 1-Wire (GPIO4).
Runs in simulation on any computer without GPIO.  pip install gpiozero requests"""
import csv, glob, random, time, pathlib
try:
    from gpiozero import DistanceSensor, OutputDevice, Buzzer, LED
    HW = True; dist = DistanceSensor(echo=24, trigger=23, max_distance=2); fan = OutputDevice(17); buz = Buzzer(27); led = LED(22)
except Exception:
    HW = False
LOG = pathlib.Path(__file__).with_name("pi_log.csv"); API = None  # e.g. "http://localhost:8000/predict"
def read_temp():
    f = glob.glob("/sys/bus/w1/devices/28-*/w1_slave")
    if f: return int(open(f[0]).read().split("t=")[-1]) / 1000
    return 48 + random.gauss(0, 6)
def read_dist(): return dist.distance * 100 if HW else random.uniform(8, 120)
RULES = [("overheat: fan ON", lambda s: s["temp_c"] > 60, "fan"), ("obstacle: stop + buzz", lambda s: s["distance_cm"] < 20, "stop"),
         ("fan OFF when cool", lambda s: s["temp_c"] < 52, "fan_off")]
def act(name):
    print("  ->", name)
    if HW:
        {"fan": fan.on, "fan_off": fan.off, "stop": buz.beep}.get(name, lambda: None)()
def main(period=2):
    new = not LOG.exists()
    with open(LOG, "a", newline="") as fh:
        w = csv.writer(fh); new and w.writerow(["timestamp", "temp_c", "distance_cm", "rule"])
        while True:
            s = {"temp_c": round(read_temp(), 1), "distance_cm": round(read_dist(), 1)}; fired = [n for n, c, a in RULES if c(s) and not act(a)]
            if API:
                import requests; p = requests.post(API, json={"temp_c": s["temp_c"], "vibration_g": 1.0}, timeout=3).json(); print("  risk", p)
            w.writerow([time.strftime("%Y-%m-%d %H:%M:%S"), s["temp_c"], s["distance_cm"], ";".join(fired)]); fh.flush(); print(s, fired); time.sleep(period)
if __name__ == "__main__": main()
