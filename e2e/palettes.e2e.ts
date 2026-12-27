import { expect, test, type Page } from "@playwright/test";
import { goToProfile, mockUnreadCount, signIn } from "./support/access";
import { setPreferencesViaApi } from "./support/preferences";
import { registerViaApi } from "./support/users";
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
