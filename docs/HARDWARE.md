# Hardware build (8-channel research EEG)

## Bill of materials (approx. 2026 prices)
| Item | Notes | Cost |
|---|---|---|
| OpenBCI Cyton + Daisy-free 8 ch board *or* TI ADS1299EEG-FE + ESP32 DevKit | ready-made vs DIY | $500 / $250 |
| Dry or Ag/AgCl gel electrodes, 8 + reference + bias (DRL) | Ultra Cortex headset or EEG cap with 10-20 holes | $100-400 |
| LiPo 3.7 V + 5 V boost, or 4xAAA | **battery power only** | $15 |
| USB isolator (ADuM3160) or BLE link | galvanic isolation from the PC | $20 |
| Conductive gel, abrasive prep pads, alcohol wipes | electrode impedance < 20 kOhm | $15 |

## Montage
Fp1, Fp2 (frontal, blinks, asymmetry) · C3, C4 (motor) · P3, P4 · O1, O2 (visual cortex, SSVEP). Reference: A1/A2 mastoid via SRB1. Bias (DRL): Fpz or forehead.

## Signal path
Scalp (1-100 µV) -> electrode -> ADS1299 (gain 24, 24-bit, 250 SPS, internal DRL) -> SPI -> ESP32 -> 33-byte packets -> USB serial -> `SerialSource` -> DSP.

## Bring-up checklist
1. Flash `firmware/esp32_ads1299/esp32_ads1299.ino` (Arduino IDE, ESP32 board package).
2. Set `NV_SOURCE=serial`. In the dashboard, check the scope shows ~50/60 Hz hum only, with electrodes shorted together.
3. Impedance: prepare skin, gel, wait 5 min. Bad channels show up as large peak-to-peak and are flagged.
4. Eyes-closed test: alpha (8-13 Hz) must rise at O1/O2 (Berger effect). Blink test: large frontal deflections at Fp1/Fp2.
5. Run the calibration routine for each state, 20 s each, then refit.
