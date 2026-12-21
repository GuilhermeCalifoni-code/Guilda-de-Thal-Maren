import { expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

// Every registered route pattern, plus the unauthenticated login and GM table mode.
const routes = [
  ["/", "r2", ".ln-hall"],
  ["/mensagens", "r2", ".ln-r3-message"],
  ["/contratos", "r2", ".ln-contract-card"],
  ["/contratos/mock-mission-2", "r2", ".ln-contract-detail"],
  ["/personagens", "r2", ".ln-character-layout"],
  ["/personagens/mock-char-2", "r2", ".ln-character-layout"],
  ["/personagens/mock-char-1/editar", "r2", ".ln-sheet-editor"],
  ["/mercado", "r2", ".ln-r3-item"],
  ["/biblioteca", "r2", ".ln-r3-lore-list"],
  ["/biblioteca/mock-lore-1", "r2", ".ln-r3-record"],
  ["/boatos", "r2", ".ln-r3-rumor"],
  ["/cronicas", "r2", ".ln-r3-chronicle-card"],
  ["/mestres", "gm", ".portal-banner"],
  ["/admin", "admin", ".portal-banner"],
  ["/acessos", "super_admin", ".account-page"],
  ["/mesa/mock-mission-1", "r2", ".vtt-grid"],
  ["/mesa/mock-mission-1?modo=gm", "gm", ".vtt-grid"],
  ["/", "login", ".ln-login"],
];

export async function assertViewport(page, description) {
  const result = await page.evaluate(() => {
    const width = window.innerWidth;
    const overflow = [];
    const internal = {};
    // Only these deliberately horizontally scrollable regions may contain
    // off-screen children. A clipped root/layout/card is NEVER an exception.
    const allowedScrollers = ".ln-ui-tabs,.ln-finish-chips,.table-scroll,.vtt-map-scroll";
    for (const el of document.querySelectorAll("body *")) {
      if (
        !el.getClientRects().length ||
        getComputedStyle(el).visibility === "hidden"
      )
        continue;
      const rect = el.getBoundingClientRect();
      if (rect.right <= width) continue;
      const scroller = el.parentElement?.closest(allowedScrollers);
      const scrollRect = scroller?.getBoundingClientRect();
      if (
        scroller &&
        scrollRect &&
        scrollRect.left >= 0 &&
        scrollRect.right <= width &&
        /^(auto|scroll)$/.test(getComputedStyle(scroller).overflowX) &&
        scroller.scrollWidth > scroller.clientWidth
      ) {
        const key = Array.from(scroller.classList).find((name) =>
          ["ln-ui-tabs", "ln-finish-chips", "table-scroll", "vtt-map-scroll"].includes(name),
        );
        internal[key] = (internal[key] || 0) + 1;
        continue;
      }
      overflow.push({
        tag: el.tagName,
        class: el.getAttribute("class") || "",
        right: rect.right,
        width: rect.width,
      });
    }
    return {
      width,
      scrollWidth: document.documentElement.scrollWidth,
      overflow,
      internal,
    };
  });
  if (result.scrollWidth > result.width || result.overflow.length) {
    throw Error(description + ": " + JSON.stringify(result));
  }
  return result;
}

export async function checkRound2Widths(browser, base) {
  const shots = "shots/rodada-2/correcoes";
  await mkdir(shots, { recursive: true });
  const errors = [];
  for (const width of [360, 390, 430]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    let count = 0;
    try {
      for (const [path, scenario, ready] of routes) {
        const url =
          path + (path.includes("?") ? "&" : "?") + "mock=" + scenario;
        await page.goto(base + url);
        await expect(page.locator(ready).first()).toBeVisible();
        await page.locator(".portal-loading").waitFor({ state: "hidden" });
        await page.evaluate(() => document.fonts.ready);
        const result = await assertViewport(page, width + "px " + url);
        count++;
        console.log(
          "Largura",
          width,
          url,
          "OK; right fora da tela: 0; scrollers internos:",
          JSON.stringify(result.internal),
        );
        // Prove the allowlisted internal areas are genuine, usable scrollers.
        if (Object.keys(result.internal).length) {
          for (const className of Object.keys(result.internal)) {
            const reachedEnd = await page
              .locator("." + className)
              .evaluateAll((elements) =>
                elements.every((element) => {
                  if (element.scrollWidth <= element.clientWidth) return true;
                  const before = element.scrollLeft;
                  element.scrollTo({
                    left: element.scrollWidth,
                    behavior: "instant",
                  });
                  const reached =
                    Math.abs(
                      element.scrollLeft -
                        (element.scrollWidth - element.clientWidth),
                    ) <= 1;
                  element.scrollTo({ left: before, behavior: "instant" });
                  return reached;
                }),
              );
            if (!reachedEnd)
              throw Error("Área interna sem rolagem utilizável: " + className);
          }
          await assertViewport(
            page,
            width + "px após verificar rolagem interna",
          );
        }
        if (path === "/contratos") {
          if (width === 390)
            await page.screenshot({ path: shots + "/contratos-390x844.png" });
          // The reported bug affected all these controls, not just the root.
          for (const selector of [
            ".ln-r2-pagehead",
            ".ln-contract-list-region",
            ".ln-contract-filterbar",
            ".ln-contract-card",
          ]) {
            const boxes = await page
              .locator(selector)
              .evaluateAll((els) =>
                els.map((el) => el.getBoundingClientRect().toJSON()),
              );
            if (
              boxes.some(
                (box) => box.left < 0 || box.right > width || box.width > width,
              )
            )
              throw Error("Corte no componente " + selector + " em " + width);
            console.log(
              "Geometria",
              width,
              selector,
              JSON.stringify(
                boxes.map(({ x, width, right }) => ({ x, width, right })),
              ),
            );
          }
          await page
            .getByRole("button", { name: "Filtros", exact: true })
            .click();
          await assertViewport(page, width + "px filtros abertos");
          await page.getByRole("button", { name: "Personagem ativo" }).click();
          await assertViewport(page, width + "px personagem ativo aberto");
        }
        if (path === "/personagens") {
          const select = page.locator(".ln-roster-mobile select");
          const button = page
            .locator(".ln-roster-mobile")
            .getByRole("button", { name: "+ Novo personagem" });
          const [box, action, row] = await Promise.all([
            select.boundingBox(),
            button.boundingBox(),
            page.locator(".ln-roster-mobile").boundingBox(),
          ]);
          if (
            !box ||
            !action ||
            !row ||
            Math.abs(box.width - row.width) > 1 ||
            action.y < box.y + box.height
          )
            throw Error(
              "Seletor de personagem não está em linha própria: " + width,
            );
        }
        if (path === "/personagens/mock-char-1/editar" && width === 390) {
          await page.screenshot({
            path: shots + "/personagem-editar-390x844.png",
          });
          await page
            .getByRole("button", {
              name: "Especialização em Furtividade",
              exact: true,
            })
            .evaluate((element) =>
              element.scrollIntoView({ block: "center", behavior: "instant" }),
            );
          await page.screenshot({
            path: shots + "/especializacao-390x844.png",
          });
        }
      }
      console.log(
        "Largura",
        width + "px:",
        count + "/" + routes.length,
        "rotas/estados OK; 0 elementos fora do viewport; filtros e seletor OK",
      );
    } finally {
      await page.close();
    }
  }
  if (errors.length) throw Error(errors.join("\n"));
}
