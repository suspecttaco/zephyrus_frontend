import { expect, test, type Page } from "@playwright/test";
import { fillLogin, greeting, hideVerifyBanner, signOut, storedSession } from "./support/access";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import { answerGoogle, continueWithGoogle, googleButton, newGoogleAccount, signInWithGoogle } from "./support/google";
import { LIVE_COOKIE } from "./support/session";
import { newUser, registerViaApi } from "./support/users";

const REMEMBER = "Mantener sesión iniciada en este equipo";
const hint = (page: Page) => page.evaluate(() => localStorage.getItem("zx.refresh-hint"));
const notice = (page: Page) => page.locator("#acceso-card zx-alert");

async function noOverflow(page: Page): Promise<void> {
    await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0);
}

test.describe("entrar y registrarse con Google", () => {
    test("alta: crea la cuenta, avisa y no deja la vuelta en el historial; después reentra sin aviso", async ({
        page,
    }) => {
        const account = newGoogleAccount();
        const visited: string[] = [];
        page.on("request", (sent) => {
            if (sent.isNavigationRequest()) {
                visited.push(sent.url());
            }
        });
        await signInWithGoogle(page, account, "?modo=registro");
        await expect(greeting(page, account)).toBeVisible();
        await expect(page).toHaveURL("/");
        await expect(page.getByText("Creaste tu cuenta en Zaldeo.")).toBeVisible();
        expect(visited.some((url) => url.includes("/acceso/google?resultado=ok&nuevo=1"))).toBe(true);
        expect((await storedSession(page))?.accessToken).toBeTruthy();
        expect(await hint(page)).toBe("browser");
        expect(await page.evaluate(() => sessionStorage.getItem("zx.google-flow"))).toBeNull();
        await page.goBack();
        expect(page.url()).not.toContain("/acceso/google");

        await page.goto("/");
        await signOut(page, account);
        await expect(page).toHaveURL("/acceso");
        await continueWithGoogle(page, account);
        await expect(greeting(page, account)).toBeVisible();
        await expect(page.getByText("Creaste tu cuenta en Zaldeo.")).toHaveCount(0);
    });

    for (const remember of [true, false]) {
        test(`«mantener sesión» ${remember ? "marcada" : "sin marcar"} vale también para Google`, async ({
            page,
            context,
        }) => {
            const account = newGoogleAccount();
            await hideVerifyBanner(page);
            await page.goto("/acceso");
            await page.getByLabel(REMEMBER).setChecked(remember);
            await continueWithGoogle(page, account);
            await expect(greeting(page, account)).toBeVisible();
            expect(await hint(page)).toBe(remember ? "remember" : "browser");

            await context.clearCookies({ name: LIVE_COOKIE });
            const fresh = await context.newPage();
            await fresh.goto("/");
            if (remember) {
                await expect(greeting(fresh, account)).toBeVisible();
            } else {
                await expect(fresh).toHaveURL("/acceso");
            }
        });
    }

    test("vuelve a la página que se pedía", async ({ page }) => {
        await hideVerifyBanner(page);
        await page.goto("/cuentas");
        await expect(page).toHaveURL("/acceso?retorno=%2Fcuentas");
        await continueWithGoogle(page, newGoogleAccount());
        await expect(page).toHaveURL("/cuentas");
    });

    test("cancelar vuelve a la misma pestaña con el retorno y el aviso anunciado", async ({ page }) => {
        await page.goto("/acceso?modo=registro&retorno=%2Fcuentas");
        await continueWithGoogle(page, newGoogleAccount(), "Cancelar");
        await expect(page).toHaveURL("/acceso?modo=registro&retorno=%2Fcuentas");
        await expect(notice(page)).toContainText("Cancelaste el acceso con Google.");
        await expect(page.getByTestId("access-announcement")).toHaveText("Cancelaste el acceso con Google.");
        await expect(page.getByRole("tab", { name: "Crear cuenta" })).toHaveAttribute("aria-selected", "true");
    });

    test("correo que ya tiene cuenta sin confirmar: pide entrar con contraseña, en «Iniciar sesión»", async ({
        page,
        request,
    }) => {
        const account = newGoogleAccount();
        await registerViaApi(request, { ...newUser(), email: account.email });
        await page.goto("/acceso?modo=registro");
        await continueWithGoogle(page, account);
        await expect(page).toHaveURL("/acceso");
        await expect(notice(page)).toContainText("Ya existe una cuenta con ese correo.");
        await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toHaveAttribute("aria-selected", "true");
        expect(await storedSession(page)).toBeNull();
    });

    test("correo sin verificar en Google no entra y lo explica", async ({ page }) => {
        await page.goto("/acceso");
        await continueWithGoogle(page, { ...newGoogleAccount(), verified: false });
        await expect(notice(page)).toContainText("Google no ha verificado ese correo.");
        await expect(notice(page)).toHaveAttribute("role", "alert");
        expect(await storedSession(page)).toBeNull();
    });

    test("volver con «atrás» desde Google deja el botón utilizable", async ({ page }) => {
        const account = newGoogleAccount();
        await hideVerifyBanner(page);
        await page.goto("/acceso");
        await googleButton(page).click();
        await expect(page.getByRole("heading", { name: "Google de pruebas" })).toBeVisible();
        await page.goBack();
        await expect(googleButton(page)).toBeVisible();
        await expect(googleButton(page)).not.toHaveAttribute("aria-disabled", "true");
        await googleButton(page).click();
        await answerGoogle(page, account);
        await expect(greeting(page, account)).toBeVisible();
    });

    test("la contraseña errónea de cualquier cuenta menciona Google", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await page.goto("/acceso");
        await expect(googleButton(page)).toBeVisible();
        await fillLogin(page, user.email, "clave-equivocada-1");
        await page.getByRole("button", { name: "Entrar a Zaldeo" }).click();
        await expect(page.getByRole("alert")).toContainText(
            "El correo o la contraseña no son correctos. Si te registraste con Google, usa «Continuar con Google».",
        );
    });

    for (const [name, status, body] of [
        ["sin Google configurado", 200, { google: false }],
        ["con un servidor anterior", 404, { error: { code: "not_found", message: "x" } }],
    ] as const) {
        test(`${name} no hay botón ni separador y el correo sigue igual`, async ({ page, request }) => {
            const user = await registerViaApi(request);
            await page.route("**/api/v1/auth/providers", (route) => route.fulfill({ status, json: body }));
            await hideVerifyBanner(page);
            const answered = page.waitForResponse("**/api/v1/auth/providers");
            await page.goto("/acceso");
            await answered;
            await expect(googleButton(page)).toHaveCount(0);
            await expect(page.locator("zx-google-access")).toBeHidden();
            await fillLogin(page, user.email, user.password);
            await page.getByRole("button", { name: "Entrar a Zaldeo" }).click();
            await expect(greeting(page, user)).toBeVisible();
        });
    }

    for (const theme of ["light", "dark"] as const) {
        test(`botón según la guía de marca, sin recursos externos y sin desbordar (${theme})`, async ({
            page,
            baseURL,
        }) => {
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            const origins = new Set<string>();
            page.on("request", (sent) => {
                origins.add(new URL(sent.url()).origin);
            });
            for (const [query, label, lead] of [
                ["", "Continuar con Google", "Ingresa con Google o con tu correo para revisar tus cuentas y saldos."],
                [
                    "?modo=registro",
                    "Registrarse con Google",
                    "Empieza con Google o con tu correo para organizar tus cuentas y las de tu hogar.",
                ],
            ] as const) {
                await page.goto(`/acceso${query}`);
                const button = googleButton(page);
                await expect(button).toHaveText(label);
                await expect(page.locator("#access-panel h2 + p")).toHaveText(lead);
                const divider = page.locator("zx-google-access p");
                await expect(divider).toHaveText("o con tu correo");
                await expectTouchTarget(button, { axis: "height", minimum: 44 });
                const submit = page.locator('#acceso-card button[type="submit"]');
                const email = page.getByLabel("Correo electrónico");
                const gap = (page.viewportSize()?.width ?? 0) < 768 ? 20 : 24;
                await expect
                    .poll(async () => {
                        const [own, line, field, main] = [
                            await button.boundingBox(),
                            await divider.boundingBox(),
                            await email.boundingBox(),
                            await submit.boundingBox(),
                        ];
                        return own && line && field && main
                            ? {
                                  width: Math.abs(own.width - main.width) <= 1,
                                  gap: Math.round(line.y - own.y - own.height),
                                  above: line.y + line.height < field.y,
                              }
                            : null;
                    })
                    .toEqual({ width: true, gap, above: true });
                await expect
                    .poll(() =>
                        button.locator("img").evaluate((image: HTMLImageElement) => ({
                            loaded: image.complete && image.naturalWidth > 0,
                            size: [image.offsetWidth, image.offsetHeight],
                            gap: Math.round(
                                (image.nextElementSibling as HTMLElement).offsetLeft -
                                    image.offsetLeft -
                                    image.offsetWidth,
                            ),
                        })),
                    )
                    .toEqual({ loaded: true, size: [20, 20], gap: 10 });
                const style = await button.evaluate((el) => {
                    const css = getComputedStyle(el);
                    return {
                        background: css.backgroundColor,
                        color: css.color,
                        border: `${css.borderTopWidth} ${css.borderTopColor}`,
                        font: `${css.fontWeight} ${css.fontSize}/${css.lineHeight} ${css.fontFamily}`,
                    };
                });
                expect(style).toEqual({
                    ...(theme === "light"
                        ? {
                              background: "rgb(255, 255, 255)",
                              color: "rgb(31, 31, 31)",
                              border: "1px rgb(116, 119, 117)",
                          }
                        : {
                              background: "rgb(19, 19, 20)",
                              color: "rgb(227, 227, 227)",
                              border: "1px rgb(142, 145, 143)",
                          }),
                    font: '500 14px/20px "Google Sans", sans-serif',
                });
                expect(contrast(style.color, style.background)).toBeGreaterThanOrEqual(4.5);
                await expect.poll(() => page.evaluate(() => document.fonts.check('500 14px "Google Sans"'))).toBe(true);
                await noOverflow(page);
            }
            expect([...origins]).toEqual([new URL(baseURL ?? "").origin]);
        });
    }

    test("las cuatro paletas no cambian los colores de Google, solo el anillo de foco", async ({ page }) => {
        await page.goto("/acceso");
        const button = googleButton(page);
        await expect(button).toBeVisible();
        await page.keyboard.press("Tab");
        await button.focus();
        const colors = new Set<string>();
        const rings = new Set<string>();
        for (const palette of ["bosque", "marino", "arcilla", "ciruela"]) {
            await page.evaluate((value) => {
                document.documentElement.setAttribute("data-palette", value);
            }, palette);
            // El color cambia con transición: se espera a que termine.
            await page.waitForTimeout(500);
            const seen = await button.evaluate((el) => {
                const css = getComputedStyle(el);
                return {
                    brand: [css.backgroundColor, css.color, css.borderTopColor].join(" "),
                    ring: css.boxShadow,
                };
            });
            colors.add(seen.brand);
            rings.add(seen.ring);
        }
        expect(colors.size).toBe(1);
        expect(rings.size).toBe(4);
    });

    test("el botón entra con el fundido del sistema y lo acorta con movimiento reducido", async ({ page }) => {
        const duration = () =>
            page.locator("zx-google-access > div").evaluate((el) => getComputedStyle(el).animationDuration);
        await page.goto("/acceso");
        await expect(googleButton(page)).toBeVisible();
        expect(await duration()).toBe("0.18s");
        await page.emulateMedia({ reducedMotion: "reduce" });
        // Con movimiento reducido el sistema deja un fundido breve, sin desplazamiento.
        await expect.poll(duration).toBe("0.1s");
    });

    test("se usa con teclado: el foco pasa de la pestaña al botón e Intro sale a Google", async ({ page }) => {
        await page.goto("/acceso");
        await expect(googleButton(page)).toBeVisible();
        await page.getByRole("tab", { name: "Iniciar sesión" }).focus();
        await page.keyboard.press("Tab");
        await expect(googleButton(page)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("heading", { name: "Google de pruebas" })).toBeVisible();
    });
});
