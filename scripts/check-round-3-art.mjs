import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
const base = "http://127.0.0.1:4181";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4181",
    "--strictPort",
  ],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
const dir = "shots/rodada-3/d";
let browser;
try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  await page.goto(base + "/cronicas?mock=r3_art");
  const arts = page.locator(".ln-r3-chronicle-art");
  await expect(arts).toHaveCount(8);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const sprite = new Image();
    sprite.src = "/assets/guild-world.webp";
    await sprite.decode();
    if (sprite.naturalWidth !== 640 || sprite.naturalHeight !== 720)
      throw new Error("Unexpected sprite dimensions");
  });
  const geometry = await arts.evaluateAll((nodes) =>
    nodes.map((el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        index: Number(el.dataset.artIndex),
        x: r.x + scrollX,
        y: r.y + scrollY,
        width: r.width,
        height: r.height,
        size: style.backgroundSize.split(" ").map(parseFloat),
        position: style.backgroundPosition.split(" ").map(parseFloat),
        repeat: style.backgroundRepeat,
        topAligned:
          Math.abs(r.top - el.parentElement.getBoundingClientRect().top - 1) <
          1.1,
      };
    }),
  );
  expect(geometry.map((frame) => frame.index).sort((a, b) => a - b)).toEqual([
    0, 1, 2, 3, 4, 5, 6, 7,
  ]);
  for (const art of geometry) {
    const [w, h] = art.size,
      [x, y] = art.position;
    expect(art.width).toBe(180);
    expect(art.height).toBe(120);
    expect(art.topAligned).toBe(true);
    expect(w).toBeCloseTo((640 * 2) / 3, 2);
    expect(h).toBe(480);
    expect(x).toBeCloseTo(
      (-(art.index % 2) * 320 * 2) / 3 - ((320 * 2) / 3 - 180) / 2,
      2,
    );
    expect(y).toBe(-Math.floor(art.index / 2) * 120 || 0);
    expect(art.repeat).toBe("no-repeat");
    // The window maps back to only the intended source rectangle (25..295 within the frame).
    expect(-x * 1.5 - (art.index % 2) * 320).toBeCloseTo(25, 2);
    expect((-x + 180) * 1.5 - (art.index % 2) * 320).toBeCloseTo(295, 2);
    expect(-y * 1.5).toBeCloseTo(Math.floor(art.index / 2) * 180, 4);
    console.log(
      `art ${art.index}: 180×120, recorte central 270×180, quadro correto`,
    );
  }
  await page.screenshot({
    path: dir + "/artes-cronicas-1440.png",
    fullPage: true,
  });
  await writeFile(
    dir + "/artes-cronicas-geometria.json",
    JSON.stringify(geometry, null, 2),
  );
} finally {
  await browser?.close();
  server.kill();
}
