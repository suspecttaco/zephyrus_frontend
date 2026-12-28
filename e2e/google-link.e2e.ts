import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { goToProfile, greeting, mockUnreadCount, signIn, signOut } from "./support/access";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import { answerGoogle, googleButton, newGoogleAccount, signInWithGoogle, type GoogleAccount } from "./support/google";
import { confirmEmail, registerViaApi, TEST_PASSWORD, uniqueEmail, type TestUser } from "./support/users";

const LINK = "Vincular con Google";
const LINK_DIALOG = "Vincular Google";
const UNLINK = "Desvincular";
const UNLINK_DIALOG = "Desvincular Google";
const PASSWORD = "Contraseña actual";

async function profile(page: Page, request: APIRequestContext, confirmed = true): Promise<TestUser> {
    const user = await registerViaApi(request);
    if (confirmed) {
        await confirmEmail(request, user);
    }
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    await goToProfile(page);
    return user;
}

async function link(page: Page, account: GoogleAccount, decision: "Continuar" | "Cancelar" = "Continuar") {
    await page.getByRole("link", { name: LINK }).click();
    const dialog = page.getByRole("dialog", { name: LINK_DIALOG });
    await dialog.getByLabel(PASSWORD, { exact: true }).fill(TEST_PASSWORD);
    await dialog.getByRole("button", { name: LINK_DIALOG }).click();
    await answerGoogle(page, account, decision);
}

const noOverflow = (page: Page) =>
    expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0);

const section = (page: Page) => page.getByTestId("google-section");

test.describe("vincular y desvincular Google", () => {
    test("vincula con la contraseña, avisa, limpia la URL, entra con Google y desvincula", async ({
        page,
        request,
    }) => {
        const user = await profile(page, request);
        const account = newGoogleAccount();
        await expect(section(page).getByRole("heading", { level: 2 })).toHaveText("Cuentas vinculadas");
        await expect(section(page)).toContainText("No vinculada");
        await expect(section(page)).toContainText("Sin cuenta de Google conectada");
        await expect(section(page)).toContainText(
            "Sirve para entrar con un clic sin escribir tu contraseña y mantener tu acceso sincronizado.",
        );
        await link(page, account);
        await expect(page.getByText("Vinculaste tu cuenta de Google.")).toBeVisible();
        await expect(page).toHaveURL("/perfil");
        await expect(section(page).getByTestId("google-badge")).toHaveText("Vinculada");
        await expect(section(page).getByTestId("google-detail")).toHaveText(account.email);
        await expect(section(page)).not.toContainText("Vinculado el");
        await expect(section(page)).toContainText(
            "Si desvinculas Google, seguirás pudiendo entrar con tu correo y contraseña.",
        );
        await page.reload();
        await expect(page.getByText("Vinculaste tu cuenta de Google.")).toHaveCount(0);

        await signOut(page, user);
        await expect(page).toHaveURL("/acceso");
        await googleButton(page).click();
        await answerGoogle(page, account);
        await expect(greeting(page, user)).toBeVisible();

        await goToProfile(page);
        await page.getByRole("link", { name: UNLINK }).click();
        const dialog = page.getByRole("dialog", { name: UNLINK_DIALOG });
        await expect(dialog).toContainText(`Ingresa tu contraseña actual para desconectar ${account.email}.`);
        await expect(dialog.getByTestId("open-sessions")).toContainText(
            "Las sesiones que ya tengas abiertas no se cerrarán al desvincular Google.",
        );
        const password = dialog.getByLabel(PASSWORD, { exact: true });
        await expect(password).toBeFocused();
        await password.fill("clave-equivocada-1");
        await dialog.getByRole("button", { name: UNLINK_DIALOG }).click();
        await expect(dialog).toContainText("La contraseña no es correcta");
        await expect(password).toHaveAttribute("aria-invalid", "true");
        await password.fill(TEST_PASSWORD);
        await password.press("Enter");
        await expect(page.getByText("Desvinculaste Google.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("link", { name: LINK })).toBeFocused();
    });

    test("un Google que ya usa otra cuenta no se vincula", async ({ page, request }) => {
        const account = newGoogleAccount();
        await mockUnreadCount(page, 0);
        await signInWithGoogle(page, account);
        await expect(greeting(page, account)).toBeVisible();
        await signOut(page, account);
        await expect(page).toHaveURL("/acceso");

        await profile(page, request);
        await link(page, account);
        await expect(page.getByText("Esa cuenta de Google ya está vinculada a otra cuenta de Zaldeo.")).toBeVisible();
        await expect(page).toHaveURL("/perfil");
        await expect(page.getByRole("link", { name: LINK })).toBeVisible();
    });

    test("cancelar en Google vuelve al perfil sin vincular", async ({ page, request }) => {
        await profile(page, request);
        await link(page, newGoogleAccount(), "Cancelar");
        await expect(page.getByText("Cancelaste la vinculación.")).toBeVisible();
        await expect(page).toHaveURL("/perfil");
        await expect(page.getByRole("link", { name: LINK })).toBeVisible();
    });

    test("una vuelta vencida con la sesión abierta lleva al perfil y lo explica", async ({ page, request }) => {
        await profile(page, request);
        await page.goto("/acceso/google?error=sesion_expirada");
        await expect(page.getByText("Tu sesión cambió mientras estabas en Google. Vuelve a intentarlo.")).toBeVisible();
        await expect(page).toHaveURL("/perfil");
    });

    test("sin contraseña no se desvincula: se ofrece crearla junto al botón apagado", async ({ page }) => {
        const account = newGoogleAccount();
        await mockUnreadCount(page, 0);
        await signInWithGoogle(page, account);
        await expect(greeting(page, account)).toBeVisible();
        await goToProfile(page);
        const sent: string[] = [];
        page.on("request", (made) => {
            if (made.url().endsWith("/auth/google/unlink")) {
                sent.push(made.url());
            }
        });
        await expect(section(page).getByTestId("google-detail")).toHaveText(`${account.email} · Sin contraseña`);
        await expect(section(page)).toContainText(
            "Crea una contraseña antes de desvincular Google para no perder el acceso.",
        );
        const unlink = section(page).getByRole("button", { name: UNLINK });
        await expect(unlink).toBeDisabled();
        await expectTouchTarget(unlink, { axis: "height", minimum: 44 });
        const create = section(page).getByRole("link", { name: "Crear contraseña" });
        await expectTouchTarget(create, { axis: "height", minimum: 44 });
        await noOverflow(page);
        await create.click();
        await expect(page.getByRole("dialog", { name: "Crear contraseña" })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(create).toBeFocused();

        // Abierta por URL, la ventana de desvincular lo explica y no envía nada.
        await page.goto("/perfil(modal:desvincular-google)");
        const dialog = page.getByRole("dialog", { name: UNLINK_DIALOG });
        await expect(dialog).toContainText(
            "Antes de desvincular Google, crea una contraseña para no quedarte sin acceso.",
        );
        await expect(dialog.getByLabel(PASSWORD)).toHaveCount(0);
        await dialog.getByRole("button", { name: "Crear contraseña" }).click();
        await expect(page.getByRole("dialog", { name: "Crear contraseña" })).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(1);
        expect(sent).toEqual([]);
    });

    test("sin correo confirmado pide confirmarlo antes de vincular", async ({ page, request }) => {
        const user = await profile(page, request, false);
        await page.getByRole("link", { name: LINK }).click();
        const dialog = page.getByRole("dialog", { name: LINK_DIALOG });
        await expect(dialog).toContainText(`Para vincular Google, primero confirma tu correo ${user.email}.`);
        await expect(dialog.getByTestId("resend-verification")).toBeVisible();
        await expect(dialog.getByLabel(PASSWORD)).toHaveCount(0);
        await expect(dialog.getByRole("button", { name: LINK_DIALOG })).toHaveCount(0);
    });

    test("con Google apagado no se ofrece vincular y el vínculo existente lo explica", async ({ page, request }) => {
        await page.route("**/api/v1/auth/providers", (route) => route.fulfill({ json: { google: false } }));
        await profile(page, request);
        await expect(page.getByRole("link", { name: "Cambiar contraseña" })).toBeVisible();
        await expect(section(page)).toHaveCount(0);

        await page.route("**/api/v1/auth/methods", async (route) => {
            const response = await route.fetch();
            const google = { email: "gala@gmail.com", linkedAt: "2026-12-05T18:00:00.000Z" };
            await route.fulfill({ response, json: { ...((await response.json()) as object), google } });
        });
        await page.reload();
        await expect(section(page)).toContainText("El acceso con Google no está disponible ahora.");
        await expect(page.getByRole("link", { name: UNLINK })).toBeVisible();
    });

    for (const theme of ["light", "dark"] as const) {
        test(`sección y ventanas sin desbordes y con controles de 44 px (${theme})`, async ({ page, request }) => {
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            await profile(page, request);
            const open = page.getByRole("link", { name: LINK });
            await expectTouchTarget(open, { axis: "height", minimum: 44 });
            await noOverflow(page);
            await open.focus();
            await page.keyboard.press("Enter");
            const dialog = page.getByRole("dialog", { name: LINK_DIALOG });
            await expect(dialog.getByLabel(PASSWORD, { exact: true })).toBeFocused();
            await expectTouchTarget(dialog.getByRole("button", { name: LINK_DIALOG }), {
                axis: "height",
                minimum: 44,
            });
            await expectTouchTarget(dialog.getByRole("button", { name: "Cancelar" }), {
                axis: "height",
                minimum: 44,
            });
            await noOverflow(page);
            await page.keyboard.press("Escape");
            await expect(page.getByRole("dialog")).toHaveCount(0);
            await expect(open).toBeFocused();
        });
    }
});

test.describe("tarjeta «Cuentas vinculadas» según el diseño", () => {
    const texts = (page: Page) =>
        section(page)
            .locator("h2, h3, p, a, [data-testid=google-badge]")
            .evaluateAll((elements) =>
                elements.map((el) => {
                    const css = getComputedStyle(el);
                    let box: Element | null = el;
                    let background = "rgba(0, 0, 0, 0)";
                    while (box && background === "rgba(0, 0, 0, 0)") {
                        background = getComputedStyle(box).backgroundColor;
                        box = box.parentElement;
                    }
                    return { color: css.color, background, size: `${css.fontSize}/${css.lineHeight}` };
                }),
            );

    test("medidas por ancho y contraste en las cuatro paletas, claro y oscuro", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await profile(page, request);
        const phone = (page.viewportSize()?.width ?? 0) < 768;
        await expect(section(page)).toContainText(
            phone
                ? "Conecta tu cuenta de Google para entrar con un clic sin escribir tu contraseña."
                : "Conecta tu cuenta de Google para iniciar sesión con un clic sin escribir tu contraseña.",
        );
        await expect(section(page).getByRole("heading", { level: 3 })).toHaveCSS("font-size", phone ? "16px" : "14px");
        const row = section(page).getByTestId("google-row");
        await expect(row).toHaveCSS("padding-top", phone ? "14px" : "16px");
        await expect(row).toHaveCSS("border-top-left-radius", phone ? "12px" : "16px");
        await expect(row).toHaveCSS("flex-direction", phone ? "column" : "row");
        const action = page.getByRole("link", { name: LINK });
        const [own, around] = [await action.boundingBox(), await row.boundingBox()];
        // En móvil el botón ocupa la fila; en escritorio se ajusta a su texto.
        expect((own?.width ?? 0) + 30 >= (around?.width ?? 0) === phone).toBe(true);
        for (const theme of ["light", "dark"]) {
            for (const palette of ["bosque", "marino", "arcilla", "ciruela"]) {
                await page.evaluate(
                    ([mode, colors]) => {
                        document.documentElement.setAttribute("data-theme", mode);
                        document.documentElement.setAttribute("data-palette", colors);
                    },
                    [theme, palette],
                );
                await expect
                    .poll(
                        async () =>
                            Math.min(...(await texts(page)).map((item) => contrast(item.color, item.background))),
                        { message: `${theme} ${palette}` },
                    )
                    .toBeGreaterThanOrEqual(4.5);
            }
        }
    });
});

test.describe("aviso de sesiones abiertas de «Desvincular Google»", () => {
    test("usa los colores secundarios de cada paleta y se lee en claro y oscuro", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.route("**/api/v1/auth/methods", async (route) => {
            const response = await route.fetch();
            const google = { email: "gala@gmail.com", linkedAt: "2026-12-05T18:00:00.000Z" };
            await route.fulfill({ response, json: { ...((await response.json()) as object), google } });
        });
        await profile(page, request);
        await page.getByRole("link", { name: UNLINK }).click();
        const box = page.getByRole("dialog", { name: UNLINK_DIALOG }).getByTestId("open-sessions");
        await expect(box).toBeVisible();

        // El fondo es translúcido: se mezcla con la ventana en un lienzo antes de medir.
        const colors = () =>
            box.evaluate((el) => {
                const context = document.createElement("canvas").getContext("2d");
                const paint = (...layers: string[]) => {
                    if (!context) {
                        return "";
                    }
                    for (const layer of layers) {
                        context.fillStyle = layer;
                        context.fillRect(0, 0, 1, 1);
                    }
                    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
                    return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
                };
                const root = getComputedStyle(document.documentElement);
                const token = (name: string) => root.getPropertyValue(name).trim();
                const css = getComputedStyle(el);
                return {
                    text: paint(css.color),
                    expected: paint(token("--zx-on-secondary-container")),
                    background: paint(token("--zx-surface"), css.backgroundColor),
                };
            });
        for (const theme of ["light", "dark"]) {
            for (const palette of ["bosque", "marino", "arcilla", "ciruela"]) {
                await page.evaluate(
                    ([mode, name]) => {
                        document.documentElement.setAttribute("data-theme", mode);
                        document.documentElement.setAttribute("data-palette", name);
                    },
                    [theme, palette],
                );
                await expect
                    .poll(
                        async () => {
                            const seen = await colors();
                            return seen.text === seen.expected && contrast(seen.text, seen.background) >= 4.5;
                        },
                        { message: `${theme} ${palette}` },
                    )
                    .toBe(true);
            }
        }
    });
});

test.describe("el apartado del código aparece con transición", () => {
    const motion = (page: Page) =>
        page
            .locator("zx-reveal")
            .filter({ has: page.locator("zx-email-code-field") })
            .evaluate((el) => {
                const css = getComputedStyle(el);
                return `${css.animationName} ${css.animationDuration}`;
            });

    // El primer alto se toma al insertarse, antes de cualquier fotograma: con carga, el primero llega tarde.
    async function recordHeights(page: Page): Promise<void> {
        await page.evaluate(() => {
            const heights: number[] = [];
            Object.assign(window, { revealHeights: heights });
            const box = () => document.querySelector("zx-email-code-field")?.closest("zx-reveal");
            const sample = () => {
                const height = box()?.getBoundingClientRect().height;
                if (height !== undefined) {
                    heights.push(height);
                }
                if (heights.length < 60) {
                    requestAnimationFrame(sample);
                }
            };
            const inserted = new MutationObserver(() => {
                if (box()) {
                    inserted.disconnect();
                    sample();
                }
            });
            inserted.observe(document.body, { childList: true, subtree: true });
        });
    }

    const heights = (page: Page) =>
        page.evaluate(() => (window as unknown as { revealHeights: number[] }).revealHeights);

    for (const reduced of [false, true]) {
        test(`al crear o cambiar la contraseña ${reduced ? "sin animación con movimiento reducido" : "creciendo en alto"}`, async ({
            page,
            request,
        }) => {
            await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
            await profile(page, request);
            await page.getByRole("link", { name: "Cambiar contraseña" }).click();
            const dialog = page.getByRole("dialog", { name: "Cambiar contraseña" });
            await dialog.getByLabel(PASSWORD, { exact: true }).fill(TEST_PASSWORD);
            await dialog.getByLabel("Contraseña nueva").fill("otra-clave-12345");
            await recordHeights(page);
            await dialog.getByRole("button", { name: "Continuar" }).click();
            await expect(dialog.getByLabel("Código de 6 dígitos")).toBeFocused();
            expect(await motion(page)).toMatch(reduced ? /^none / : /^zx-reveal 0\.18s$/);
            await expect.poll(async () => (await heights(page)).length).toBeGreaterThan(20);
            const seen = await heights(page);
            const final = seen.at(-1) ?? 0;
            expect(final).toBeGreaterThan(40);
            if (reduced) {
                expect(Math.min(...seen)).toBeGreaterThan(final - 1);
            } else {
                expect(seen[0]).toBeLessThan(final / 2);
            }
            // El recorte solo dura lo que la apertura: después el foco se ve entero.
            await expect
                .poll(() =>
                    dialog
                        .locator("zx-reveal > div")
                        .last()
                        .evaluate((el) => getComputedStyle(el).overflow),
                )
                .toBe("visible");
        });
    }

    test("al cambiar el correo se abre y, al deshacerlo, se retira", async ({ page, request }) => {
        const user = await profile(page, request);
        const email = page.getByLabel("Correo electrónico");
        await email.fill(uniqueEmail());
        await page.getByLabel(PASSWORD, { exact: true }).fill(TEST_PASSWORD);
        await page.getByRole("button", { name: "Continuar" }).click();
        await expect(page.getByLabel("Código de 6 dígitos")).toBeVisible();
        expect(await motion(page)).toBe("zx-reveal 0.18s");
        await email.fill(user.email);
        await expect(page.locator("zx-reveal")).toHaveCount(0);
    });

    test("al eliminar la cuenta también se abre", async ({ page, request }) => {
        await profile(page, request);
        await page.getByRole("link", { name: "Eliminar cuenta" }).click();
        await page.getByLabel(PASSWORD, { exact: true }).fill(TEST_PASSWORD);
        await page.getByRole("button", { name: "Continuar" }).click();
        await expect(page.getByLabel("Código de 6 dígitos")).toBeFocused();
        expect(await motion(page)).toBe("zx-reveal 0.18s");
    });
});
