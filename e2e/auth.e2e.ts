import { expect, test, type Page } from "@playwright/test";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import {
    SESSION_KEY,
    fillLogin,
    fillRegister,
    openLogin,
    openRegister,
    signIn,
    signOut,
    storedSession,
    trackConsole,
    greeting,
} from "./support/access";
import { newUser, registerViaApi } from "./support/users";

const ENGLISH = /\b(Must be|Required|Invalid|Unknown field|The value|at least|at most)\b/;

test.describe("registro", () => {
    test("crea la cuenta, entra al inicio con el nombre y la recarga conserva la sesión", async ({ page }) => {
        const user = newUser();
        const messages = trackConsole(page);
        await openRegister(page);
        await fillRegister(page, user);
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page).toHaveURL("/");
        await expect(page).toHaveTitle("Inicio · Zaldeo");
        await expect(greeting(page, user)).toBeVisible();
        const session = await storedSession(page);
        expect(session?.accessToken.split(".")).toHaveLength(3);
        expect(session?.expiresAt).toBeGreaterThan(Date.now());
        expect(page.url()).not.toContain(session?.accessToken ?? "x");
        await page.reload();
        await expect(greeting(page, user)).toBeVisible();
        expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toBeNull();
        expect(messages.join("\n")).not.toContain(session?.accessToken ?? "x");
    });

    test("un correo repetido con otra capitalización muestra el 409 bajo el correo", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await openRegister(page);
        await fillRegister(page, { ...user, email: user.email.toUpperCase() });
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        const email = page.getByLabel("Correo electrónico");
        await expect(page.getByText("Ya existe una cuenta con este correo. Inicia sesión o usa otro.")).toBeVisible();
        await expect(email).toHaveAttribute("aria-invalid", "true");
        await expect(email).toBeFocused();
        await expect(page).toHaveURL(/\/acceso/);
    });

    test("los errores de campo salen en español, todos y sin inglés visible", async ({ page }) => {
        await openRegister(page);
        await fillRegister(page, { name: "Ana", email: "nope", password: "abcdefgh" });
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page.getByText("Escribe un correo electrónico válido.")).toBeVisible();
        await expect(page.getByText("La contraseña debe incluir al menos un número.")).toBeVisible();
        await expect(page.getByLabel("Correo electrónico")).toBeFocused();

        await page.getByLabel("Correo electrónico").fill("ana@example.com");
        await page.getByLabel("Contraseña", { exact: true }).fill("abc");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page.getByText("La contraseña debe tener al menos 8 caracteres.")).toBeVisible();
        await expect(page.getByText("La contraseña debe incluir al menos un número.")).toBeVisible();
        await expect(page.getByLabel("Contraseña", { exact: true })).toHaveAttribute("aria-invalid", "true");
        expect(await page.locator("body").innerText()).not.toMatch(ENGLISH);
    });

    test("campos vacíos no llaman a la API", async ({ page }) => {
        let calls = 0;
        page.on("request", (request) => {
            if (request.url().includes("/auth/register")) {
                calls += 1;
            }
        });
        await openRegister(page);
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page.getByText("Escribe tu nombre.")).toBeVisible();
        await expect(page.getByLabel("Nombre completo")).toBeFocused();
        expect(calls).toBe(0);
    });
});

test.describe("inicio y cierre de sesión", () => {
    test("login correcto y cierre: vuelve a /acceso, borra la sesión y revoca el token y la renovación", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await expect(page).toHaveURL("/");
        const session = await storedSession(page);
        expect(session).not.toBeNull();
        const token = session?.accessToken ?? "";
        const logout = page.waitForResponse((response) => response.url().endsWith("/auth/logout"));
        const revoke = page.waitForResponse((response) => response.url().endsWith("/auth/refresh-token/revoke"));
        await signOut(page, user);
        await expect(page).toHaveURL("/acceso");
        expect(await storedSession(page)).toBeNull();
        expect((await logout).status()).toBe(204);
        expect((await revoke).status()).toBe(204);
        const me = await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${token}` } });
        expect(me.status()).toBe(401);
        await page.goto("/");
        await expect(page).toHaveURL("/acceso");
    });

    test("credenciales inválidas: aviso, contraseña vacía y enfocada, correo conservado", async ({ page }) => {
        const user = newUser();
        await openLogin(page);
        await fillLogin(page, user.email, "otra-clave-9");
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByRole("alert")).toHaveText(/El correo o la contraseña no son correctos\./);
        const password = page.getByLabel("Contraseña", { exact: true });
        await expect(password).toHaveValue("");
        await expect(password).toBeFocused();
        await expect(page.getByLabel("Correo electrónico")).toHaveValue(user.email);
        await expect(page).toHaveURL("/acceso");
    });

    test("campos vacíos en el login no llaman a la API", async ({ page }) => {
        let calls = 0;
        page.on("request", (request) => {
            if (request.url().includes("/auth/login")) {
                calls += 1;
            }
        });
        await openLogin(page);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByText("Escribe tu correo electrónico.")).toBeVisible();
        await expect(page.getByText("Escribe tu contraseña.")).toBeVisible();
        await expect(page.getByLabel("Correo electrónico")).toBeFocused();
        expect(calls).toBe(0);
    });
});

test.describe("accesibilidad y maquetación", () => {
    for (const modo of ["", "?modo=registro"]) {
        test(`sin desbordamiento horizontal en /acceso${modo}`, async ({ page }) => {
            await page.goto(`/acceso${modo}`);
            await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeVisible();
            const overflow = await page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(overflow).toBeLessThanOrEqual(0);
        });
    }

    test("objetivos táctiles de 44 px, etiquetas enlazadas y foco visible", async ({ page }) => {
        await openLogin(page);
        const phone = (page.viewportSize()?.width ?? 0) < 768;
        const targets = [
            page.getByRole("tab", { name: "Iniciar sesión" }),
            page.getByRole("tab", { name: "Crear cuenta" }),
            page.getByLabel("Correo electrónico"),
            page.getByLabel("Contraseña", { exact: true }),
            page.getByRole("button", { name: "Mostrar contraseña" }),
            page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }),
        ];
        // Escritorio calca las medidas del mockup; los 44 px son del móvil.
        const minimums = phone ? [44, 44, 44, 44, 44, 44] : [36, 36, 42, 42, 36, 44];
        for (const [index, target] of targets.entries()) {
            await expectTouchTarget(target, { axis: "height", minimum: minimums[index] });
        }
        await expectTouchTarget(page.getByRole("button", { name: "Mostrar contraseña" }), {
            axis: "width",
            minimum: phone ? 44 : 36,
        });
        await page.getByLabel("Correo electrónico").focus();
        const ring = await page.getByLabel("Correo electrónico").evaluate((el) => getComputedStyle(el).boxShadow);
        expect(ring).toContain("rgb(20, 61, 43)");
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Contraseña", { exact: true })).toBeFocused();
        await page.keyboard.press("Tab");
        const toggleRing = await page
            .getByRole("button", { name: "Mostrar contraseña" })
            .evaluate((el) => getComputedStyle(el).boxShadow);
        expect(toggleRing).toContain("rgb(20, 61, 43)");
    });

    test("entre 768 y 1023 px los campos, el ojo y las pestañas miden 44 px y fuera no cambian", async ({ page }) => {
        const heights = async () => {
            const targets = [
                page.getByRole("tab", { name: "Iniciar sesión" }),
                page.getByLabel("Correo electrónico"),
                page.getByLabel("Contraseña", { exact: true }),
                page.getByRole("button", { name: "Mostrar contraseña" }),
            ];
            const boxes = await Promise.all(targets.map((target) => target.boundingBox()));
            return boxes.map((box) => Math.round(box?.height ?? 0));
        };
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openLogin(page);
        for (const width of [768, 900, 1023]) {
            await page.setViewportSize({ width, height: 900 });
            await expect.poll(heights, { message: `a ${String(width)}` }).toEqual([44, 44, 44, 44]);
            await expectTouchTarget(page.getByRole("button", { name: "Mostrar contraseña" }), { axis: "width" });
        }
        await page.setViewportSize({ width: 1024, height: 900 });
        await expect.poll(heights, { message: "a 1024" }).toEqual([36, 42, 42, 36]);
        await page.setViewportSize({ width: 767, height: 900 });
        await expect.poll(heights, { message: "a 767" }).toEqual([44, 44, 44, 44]);
        await page.setViewportSize({ width: 768, height: 900 });
        await openRegister(page);
        for (const target of [
            page.getByRole("tab", { name: "Crear cuenta" }),
            page.getByLabel("Nombre completo"),
            page.getByLabel("Correo electrónico"),
            page.getByLabel("Contraseña", { exact: true }),
            page.getByRole("button", { name: "Mostrar contraseña" }),
        ]) {
            await expectTouchTarget(target, { axis: "height" });
        }
    });

    test("el botón de mostrar contraseña alterna el tipo con aria-pressed sin perder el valor", async ({ page }) => {
        await openLogin(page);
        const password = page.getByLabel("Contraseña", { exact: true });
        await password.fill("secreta-1");
        const toggle = page.getByRole("button", { name: "Mostrar contraseña" });
        await toggle.click();
        await expect(password).toHaveAttribute("type", "text");
        await expect(password).toHaveValue("secreta-1");
        const hide = page.getByRole("button", { name: "Ocultar contraseña" });
        await expect(hide).toHaveAttribute("aria-pressed", "true");
    });

    test("la portada calca cada ancho y sus enlaces llevan al registro, de vuelta y a las secciones", async ({
        page,
    }) => {
        const width = page.viewportSize()?.width ?? 0;
        // El clic de Playwright ajusta el desplazamiento y cancela el suave en curso: aquí solo importa el destino.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openLogin(page, "?retorno=%2Fcuentas");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cuentas claras, hogar en calma.");
        await expect(page.getByRole("heading", { name: "Cuentas, tarjetas y pagos" })).toBeVisible();
        const nav = page.getByRole("navigation", { name: "Navegación pública" });
        if (width >= 640) {
            for (const [link, heading] of [
                ["Privacidad", "Tu información financiera permanece tuya"],
                ["Equilibrio", "Sin jerga bancaria ni alarmas estridentes."],
                ["Cómo funciona", "Diseñado para la convivencia real"],
            ]) {
                await nav.getByRole("link", { name: link }).click();
                await expect(page.getByRole("heading", { name: heading })).toBeInViewport();
                await expect(page).toHaveURL("/acceso?retorno=%2Fcuentas");
            }
        }
        await page.getByRole("link", { name: "Crear cuenta gratis" }).click();
        await expect(page).toHaveURL("/acceso?retorno=%2Fcuentas&modo=registro");
        await expect(page.getByRole("tab", { name: "Crear cuenta" })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByRole("heading", { name: "Crea tu cuenta en Zaldeo", level: 2 })).toBeInViewport();
        const signInLink = (width < 640 ? nav : page.getByRole("contentinfo")).getByRole("link", {
            name: "Iniciar sesión",
        });
        await signInLink.click();
        await expect(page).toHaveURL("/acceso?retorno=%2Fcuentas");
        await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toHaveAttribute("aria-selected", "true");
    });

    test("/acceso?modo=registro abre «Crear cuenta» al cargar, recargar y volver por el historial", async ({
        page,
    }) => {
        const registerView = async () => {
            await expect(page).toHaveURL("/acceso?modo=registro");
            await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cuentas claras, hogar en calma.");
            await expect(page.getByRole("heading", { name: "Diseñado para la convivencia real" })).toHaveCount(1);
            await expect(page.getByRole("tab", { name: "Crear cuenta" })).toHaveAttribute("aria-selected", "true");
            await expect(page.getByRole("heading", { name: "Crea tu cuenta en Zaldeo", level: 2 })).toBeVisible();
        };
        await page.goto("/acceso?modo=registro");
        await registerView();
        // También en móvil, donde la propuesta va antes, el formulario queda a la vista.
        await expect(page.getByRole("heading", { name: "Crea tu cuenta en Zaldeo", level: 2 })).toBeInViewport();
        await expect(page.getByRole("tablist")).toBeInViewport();
        await page.reload();
        await registerView();
        await page.goto("/acceso");
        await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toHaveAttribute("aria-selected", "true");
        await page.goBack();
        await registerView();
        await page.goForward();
        await expect(page).toHaveURL("/acceso");
        await page.goBack();
        await registerView();
    });

    test("en móvil «Crear cuenta» lleva la tarjeta bajo la cabecera y las pestañas no mueven la página", async ({
        page,
    }) => {
        test.skip((page.viewportSize()?.width ?? 0) >= 768, "solo móvil");
        // Sin desplazamiento suave las posiciones se miden ya asentadas.
        await page.emulateMedia({ reducedMotion: "reduce" });
        const card = page.locator("#acceso-card");
        const gap = async () => {
            const header = await page.locator("zx-public-header").boundingBox();
            return ((await card.boundingBox())?.y ?? 0) - ((header?.y ?? 0) + (header?.height ?? 0));
        };
        const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
        const links = [
            page.getByRole("navigation", { name: "Navegación pública" }).getByRole("link", { name: "Crear cuenta" }),
            page.getByRole("link", { name: "Crear cuenta gratis" }),
        ];
        for (const link of links) {
            await openLogin(page);
            await link.click();
            await expect(page).toHaveURL("/acceso?modo=registro");
            await expect.poll(async () => Math.abs((await gap()) - 8)).toBeLessThanOrEqual(8);
        }
        const before = await scrollY();
        for (const name of ["Iniciar sesión", "Crear cuenta"]) {
            await page.getByRole("tab", { name }).click();
            await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
            // El reinicio de desplazamiento correría tras el siguiente pintado.
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
            await expect.poll(scrollY, name).toBe(before);
        }
    });

    test("a 360 px no hay desbordamiento en ninguna de las dos vistas", async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        for (const query of ["?motivo=terminada", "?modo=registro"]) {
            await page.goto(`/acceso${query}`);
            await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeVisible();
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
                query,
            ).toBeLessThanOrEqual(0);
            const brand = page.locator("zx-public-header").getByText("Zaldeo", { exact: true });
            // Sin barra de desplazamiento que reste ancho, como en un teléfono.
            if ((await page.evaluate(() => document.documentElement.clientWidth)) === 360) {
                expect(await brand.evaluate((el) => el.scrollWidth - el.clientWidth), query).toBeLessThanOrEqual(0);
            }
            // La etiqueta parte en dos líneas a este ancho: la ayuda va debajo, no encima.
            await expect
                .poll(
                    () =>
                        page.locator("zx-checkbox").evaluate((host) => {
                            const range = document.createRange();
                            range.selectNodeContents(host.querySelector("label > span:last-child") ?? host);
                            const hint = host.querySelector(":scope > span")?.getBoundingClientRect().top ?? 0;
                            return hint - range.getBoundingClientRect().bottom;
                        }),
                    { message: query },
                )
                .toBeGreaterThanOrEqual(-1);
        }
    });

    test("«Iniciar sesión» desde abajo deja las pestañas a la vista bajo la cabecera fija", async ({ page }) => {
        await openLogin(page);
        await page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
        });
        const scope =
            (page.viewportSize()?.width ?? 0) < 640
                ? page.getByRole("navigation", { name: "Navegación pública" })
                : page.getByRole("contentinfo");
        await scope.getByRole("link", { name: "Iniciar sesión" }).click();
        const headerBottom = async () => {
            const box = await page.locator("zx-public-header").boundingBox();
            return (box?.y ?? 0) + (box?.height ?? 0);
        };
        await expect
            .poll(async () => ((await page.getByRole("tablist").boundingBox())?.y ?? 0) - (await headerBottom()))
            .toBeGreaterThanOrEqual(0);
    });

    test("las flechas cambian de pestaña y la URL refleja el modo", async ({ page }) => {
        await openLogin(page);
        await page.getByRole("tab", { name: "Iniciar sesión" }).focus();
        await page.keyboard.press("ArrowRight");
        await expect(page).toHaveURL("/acceso?modo=registro");
        await expect(page.getByRole("tab", { name: "Crear cuenta" })).toBeFocused();
        await page.keyboard.press("ArrowLeft");
        await expect(page).toHaveURL("/acceso");
        await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeFocused();
    });
});

// Contraste WCAG de cada texto de la portada contra el fondo compuesto que tiene detrás.
async function lowContrast(page: Page): Promise<string[]> {
    const texts = await page.evaluate(() => {
        type Color = [number, number, number, number];
        const parse = (value: string): Color => {
            const canvas = document.createElement("canvas").getContext("2d");
            if (canvas === null) {
                throw new Error("sin canvas");
            }
            canvas.fillStyle = value;
            canvas.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
            return [r, g, b, a / 255];
        };
        const over = (top: Color, base: Color): Color => [
            top[0] * top[3] + base[0] * (1 - top[3]),
            top[1] * top[3] + base[1] * (1 - top[3]),
            top[2] * top[3] + base[2] * (1 - top[3]),
            1,
        ];
        const background = (element: Element): Color => {
            const layers: Color[] = [];
            for (let node: Element | null = element; node !== null; node = node.parentElement) {
                const color = parse(getComputedStyle(node).backgroundColor);
                if (color[3] > 0) {
                    layers.push(color);
                    if (color[3] === 1) {
                        break;
                    }
                }
            }
            return layers.reduceRight((base, layer) => over(layer, base), parse("#ffffff"));
        };
        const rgb = (color: Color) => `rgb(${color.slice(0, 3).map(Math.round).join(", ")})`;
        const found: { text: string; ink: string; base: string }[] = [];
        for (const element of document.querySelectorAll("zx-access-page *")) {
            const own = [...element.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
            const box = element.getBoundingClientRect();
            if (!own || box.width <= 1 || element.closest("[aria-hidden=true], .material-symbols-outlined")) {
                continue;
            }
            const base = background(element);
            const ink = over(parse(getComputedStyle(element).color), base);
            found.push({ text: element.textContent.trim().slice(0, 60), ink: rgb(ink), base: rgb(base) });
        }
        return found;
    });
    return texts
        .map(({ text, ink, base }) => ({ text, ratio: contrast(ink, base) }))
        .filter(({ ratio }) => ratio < 4.5)
        .map(({ text, ratio }) => `${text} ${ratio.toFixed(2)}`);
}

test.describe("portada Zaldeo", () => {
    for (const width of [360, 390, 768, 1024, 1280, 1920]) {
        test(`a ${String(width)} px no desborda y muestra la navegación que toca`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.goto("/acceso");
            await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeVisible();
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
            ).toBeLessThanOrEqual(0);
            const nav = page.getByRole("navigation", { name: "Navegación pública" });
            const visible = await nav.getByRole("link").filter({ visible: true }).allInnerTexts();
            expect(visible.map((text) => text.trim())).toEqual(
                width < 640
                    ? ["Crear cuenta", "Iniciar sesión"]
                    : width < 768
                      ? ["Cómo funciona", "Privacidad"]
                      : ["Cómo funciona", "Equilibrio", "Privacidad"],
            );
            for (const link of await nav.getByRole("link").filter({ visible: true }).all()) {
                await expectTouchTarget(link, { axis: "height" });
            }
            await expectTouchTarget(page.getByRole("link", { name: "Zaldeo Inicio" }), { axis: "height" });
            const footer = page.getByRole("contentinfo");
            for (const name of ["Iniciar sesión", "Crear cuenta"]) {
                await expectTouchTarget(footer.getByRole("link", { name }), { axis: "height" });
            }
            await expectTouchTarget(page.getByRole("link", { name: "Crear cuenta gratis" }), { axis: "height" });
            const intro = await page.locator(".zxa-intro").boundingBox();
            const card = await page.locator("#acceso-card").boundingBox();
            if (width >= 1024) {
                expect((card?.x ?? 0) - ((intro?.x ?? 0) + (intro?.width ?? 0))).toBeCloseTo(32, 0);
                expect((intro?.width ?? 0) / (card?.width ?? 1)).toBeGreaterThan(1.3);
            } else {
                expect(card?.y ?? 0).toBeGreaterThan((intro?.y ?? 0) + (intro?.height ?? 0));
            }
            const pillars = await page
                .locator("zx-feature-cards li")
                .evaluateAll((items) => new Set(items.map((item) => item.getBoundingClientRect().top)).size);
            expect(pillars).toBe(width < 640 ? 3 : 1);
        });
    }

    for (const theme of ["light", "dark"] as const) {
        test(`en tema ${theme} los textos alcanzan 4.5:1 y la banda de marca sigue verde`, async ({ page }) => {
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            await page.emulateMedia({ reducedMotion: "reduce" });
            for (const query of ["", "?modo=registro"]) {
                await page.goto(`/acceso${query}`);
                await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeVisible();
                await expect.poll(() => lowContrast(page), query).toEqual([]);
            }
            await expect(page.locator("#equilibrio")).toHaveCSS("background-color", "rgb(20, 61, 43)");
            await expect(page.locator("#equilibrio zx-brand-mark path").first()).toHaveCSS(
                "fill",
                "rgb(255, 255, 255)",
            );
        });
    }

    test("el lema del título usa la cursiva real de Fraunces", async ({ page }) => {
        await page.goto("/acceso");
        const calm = page.locator("h1 .zxa-calm");
        await expect(calm).toHaveText("hogar en calma.");
        await expect(calm).toHaveCSS("font-style", "italic");
        await expect
            .poll(() =>
                page.evaluate(() =>
                    [...document.fonts].some(
                        (face) =>
                            face.family.includes("Fraunces") && face.style === "italic" && face.status === "loaded",
                    ),
                ),
            )
            .toBe(true);
    });

    test("las secciones y la balanza entran animadas y con movimiento reducido la barra queda quieta", async ({
        page,
    }) => {
        const animation = (selector: string) =>
            page
                .locator(selector)
                .first()
                .evaluate((element) => getComputedStyle(element).animationName);
        await page.goto("/acceso");
        await expect.poll(() => animation("zx-balance-preview .fill")).toBe("zx-bar-in");
        for (const selector of ["#como-funciona", "#equilibrio", "#privacidad"]) {
            expect(await animation(selector), selector).toBe("zx-fade-in");
        }
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect.poll(() => animation("zx-balance-preview .fill")).toBe("none");
    });

    test("la balanza y las cifras son estáticas: la portada no pide datos", async ({ page }) => {
        const calls: string[] = [];
        page.on("request", (request) => {
            const path = new URL(request.url()).pathname;
            if (path.startsWith("/api/") && !/\/(health|auth\/refresh-token|auth\/providers)$/.test(path)) {
                calls.push(path);
            }
        });
        await page.goto("/acceso", { waitUntil: "networkidle" });
        await expect(page.getByRole("img", { name: "Tu aportación: 58%. Contraparte: 42%" })).toBeVisible();
        expect(calls).toEqual([]);
    });
});
