# Raspberry Pi automation
Copy `pi_automation.py` (and `neurovault.service`) to `/home/pi/neurovault/`.
Wiring (BCM): HC-SR04 TRIG=23 ECHO=24 | fan relay=17 | buzzer=27 | status LED=22 | DS18B20 on 1-Wire (GPIO4, enable with `raspi-config`).
```
pip install gpiozero requests
python3 pi_automation.py            # simulates sensors when no GPIO is present
```
To ask the server for a fault risk, set `API = "http://<server>:8000/lab/api/predict"` in the script.
Boot start: `sudo cp neurovault.service /etc/systemd/system/ && sudo systemctl enable --now neurovault`.
`pi_log.csv` has the same style of columns as the telemetry table and can be appended to it in Power BI (see `../powerbi/measures.dax`).
