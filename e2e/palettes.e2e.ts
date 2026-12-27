import { expect, test, type Page } from "@playwright/test";
import { goToProfile, isDesktop, mockUnreadCount, openUserMenu, signIn } from "./support/access";
import { getPreferencesViaApi, setPreferencesViaApi, watchPreferences } from "./support/preferences";
import { registerViaApi } from "./support/users";
import { expectTouchTarget } from "./support/geometry";
import { computedColor, computedTokens, PALETTE_TOKENS } from "./tokens";

type Request = Parameters<typeof registerViaApi>[0];

const PALETTES = ["bosque", "marino", "arcilla", "ciruela"] as const;
const MODES = ["light", "dark"] as const;
const THEME_COLORS = {
    bosque: { light: "#F8F6F1", dark: "#121412" },
    marino: { light: "#F8F9FF", dark: "#031427" },
    arcilla: { light: "#FFF8F5", dark: "#17130F" },
    ciruela: { light: "#FBF8FF", dark: "#121319" },
} as const;

async function saved(page: Page, palette: string, mode: string) {
    await page.addInitScript(
        ([chosenPalette, chosenMode]) => {
            localStorage.setItem("zx.palette", chosenPalette);
            localStorage.setItem("zx.theme", chosenMode);
        },
        [palette, mode],
    );
}

const rootState = (page: Page) =>
    page.evaluate(() => ({
        theme: document.documentElement.getAttribute("data-theme"),
        palette: document.documentElement.getAttribute("data-palette"),
        color: document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    }));

test.describe("paletas aplicadas", () => {
    for (const palette of PALETTES) {
        for (const mode of MODES) {
            test(`${palette} en ${mode}: tokens, atributos, theme-color y fondo`, async ({ page }) => {
                await saved(page, palette, mode);
                await page.goto("/acceso");
                const expected = PALETTE_TOKENS[palette][mode];
                const read = await page.evaluate((names) => {
                    const style = getComputedStyle(document.documentElement);
                    return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name).trim()]));
                }, Object.keys(expected));
                expect(read).toEqual(computedTokens(expected));
                expect(await rootState(page)).toEqual({
                    theme: mode === "dark" ? "dark" : null,
                    palette: palette === "bosque" ? null : palette,
                    color: THEME_COLORS[palette][mode],
                });
                await expect(page.locator("body")).toHaveCSS(
                    "background-color",
                    computedColor(expected["--zx-background"] ?? ""),
                );
                expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(mode);
            });
        }
    }

    test("una paleta guardada desconocida cae en la base sin errores", async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await saved(page, "bbva", "light");
        await page.goto("/acceso");
        await expect(page.getByRole("heading", { name: "Bienvenido a Zaldeo" })).toBeVisible();
        expect(await rootState(page)).toEqual({ theme: null, palette: null, color: "#F8F6F1" });
        expect(errors).toEqual([]);
    });
});

test.describe("primer pintado", () => {
    test("con paleta y oscuro guardados y styles.css retrasado, el primer cuadro ya lleva sus colores", async ({
        page,
    }) => {
        await saved(page, "marino", "dark");
        let delayed = 0;
        await page.route(/\/styles(-\w+)?\.css/, async (route) => {
            delayed++;
            await new Promise((resolve) => setTimeout(resolve, 800));
            await route.continue();
        });
        await page.addInitScript(() => {
            new PerformanceObserver((list) => {
                if (list.getEntries().some((entry) => entry.name === "first-paint")) {
                    const root = document.documentElement;
                    Object.assign(window, {
                        __firstPaint: {
                            palette: root.getAttribute("data-palette"),
                            background: getComputedStyle(root).getPropertyValue("--zx-background").trim(),
                        },
                    });
                }
            }).observe({ type: "paint", buffered: true });
        });
        await page.goto("/acceso");
        await expect(page.getByRole("heading", { name: "Bienvenido a Zaldeo" })).toBeVisible();
        expect(delayed).toBeGreaterThan(0);
        await expect
            .poll(() => page.evaluate(() => (window as unknown as { __firstPaint?: unknown }).__firstPaint))
            .toEqual({ palette: "marino", background: computedColor("#031427") });
    });

    test("themes.css basta para los colores aunque styles.css no llegue", async ({ page }) => {
        await saved(page, "ciruela", "dark");
        await page.route(/\/styles(-\w+)?\.css/, (route) => route.abort());
        await page.goto("/acceso");
        const background = await page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue("--zx-background").trim(),
        );
        expect(background).toBe(computedColor("#121319"));
        const link = page.locator('link[href="themes.css"]');
        await expect(link).toHaveAttribute("data-beasties-skip", "");
    });
});

// Anota cada vez que la raíz recibe la clase del fundido.
async function countFades(page: Page) {
    await page.addInitScript(() => {
        const record = { count: 0, on: false };
        Object.assign(window, { __fades: record });
        new MutationObserver(() => {
            const on = document.querySelector("html.zx-theme-fade") !== null;
            if (on && !record.on) {
                record.count++;
            }
            record.on = on;
        }).observe(document, { attributes: true, attributeFilter: ["class"], subtree: true });
    });
}

const fades = (page: Page) => page.evaluate(() => (window as unknown as { __fades: { count: number } }).__fades.count);

const tokenTransitions = (page: Page) =>
    page.evaluate(() =>
        document
            .getAnimations()
            .filter(
                (animation) =>
                    animation instanceof CSSTransition &&
                    animation.transitionProperty.startsWith("--zx-") &&
                    (animation.effect as KeyframeEffect).target === document.documentElement,
            )
            .map((animation) => animation.effect?.getTiming().duration),
    );

// Detiene todas las transiciones a mitad de camino para leer colores intermedios sin depender del reloj.
const freezeHalfway = (page: Page) =>
    page.evaluate(() => {
        for (const animation of document.getAnimations()) {
            if (animation instanceof CSSTransition) {
                animation.pause();
                animation.currentTime = Number(animation.effect?.getTiming().duration) / 6;
            }
        }
    });

// Fondo de la página, texto del título, fondo de una tarjeta y color principal registrado.
const paintedColors = (page: Page) =>
    page.evaluate(() => {
        const read = (selector: string, property: string) =>
            getComputedStyle(document.querySelector(selector) ?? document.documentElement).getPropertyValue(property);
        return {
            page: read("body", "background-color"),
            text: read("main h1", "color"),
            card: read("main section", "background-color"),
            primary: read("html", "--zx-primary"),
        };
    });

const slowDown = (page: Page) => page.addStyleTag({ content: ":root { --zx-duration-slow: 20s !important; }" });

async function toProfile(page: Page, request: Request, preferences?: { theme: string }) {
    const user = await registerViaApi(request);
    if (preferences) {
        await setPreferencesViaApi(request, user, preferences);
    }
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    await goToProfile(page);
    return page.getByRole("switch", { name: "Modo oscuro" });
}

function watchErrors(page: Page): string[] {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
        if (message.type() === "error") {
            errors.push(message.text());
        }
    });
    return errors;
}

test.describe("fundido de colores", () => {
    test("no ocurre al cargar ni al aplicar las preferencias de la sesión y sí al alternar el tema", async ({
        page,
        request,
    }) => {
        await countFades(page);
        const toggle = await toProfile(page, request, { theme: "DARK" });
        await expect(toggle).toHaveAttribute("aria-checked", "true");
        expect(await fades(page)).toBe(0);
        expect(await tokenTransitions(page)).toEqual([]);
        await page.reload();
        await expect(toggle).toHaveAttribute("aria-checked", "true");
        expect(await fades(page)).toBe(0);
        expect(await tokenTransitions(page)).toEqual([]);

        await toggle.click();
        await expect(page.locator("html")).not.toHaveAttribute("data-theme");
        expect(await fades(page)).toBe(1);
        await expect(page.locator("html")).not.toHaveClass(/zx-theme-fade/);
    });

    for (const direction of ["claro a oscuro", "oscuro a claro"] as const) {
        test(`de ${direction}, fondo, texto, tarjetas y marca pasan por colores intermedios`, async ({
            page,
            request,
        }) => {
            const toDark = direction === "claro a oscuro";
            const toggle = await toProfile(page, request);
            if (!toDark) {
                await toggle.click();
                await expect(page.locator("html")).not.toHaveClass(/zx-theme-fade/);
            }
            const before = await paintedColors(page);
            await slowDown(page);
            await toggle.click();
            await expect.poll(() => tokenTransitions(page)).toContain(20_000);
            await freezeHalfway(page);
            const during = await paintedColors(page);
            await page.evaluate(() => {
                for (const animation of document.getAnimations()) {
                    animation.finish();
                }
            });
            const after = await paintedColors(page);
            for (const key of ["page", "text", "card", "primary"] as const) {
                expect(during[key], `${key} antes`).not.toBe(before[key]);
                expect(during[key], `${key} después`).not.toBe(after[key]);
            }
        });
    }

    test("entre paletas, desde otra pestaña, también pasa por colores intermedios", async ({
        page,
        context,
        request,
    }) => {
        await countFades(page);
        await toProfile(page, request);
        const other = await context.newPage();
        await other.goto("/acceso");
        await page.bringToFront();
        const before = await paintedColors(page);
        await slowDown(page);
        await other.evaluate(() => {
            localStorage.setItem("zx.palette", "arcilla");
        });
        await expect(page.locator("html")).toHaveAttribute("data-palette", "arcilla");
        await expect.poll(() => tokenTransitions(page)).toContain(20_000);
        await freezeHalfway(page);
        const during = await paintedColors(page);
        await page.evaluate(() => {
            for (const animation of document.getAnimations()) {
                animation.finish();
            }
        });
        const after = await paintedColors(page);
        expect(after.primary).toBe(computedColor("#6e2517"));
        for (const key of ["page", "text", "primary"] as const) {
            expect(during[key], `${key} antes`).not.toBe(before[key]);
            expect(during[key], `${key} después`).not.toBe(after[key]);
        }
        expect(await fades(page)).toBe(1);
    });

    test("solo transicionan las variables de la raíz, no cada elemento", async ({ page, request }) => {
        const toggle = await toProfile(page, request);
        await slowDown(page);
        await toggle.click();
        await expect.poll(() => tokenTransitions(page)).toContain(20_000);
        const elements = await page.evaluate(
            () =>
                document
                    .getAnimations()
                    .filter(
                        (animation) =>
                            animation instanceof CSSTransition &&
                            (animation.effect as KeyframeEffect).target !== document.documentElement &&
                            animation.effect?.getTiming().duration === 20_000,
                    ).length,
        );
        expect(elements).toBe(0);
    });

    test("no bloquea clics ni teclado mientras dura, y los cambios seguidos terminan en el último", async ({
        page,
        request,
    }) => {
        const errors = watchErrors(page);
        const toggle = await toProfile(page, request);
        await slowDown(page);
        await toggle.click();
        await expect.poll(() => tokenTransitions(page)).toContain(20_000);
        const reachesToggle = await toggle.evaluate((element) => {
            const box = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        });
        expect(reachesToggle).toBe(true);
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-checked", "false");
        await expect(page.locator("html")).not.toHaveAttribute("data-theme");
        for (let press = 0; press < 3; press++) {
            await page.keyboard.press("Enter");
        }
        await expect(toggle).toHaveAttribute("aria-checked", "true");
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        expect(errors).toEqual([]);
    });

    test("con movimiento reducido cambia sin fundido", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await countFades(page);
        const toggle = await toProfile(page, request);
        await toggle.click();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        expect(await fades(page)).toBe(0);
        expect(await tokenTransitions(page)).toEqual([]);
    });

    test("sin @property los colores cambian de golpe y la app sigue igual", async ({ page, request }) => {
        const errors = watchErrors(page);
        await page.route("**/themes.css", async (route) => {
            const response = await route.fetch();
            await route.fulfill({
                response,
                body: (await response.text()).replace(/@property --[\w-]+\s*\{[^}]*\}/g, ""),
            });
        });
        const toggle = await toProfile(page, request);
        await slowDown(page);
        await toggle.click();
        await expect(page.locator("body")).toHaveCSS("background-color", computedColor("#121412"), { timeout: 3000 });
        expect(await tokenTransitions(page)).toEqual([]);
        expect(
            await page.evaluate(() =>
                getComputedStyle(document.documentElement).getPropertyValue("--zx-primary").trim(),
            ),
        ).toBe("#6ee7b7");
        expect(errors).toEqual([]);
    });
});

const NAMES = {
    bosque: "Bosque y Ámbar",
    marino: "Marino y Terracota",
    arcilla: "Arcilla y Salvia",
    ciruela: "Ciruela y Turquesa",
} as const;

const card = (page: Page, palette: keyof typeof NAMES) =>
    page.getByRole("main").getByRole("radio", { name: new RegExp(`^${NAMES[palette]}`) });

const attribute = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-palette"));

const patched = (page: Page) =>
    page.waitForResponse(
        (response) => response.request().method() === "PATCH" && response.url().endsWith("/preferencias"),
    );

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function entered(page: Page, request: Request, preferences?: Record<string, string>) {
    const user = await registerViaApi(request);
    if (preferences) {
        await setPreferencesViaApi(request, user, preferences);
    }
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return user;
}

async function profile(page: Page, request: Request, preferences?: Record<string, string>) {
    const user = await entered(page, request, preferences);
    await goToProfile(page);
    await expect(page.getByRole("button", { name: "Guardar preferencias" })).toBeVisible();
    return user;
}

test.describe("elegir en el perfil", () => {
    test("aplica al instante con fundido, guarda en la cuenta y persiste al recargar y en otra sesión", async ({
        page,
        browser,
        request,
    }) => {
        await countFades(page);
        const user = await profile(page, request);
        const traffic = watchPreferences(page);
        await expect(card(page, "bosque")).toHaveAttribute("aria-checked", "true");
        const saved = patched(page);
        await card(page, "marino").click();
        await expect(card(page, "marino")).toHaveAttribute("aria-checked", "true");
        expect(await attribute(page)).toBe("marino");
        expect((await saved).status()).toBe(200);
        expect(traffic.patches()).toEqual([{ palette: "MARINO", theme: "LIGHT" }]);
        expect(await fades(page)).toBe(1);
        expect((await getPreferencesViaApi(request, user)).palette).toBe("MARINO");

        await page.reload();
        await expect(card(page, "marino")).toHaveAttribute("aria-checked", "true");
        expect(await attribute(page)).toBe("marino");
        expect(await fades(page)).toBe(0);

        const context = await browser.newContext();
        const other = await context.newPage();
        await mockUnreadCount(other, 0);
        await signIn(other, user);
        await expect.poll(() => attribute(other)).toBe("marino");
        expect(await other.evaluate(() => localStorage.getItem("zx.palette"))).toBe("marino");
        await context.close();
    });

    test("sin preferencias guardadas la paleta local viaja en el primer guardado", async ({ page, request }) => {
        await page.addInitScript(() => {
            localStorage.setItem("zx.palette", "ciruela");
        });
        const user = await profile(page, request);
        await expect(card(page, "ciruela")).toHaveAttribute("aria-checked", "true");
        const saved = patched(page);
        await page.getByRole("switch", { name: "Modo oscuro" }).click();
        await saved;
        const stored = await getPreferencesViaApi(request, user);
        expect([stored.theme, stored.palette]).toEqual(["DARK", "CIRUELA"]);
    });

    test("si el PATCH falla vuelve a la confirmada y avisa", async ({ page, request }) => {
        await profile(page, request, { palette: "ARCILLA" });
        await page.route(/\/preferencias$/, async (route) => {
            if (route.request().method() !== "PATCH") {
                await route.fallback();
                return;
            }
            await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
        });
        await card(page, "marino").click();
        await expect(
            page.getByRole("alert").filter({ hasText: "No se pudo guardar la paleta en tu cuenta." }),
        ).toBeVisible();
        await expect(card(page, "arcilla")).toHaveAttribute("aria-checked", "true");
        expect(await attribute(page)).toBe("arcilla");
        expect(await page.evaluate(() => localStorage.getItem("zx.palette"))).toBe("arcilla");
    });

    test("«Restablecer» vuelve a la base y al tema claro", async ({ page, request }) => {
        const user = await profile(page, request, { palette: "CIRUELA", theme: "DARK" });
        await expect(card(page, "ciruela")).toHaveAttribute("aria-checked", "true");
        await page.getByRole("button", { name: "Restablecer" }).click();
        await expect(card(page, "bosque")).toHaveAttribute("aria-checked", "true");
        await expect(page.locator("html")).not.toHaveAttribute("data-theme");
        expect(await attribute(page)).toBeNull();
        const stored = await getPreferencesViaApi(request, user);
        expect([stored.palette, stored.theme]).toEqual(["BOSQUE", "LIGHT"]);
    });

    test("flechas, Inicio y Fin eligen y la última elección es la que queda guardada", async ({ page, request }) => {
        const user = await profile(page, request);
        await card(page, "bosque").focus();
        for (const [key, palette] of [
            ["ArrowRight", "marino"],
            ["ArrowDown", "arcilla"],
            ["End", "ciruela"],
            ["ArrowRight", "bosque"],
            ["ArrowLeft", "ciruela"],
            ["Home", "bosque"],
            ["ArrowUp", "ciruela"],
        ] as const) {
            await page.keyboard.press(key);
            await expect(card(page, palette)).toBeFocused();
            await expect(card(page, palette)).toHaveAttribute("aria-checked", "true");
            await expect(card(page, palette)).toHaveCSS("outline-style", "solid");
        }
        await expect.poll(async () => (await getPreferencesViaApi(request, user)).palette).toBe("CIRUELA");
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Moneda")).toBeFocused();
    });

    for (const mode of MODES) {
        test(`las tarjetas calcan las medidas del mockup en ${mode}`, async ({ page, request }) => {
            await page.emulateMedia({ reducedMotion: "reduce" });
            await profile(page, request, { theme: mode === "dark" ? "DARK" : "LIGHT", palette: "MARINO" });
            const tokens = PALETTE_TOKENS.marino[mode];
            const active = card(page, "marino");
            const idle = card(page, "bosque");
            await expect(active).toHaveCSS("border-top-width", "2px");
            await expect(active).toHaveCSS("border-top-color", computedColor(tokens["--zx-primary"] ?? ""));
            await expect(idle).toHaveCSS("border-top-width", "1px");
            await expect(idle).toHaveCSS("border-top-color", computedColor(tokens["--zx-outline-variant"] ?? ""));
            await expect(idle).toHaveCSS("background-color", computedColor(tokens["--zx-surface"] ?? ""));
            for (const target of [active, idle]) {
                await expect(target).toHaveCSS("border-radius", "16px");
                await expect(target).toHaveCSS("padding", "8px");
            }
            await expect(active.locator(".zxpp-check")).toHaveCSS("width", "18px");
            await expect(active.locator(".zxpp-check")).toHaveCSS("opacity", "1");
            await expect(idle.locator(".zxpp-check")).toHaveCSS("opacity", "0");
            const dots = idle.locator(".zxpp-pair > span");
            const [first, second] = [await dots.nth(0).boundingBox(), await dots.nth(1).boundingBox()];
            expect([first?.width, first?.height]).toEqual([20, 20]);
            expect((second?.x ?? 0) - (first?.x ?? 0)).toBeCloseTo(14, 1);
            for (const palette of ["bosque", "marino", "arcilla", "ciruela"] as const) {
                await expectTouchTarget(card(page, palette));
            }
        });
    }

    test("la selección anima borde, fondo y marca, y con movimiento reducido no", async ({ page, request }) => {
        await profile(page, request);
        const marino = card(page, "marino");
        const durations = () =>
            Promise.all(
                [marino, marino.locator(".zxpp-check")].map((target) =>
                    target.evaluate((node) => [...new Set(getComputedStyle(node).transitionDuration.split(", "))]),
                ),
            );
        expect(await durations()).toEqual([["0.1s"], ["0.1s"]]);
        await page.emulateMedia({ reducedMotion: "reduce" });
        // La regla global deja las transiciones en 10 µs.
        expect((await durations()).flat().map((value) => parseFloat(value) < 0.001)).toEqual([true, true]);
    });

    test("sin desbordes de 360 a 1920 px, una columna bajo 640 y dos desde 640", async ({ page, request }) => {
        await profile(page, request);
        for (const width of [360, 412, 639, 640, 768, 1024, 1280, 1920]) {
            await page.setViewportSize({ width, height: 900 });
            await expect
                .poll(
                    async () => {
                        const [a, b] = [
                            await card(page, "bosque").boundingBox(),
                            await card(page, "marino").boundingBox(),
                        ];
                        return Math.abs((a?.y ?? 0) - (b?.y ?? 1000)) < 1 ? 2 : 1;
                    },
                    `columnas a ${String(width)}`,
                )
                .toBe(width < 640 ? 1 : 2);
            expect(await overflow(page), `desborde a ${String(width)}`).toBeLessThanOrEqual(0);
        }
    });
});

test.describe("elegir en el menú de usuario", () => {
    test.beforeEach(({ page }) => {
        test.skip(!isDesktop(page), "el menú de usuario existe desde 1024 px");
    });

    test("elige sin cerrar el menú, guarda y persiste al recargar", async ({ page, request }) => {
        await countFades(page);
        const user = await entered(page, request, { palette: "BOSQUE", theme: "LIGHT" });
        await openUserMenu(page, user);
        const panel = page.getByRole("dialog", { name: "Menú de cuenta" });
        const saved = patched(page);
        await panel.getByRole("radio", { name: NAMES.arcilla }).click();
        await expect(panel.getByTestId("palette-name")).toHaveText(NAMES.arcilla);
        await expect(panel).toBeVisible();
        expect(await attribute(page)).toBe("arcilla");
        await saved;
        expect(await fades(page)).toBe(1);
        expect((await getPreferencesViaApi(request, user)).palette).toBe("ARCILLA");
        await page.reload();
        await openUserMenu(page, user);
        await expect(panel.getByRole("radio", { name: NAMES.arcilla })).toHaveAttribute("aria-checked", "true");
    });

    for (const mode of MODES) {
        test(`la fila calca el mockup y amplía el área a 32 × 44 en ${mode}`, async ({ page, request }) => {
            await page.emulateMedia({ reducedMotion: "reduce" });
            const user = await entered(page, request, { theme: mode === "dark" ? "DARK" : "LIGHT" });
            await openUserMenu(page, user);
            const panel = page.getByRole("dialog", { name: "Menú de cuenta" });
            const hits = panel.getByRole("radiogroup", { name: "Paleta de colores" }).getByRole("radio");
            await expect(hits).toHaveCount(4);
            const boxes = [];
            for (const hit of await hits.all()) {
                await expectTouchTarget(hit, { axis: "height" });
                const box = await hit.boundingBox();
                expect(box?.width).toBeCloseTo(32, 1);
                const dot = hit.locator(".zxpp-dot");
                expect([await dot.evaluate((node) => (node as HTMLElement).offsetWidth)]).toEqual([24]);
                boxes.push(box);
            }
            expect((boxes[1]?.x ?? 0) - (boxes[0]?.x ?? 0)).toBeCloseTo(32, 1);
            const panelBox = await panel.boundingBox();
            expect(panelBox?.width).toBeCloseTo(288, 0);
            // Borde de 1 px y 16 de relleno: el último círculo queda a ras del contenido del panel.
            expect((panelBox?.x ?? 0) + 288 - 17 - ((boxes[3]?.x ?? 0) + 28)).toBeCloseTo(0, 0);
            const name = panel.getByTestId("palette-name");
            const nameBox = await name.boundingBox();
            expect((nameBox?.x ?? 0) + (nameBox?.width ?? 0)).toBeLessThanOrEqual((boxes[0]?.x ?? 0) + 4.5);
            const tokens = PALETTE_TOKENS.bosque[mode];
            const ring = await hits
                .first()
                .locator(".zxpp-dot")
                .evaluate((node) => getComputedStyle(node).boxShadow);
            expect(ring).toContain(computedColor(tokens["--zx-primary"] ?? ""));
            expect(ring).toContain("0px 0px 0px 4px");
            await expect(hits.nth(1).locator(".zxpp-dot")).toHaveCSS(
                "box-shadow",
                `${computedColor(tokens["--zx-outline-variant"] ?? "")} 0px 0px 0px 1px`,
            );
            for (const width of [1024, 1280, 1920]) {
                await page.setViewportSize({ width, height: 800 });
                expect(await overflow(page), `desborde a ${String(width)}`).toBeLessThanOrEqual(0);
            }
        });
    }

    test("el nombre más largo cabe sin recortarse y el teclado recorre las muestras", async ({ page, request }) => {
        const user = await entered(page, request);
        await openUserMenu(page, user);
        const panel = page.getByRole("dialog", { name: "Menú de cuenta" });
        await panel.getByRole("radio", { name: NAMES.bosque }).focus();
        await page.keyboard.press("End");
        await expect(panel.getByRole("radio", { name: NAMES.ciruela })).toBeFocused();
        const name = panel.getByTestId("palette-name");
        await expect(name).toHaveText(NAMES.ciruela);
        expect(await name.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
        await page.keyboard.press("ArrowRight");
        await expect(panel.getByRole("radio", { name: NAMES.bosque })).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
    });
});

test.describe("dos pestañas abiertas", () => {
    test("lo que una confirma cuenta en la otra: «Restablecer» se habilita y un fallo no propaga un valor atrasado", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await setPreferencesViaApi(request, user, { palette: "BOSQUE", theme: "LIGHT" });
        await mockUnreadCount(page, 0);
        await signIn(page, user, { remember: true });
        await goToProfile(page);
        const other = await context.newPage();
        await mockUnreadCount(other, 0);
        await other.goto("/perfil");
        const reset = other.getByRole("button", { name: "Restablecer" });
        await expect(card(other, "bosque")).toHaveAttribute("aria-checked", "true");
        await expect(reset).toHaveAttribute("aria-disabled", "true");

        await page.bringToFront();
        let saved = patched(page);
        await card(page, "marino").click();
        await saved;
        saved = patched(page);
        await page.getByRole("switch", { name: "Modo oscuro" }).click();
        await saved;

        await other.bringToFront();
        await expect(card(other, "marino")).toHaveAttribute("aria-checked", "true");
        await expect(reset).not.toHaveAttribute("aria-disabled", "true");
        await other.route(/\/preferencias$/, async (route) => {
            if (route.request().method() !== "PATCH") {
                await route.fallback();
                return;
            }
            await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
        });
        const toggle = other.getByRole("switch", { name: "Modo oscuro" });
        await card(other, "arcilla").click();
        await expect(card(other, "marino")).toHaveAttribute("aria-checked", "true");
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-checked", "true");

        await page.bringToFront();
        await expect(card(page, "marino")).toHaveAttribute("aria-checked", "true");
        expect(await attribute(page)).toBe("marino");
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    });
});
