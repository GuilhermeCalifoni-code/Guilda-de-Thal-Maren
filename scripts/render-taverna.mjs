// Gera uma amostra da música da taverna (OfflineAudioContext no Chromium) em WAV.
// Uso: node scripts/render-taverna.mjs [saida.wav] [segundos] [semente]
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const out = process.argv[2] || "taverna-amostra.wav",
  seconds = Number(process.argv[3] || 20),
  seed = Number(process.argv[4] || 2412);
const port = "4787",
  base = "http://127.0.0.1:" + port;
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", port, "--strictPort"],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  const page = await browser.newPage();
  await page.goto(base + "/?mock=login");
  const result = await page.evaluate(
    async ([seconds, seed]) => {
      const mod = await import("/src/lib/tavernAudio.ts");
      const rate = 44100;
      const ctx = new OfflineAudioContext(2, rate * seconds, rate);
      const buffer = await mod.renderSample(ctx, seed, { ...mod.DEFAULT_SETTINGS, volume: 1 });
      const pack = (data) => {
        const bytes = new Uint8Array(data.buffer.slice(0));
        let s = "";
        for (let i = 0; i < bytes.length; i += 0x8000)
          s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(s);
      };
      return { rate, left: pack(buffer.getChannelData(0)), right: pack(buffer.getChannelData(1)) };
    },
    [seconds, seed],
  );
  const decode = (b64) => {
    const buf = Buffer.from(b64, "base64");
    return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  };
  const L = decode(result.left),
    R = decode(result.right);
  let peak = 0,
    sum = 0;
  for (let i = 0; i < L.length; i++) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    sum += L[i] * L[i] + R[i] * R[i];
  }
  const rms = Math.sqrt(sum / (2 * L.length));
  const wav = Buffer.alloc(44 + L.length * 4);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + L.length * 4, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(result.rate, 24);
  wav.writeUInt32LE(result.rate * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(L.length * 4, 40);
  for (let i = 0; i < L.length; i++) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  writeFileSync(out, wav);
  const db = (x) => (20 * Math.log10(x || 1e-9)).toFixed(1);
  console.log(`${out}: ${seconds}s, pico ${db(peak)} dBFS, RMS ${db(rms)} dBFS`);
  if (peak >= Math.pow(10, -1 / 20)) {
    console.log("FALHA pico acima de -1 dBFS");
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  server.kill();
}
