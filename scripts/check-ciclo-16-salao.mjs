// Ciclo 16, Salão em cena (acima de 960 px): painel, locais e personagem nunca se sobrepõem.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
const port = "4763",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-16-salao";
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", port, "--strictPort"],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
const sizes = [
  [961, 600], [961, 768], [1024, 600], [1024, 1366], [1100, 700], [1200, 600], [1201, 600],
  [1280, 720], [1366, 600], [1366, 768], [1440, 900], [1920, 1080], [2560, 1080],
];
// 120 caracteres é o limite do título de um contrato.
const longTitle = "A longa travessia das montanhas geladas e o segredo guardado pelos anciãos da fortaleza esquecida de Thal’Maren ao norte!".slice(0, 120);
const failures = [];
let browser;
try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* subindo */ }
    if (i > 100) throw Error("O servidor não subiu");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH });
  for (const [scenario, long] of [["prod", false], ["prod", true], ["r2_no_character", false], ["r2_no_credits", false]]) {
    const page = await browser.newPage();
    await page.goto(base + "/?mock=" + scenario);
    await page.locator(".ln-next-table .ln-primary-link").waitFor();
    await page.locator(".ln-place-market small").waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (long)
      await page.evaluate((title) => {
        document.querySelector(".ln-next-table h2").textContent = title;
        document.querySelector(".ln-place-market small").textContent = "Sua bolsa: 1.234.567 PO";
        document.querySelector(".ln-place-characters small").textContent = "Caetana das Colinas de Pedra Negra · Nível 20";
      }, longTitle);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const found = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll(".ln-next-table, .ln-emblem, .ln-place-plaque, .ln-character-pill")].map((e) => {
          const place = e.closest(".ln-place");
          return { name: place ? place.querySelector("strong").textContent : e.classList[0], r: e.getBoundingClientRect() };
        });
        const out = [];
        for (const [i, a] of boxes.entries()) {
          if (a.r.left < 0 || a.r.right > innerWidth) out.push(a.name + " sai da tela");
          for (const b of boxes.slice(i + 1))
            if (a.name !== b.name && a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom)
              out.push(a.name + " sobre " + b.name);
        }
        if (document.documentElement.scrollWidth > innerWidth) out.push("rolagem horizontal");
        return [...new Set(out)];
      });
      const name = `${scenario}${long ? " título longo" : ""} ${width}x${height}`;
      if (found.length) failures.push(name + ": " + found.join("; "));
      if ([961, 1366].includes(width) && height === 600)
        await page.screenshot({ path: `${dir}/${scenario}${long ? "-longo" : ""}-${width}.png` });
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
console.log(failures.length ? "FALHA\n" + failures.join("\n") : "OK    Salão sem sobreposição em " + sizes.length + " tamanhos");
process.exitCode = failures.length ? 1 : 0;
