/*  NeuroVault EEG front-end: ESP32 + TI ADS1299 (8 ch, 24-bit, 250 SPS) -> USB serial.
    Packet (33 bytes, OpenBCI-compatible): 0xA0, seq, 8 x int24 (big-endian), 6 aux bytes, 0xC0.
    Wiring (ESP32 DevKit -> ADS1299 board): SCK 18, MISO 19, MOSI 23, CS 5, DRDY 4, RESET 16, START 17.
    SAFETY: power the analog side from a battery only. Never connect a human to mains-powered or USB-powered
    analog circuitry without galvanic isolation (USB isolator / battery + optical or BLE link).            */
#include <SPI.h>
#define PIN_CS 5
#define PIN_DRDY 4
#define PIN_RST 16
#define PIN_START 17
SPIClass spi(VSPI);
const SPISettings cfg(2000000, MSBFIRST, SPI_MODE1);
volatile bool ready = false; uint8_t seq = 0;
void IRAM_ATTR onDrdy() { ready = true; }

void cmd(uint8_t c) { spi.beginTransaction(cfg); digitalWrite(PIN_CS, LOW); spi.transfer(c); digitalWrite(PIN_CS, HIGH); spi.endTransaction(); delayMicroseconds(10); }
void wreg(uint8_t a, uint8_t v) { spi.beginTransaction(cfg); digitalWrite(PIN_CS, LOW); spi.transfer(0x40 | a); spi.transfer(0x00); spi.transfer(v); digitalWrite(PIN_CS, HIGH); spi.endTransaction(); delayMicroseconds(10); }

void setup() {
  Serial.begin(115200);
  pinMode(PIN_CS, OUTPUT); digitalWrite(PIN_CS, HIGH);
  pinMode(PIN_DRDY, INPUT); pinMode(PIN_RST, OUTPUT); pinMode(PIN_START, OUTPUT);
  spi.begin(18, 19, 23, PIN_CS);
  digitalWrite(PIN_RST, LOW); delay(10); digitalWrite(PIN_RST, HIGH); delay(200);   // power-on reset
  cmd(0x11);                       // SDATAC: stop continuous read so registers can be written
  wreg(0x01, 0x96);                // CONFIG1: 250 SPS
  wreg(0x02, 0xC0);                // CONFIG2: internal test signal off
  wreg(0x03, 0xE0);                // CONFIG3: internal reference + bias drive enabled
  for (uint8_t ch = 0x05; ch <= 0x0C; ch++) wreg(ch, 0x60);   // CHnSET: gain 24, normal electrode input
  wreg(0x0D, 0xFF); wreg(0x0E, 0xFF);   // BIAS_SENSP / BIAS_SENSN: all channels drive the bias (DRL) electrode
  wreg(0x15, 0x20);                // MISC1: SRB1 as reference (monopolar montage vs. mastoid)
  attachInterrupt(digitalPinToInterrupt(PIN_DRDY), onDrdy, FALLING);
  digitalWrite(PIN_START, HIGH); cmd(0x10);   // START conversions, RDATAC
}

void loop() {
  if (!ready) return; ready = false;
  uint8_t f[27];
  spi.beginTransaction(cfg); digitalWrite(PIN_CS, LOW);
  for (int i = 0; i < 27; i++) f[i] = spi.transfer(0);        // 3 status bytes + 8 x 3 data bytes
  digitalWrite(PIN_CS, HIGH); spi.endTransaction();
  uint8_t p[33] = {0xA0, seq++};
  memcpy(p + 2, f + 3, 24); memset(p + 26, 0, 6); p[32] = 0xC0;
  Serial.write(p, 33);
}
