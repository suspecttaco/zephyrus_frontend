import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { goToProfile, greeting, mockUnreadCount, signIn, signOut } from "./support/access";
import { expectTouchTarget } from "./support/geometry";
import { answerGoogle, googleButton, newGoogleAccount, signInWithGoogle, type GoogleAccount } from "./support/google";
import { confirmEmail, registerViaApi, TEST_PASSWORD, uniqueEmail, type TestUser } from "./support/users";

const LINK = "Vincular Google";
const UNLINK = "Desvincular Google";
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
    const dialog = page.getByRole("dialog", { name: LINK });
    await dialog.getByLabel(PASSWORD, { exact: true }).fill(TEST_PASSWORD);
    await googleButton(page).click();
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
        await expect(section(page)).toContainText("Entra con tu cuenta de Google además de tu contraseña.");
        await link(page, account);
        await expect(page.getByText("Vinculaste tu cuenta de Google.")).toBeVisible();
        await expect(page).toHaveURL("/perfil");
        await expect(section(page)).toContainText("Google vinculado");
        await expect(section(page)).toContainText(account.email);
        await expect(section(page)).toContainText(/Vinculado el \d{1,2} \p{L}+ \d{4}/u);
        await page.reload();
        await expect(page.getByText("Vinculaste tu cuenta de Google.")).toHaveCount(0);

        await signOut(page, user);
        await googleButton(page).click();
        await answerGoogle(page, account);
        await expect(greeting(page, user)).toBeVisible();

        await goToProfile(page);
        await page.getByRole("link", { name: UNLINK }).click();
        const dialog = page.getByRole("dialog", { name: UNLINK });
        await expect(dialog).toContainText(
            `Dejarás de poder entrar con ${account.email}. Seguirás entrando con tu correo y contraseña.`,
        );
        const password = dialog.getByLabel(PASSWORD, { exact: true });
        await expect(password).toBeFocused();
        await password.fill("clave-equivocada-1");
        await dialog.getByRole("button", { name: "Desvincular" }).click();
        await expect(dialog).toContainText("La contraseña actual no es correcta.");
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

    test("sin contraseña no se desvincula: se ofrece crearla", async ({ page }) => {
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
        await page.getByRole("link", { name: UNLINK }).click();
        const dialog = page.getByRole("dialog", { name: UNLINK });
        await expect(dialog).toContainText(
            "Antes de desvincular Google, crea una contraseña para no quedarte sin acceso.",
        );
        await expect(dialog.getByLabel(PASSWORD)).toHaveCount(0);
        await dialog.getByRole("button", { name: "Crear contraseña" }).click();
        await expect(page.getByRole("dialog", { name: "Crear contraseña" })).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(1);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/perfil");
        expect(sent).toEqual([]);
    });

    test("sin correo confirmado pide confirmarlo antes de vincular", async ({ page, request }) => {
        const user = await profile(page, request, false);
        await page.getByRole("link", { name: LINK }).click();
        const dialog = page.getByRole("dialog", { name: LINK });
        await expect(dialog).toContainText(`Para vincular Google, primero confirma tu correo ${user.email}.`);
        await expect(dialog.getByTestId("resend-verification")).toBeVisible();
        await expect(dialog.getByLabel(PASSWORD)).toHaveCount(0);
        await expect(googleButton(page)).toHaveCount(0);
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
            const dialog = page.getByRole("dialog", { name: LINK });
            await expect(dialog.getByLabel(PASSWORD, { exact: true })).toBeFocused();
            await expectTouchTarget(googleButton(page), { axis: "height", minimum: 44 });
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

test.describe("el apartado del código aparece con transición", () => {
    const motion = (page: Page) =>
        page
            .locator("zx-reveal")
            .filter({ has: page.locator("zx-email-code-field") })
            .evaluate((el) => {
                const css = getComputedStyle(el);
                return `${css.animationName} ${css.animationDuration}`;
            });

    // Los altos de cada fotograma se anotan desde que el contenedor entra en la página.
    async function recordHeights(page: Page): Promise<void> {
        await page.evaluate(() => {
            const heights: number[] = [];
            Object.assign(window, { revealHeights: heights });
            const sample = () => {
                const field = document.querySelector("zx-email-code-field");
                const box = field?.closest("zx-reveal");
                if (box) {
                    heights.push(box.getBoundingClientRect().height);
                }
                if (heights.length < 60) {
                    requestAnimationFrame(sample);
                }
            };
            requestAnimationFrame(sample);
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
