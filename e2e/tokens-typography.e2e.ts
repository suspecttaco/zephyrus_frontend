import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, openMoreSheet, signIn, goToProfile, isDesktop } from "./support/access";
import { contrast } from "./support/contrast";
import { DARK_TOKENS, LIGHT_TOKENS } from "./tokens";
import { registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function loggedIn(page: Page, request: Request) {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 3);
    await signIn(page, user);
    return user;
}

const style = (page: Page, selector: string, props: string[]) =>
    page
        .locator(selector)
        .first()
        .evaluate((el, list) => {
            const computed = getComputedStyle(el);
            return Object.fromEntries(list.map((name) => [name, computed.getPropertyValue(name)]));
        }, props);

// Mide un estilo en un elemento que lleva las clases dadas, sin depender de dónde aparezcan en las vistas.
function hexToRgb(hex: string): string {
    const value = Number.parseInt(hex.slice(1), 16);
    return `rgb(${String((value >> 16) & 255)}, ${String((value >> 8) & 255)}, ${String(value & 255)})`;
}

function probe(page: Page, className: string, props: string[]) {
    return page.evaluate(
        ({ className: classes, list }) => {
            const el = document.createElement("div");
            el.className = classes;
            document.body.append(el);
            const computed = getComputedStyle(el);
            const result = Object.fromEntries(list.map((name) => [name, computed.getPropertyValue(name)]));
            el.remove();
            return result;
        },
        { className, list: props },
    );
}

test.describe("tipografía y escala del sistema de diseño", () => {
    test("los títulos de vista van en Fraunces 600 y las cifras en JetBrains Mono", async ({ page, request }) => {
        await loggedIn(page, request);
        await goToProfile(page);
        const heading = await style(page, "main h1", ["font-family", "font-weight"]);
        expect(heading["font-family"]).toContain("Fraunces Variable");
        expect(heading["font-weight"]).toBe("600");
        const mono = await probe(page, "font-mono text-mono-md", ["font-family", "font-size", "font-weight"]);
        expect(mono["font-family"]).toContain("JetBrains Mono Variable");
        expect(mono["font-size"]).toBe("14px");
        const body = await probe(page, "font-body text-body-md", ["font-family"]);
        expect(body["font-family"]).toContain("Plus Jakarta Sans Variable");
        const label = await probe(page, "font-label text-label-lg", ["font-family"]);
        expect(label["font-family"]).toContain("Plus Jakarta Sans Variable");
    });

    test("la escala: display y headline pesan 600, label-sm mide 12/14 px y el resto no cambia", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        const props = ["font-size", "line-height", "font-weight"];
        expect(await probe(page, "text-display-lg font-display", props)).toEqual({
            "font-size": "40px",
            "line-height": "48px",
            "font-weight": "600",
        });
        expect(await probe(page, "text-headline-lg font-headline", props)).toEqual({
            "font-size": "28px",
            "line-height": "34px",
            "font-weight": "600",
        });
        expect(await probe(page, "text-headline-md font-headline", props)).toEqual({
            "font-size": "22px",
            "line-height": "28px",
            "font-weight": "600",
        });
        expect(await probe(page, "text-label-sm font-label", props)).toEqual({
            "font-size": "12px",
            "line-height": "14px",
            "font-weight": "500",
        });
        expect(await probe(page, "text-title-lg", props)).toEqual({
            "font-size": "18px",
            "line-height": "24px",
            "font-weight": "600",
        });
        expect(await probe(page, "text-body-md", props)).toEqual({
            "font-size": "14px",
            "line-height": "20px",
            "font-weight": "400",
        });
    });

    test("radios, espacios y contenedores conservan los valores del sistema", async ({ page, request }) => {
        await loggedIn(page, request);
        const radii = await page.evaluate(() => {
            const read = (value: string) => {
                const el = document.createElement("div");
                el.style.borderTopLeftRadius = `var(${value})`;
                document.body.append(el);
                const radius = getComputedStyle(el).borderTopLeftRadius;
                el.remove();
                return radius;
            };
            return ["--radius-sm", "--radius", "--radius-md", "--radius-lg"].map(read);
        });
        expect(radii).toEqual(["4px", "8px", "12px", "16px"]);
        const gutters = await page.evaluate(() => {
            const style = getComputedStyle(document.documentElement);
            return [
                "--spacing-gutter-xs",
                "--spacing-gutter-sm",
                "--spacing-gutter-md",
                "--spacing-gutter-lg",
                "--spacing-gutter-xl",
                "--container-content",
                "--container-wide",
                "--ease-state-change",
                "--duration-state-change",
            ].map((name) => style.getPropertyValue(name).trim());
        });
        expect(gutters).toEqual([
            "4px",
            "8px",
            "16px",
            "24px",
            "32px",
            "1280px",
            "1680px",
            "cubic-bezier(0.2, 0, 0, 1)",
            "100ms",
        ]);
    });
});

test.describe("botón primario y contraste del shell", () => {
    for (const dark of [false, true]) {
        test(`${dark ? "oscuro" : "claro"}: el hover del botón primario conserva el contraste y el fondo`, async ({
            page,
            request,
        }) => {
            test.skip(!isDesktop(page), "el hover solo existe con puntero");
            await loggedIn(page, request);
            await goToProfile(page);
            if (dark) {
                await page.evaluate(() => {
                    document.documentElement.dataset["theme"] = "dark";
                });
            }
            await page.getByLabel("Nombre completo").fill("Nombre distinto");
            const button = page.getByRole("button", { name: "Guardar cambios" });
            await expect(button).toBeVisible();
            const tokens = dark ? DARK_TOKENS : LIGHT_TOKENS;
            const read = () =>
                button.evaluate((el) => {
                    const computed = getComputedStyle(el);
                    return { color: computed.color, background: computed.backgroundColor, opacity: computed.opacity };
                });
            await expect.poll(async () => (await read()).background).toBe(hexToRgb(tokens["--zx-primary"] ?? ""));
            const rest = await read();
            await button.hover();
            await expect.poll(async () => (await read()).opacity).toBe("0.95");
            const hovered = await read();
            expect(hovered.background).toBe(rest.background);
            expect(contrast(hovered.color, hovered.background)).toBeGreaterThanOrEqual(4.5);
            expect(hovered.background).toBe(hexToRgb(tokens["--zx-primary"] ?? ""));
        });

        test(`${dark ? "oscuro" : "claro"}: la cabecera, la barra inferior y la hoja cumplen AA`, async ({
            page,
            request,
        }) => {
            await loggedIn(page, request);
            if (dark) {
                await page.evaluate(() => {
                    document.documentElement.dataset["theme"] = "dark";
                });
            }
            const pair = async (selector: string) =>
                page
                    .locator(selector)
                    .first()
                    .evaluate((el) => {
                        const computed = getComputedStyle(el);
                        let surface: Element | null = el;
                        let background = computed.backgroundColor;
                        while (surface && /rgba\(.*, 0\)|transparent/.test(background)) {
                            surface = surface.parentElement;
                            background = surface ? getComputedStyle(surface).backgroundColor : "rgb(255, 255, 255)";
                        }
                        return { color: computed.color, background };
                    });
            const checks: string[] = ["header"];
            if (isDesktop(page)) {
                checks.push("nav[aria-label='Navegación principal'] a[aria-current='page']");
                checks.push("nav[aria-label='Navegación principal'] a:not([aria-current='page'])");
            } else {
                checks.push("nav[aria-label='Navegación móvil'] a[aria-current='page']");
                checks.push("nav[aria-label='Navegación móvil'] button");
            }
            for (const selector of checks) {
                await expect
                    .poll(
                        async () => {
                            const { color, background } = await pair(selector);
                            return contrast(color, background);
                        },
                        { message: selector },
                    )
                    .toBeGreaterThanOrEqual(4.5);
            }
            if (!isDesktop(page)) {
                await openMoreSheet(page);
                for (const selector of ["zx-more-sheet h2", "zx-more-sheet h3", "zx-more-sheet a", "zx-more-sheet p"]) {
                    await expect
                        .poll(
                            async () => {
                                const { color, background } = await pair(selector);
                                return contrast(color, background);
                            },
                            { message: selector },
                        )
                        .toBeGreaterThanOrEqual(4.5);
                }
            }
        });
    }
});
