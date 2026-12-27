import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
    fillLogin,
    goToAccounts,
    goToProfile,
    greeting,
    isDesktop,
    openLogin,
    signIn,
    storedSession,
} from "./support/access";
import { expectTouchTarget } from "./support/geometry";
import {
    EMAIL_CODE_SUBJECT,
    PASSWORD_CODE_SUBJECT,
    RESET_SUBJECT,
    VERIFY_SUBJECT,
    mailedCode,
    mailedLink,
} from "./support/mail";
import { confirmEmail, loginViaApi, registerViaApi, uniqueEmail, type TestUser } from "./support/users";

const NEW_PASSWORD = "otra-clave-2";
const SENT = "Si hay una cuenta con ese correo, te enviamos un enlace.";
const LIMITED = /Ya pediste varios correos\. Vuelve a intentarlo en\s*\d\d:\d\d/;

async function expectNoOverflow(page: Page): Promise<void> {
    await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0);
}

async function verify(page: Page, user: TestUser): Promise<void> {
    await page.goto(await mailedLink(user.email, VERIFY_SUBJECT));
}

async function verifiedUser(page: Page, request: APIRequestContext): Promise<TestUser> {
    const user = await registerViaApi(request);
    await verify(page, user);
    await expect(page.getByRole("heading", { name: "Correo confirmado" })).toBeVisible();
    return user;
}

async function loginStatus(request: APIRequestContext, email: string, password: string): Promise<number> {
    return (await request.post("/api/v1/auth/login", { data: { email, password } })).status();
}

test.describe("aviso y reenvío", () => {
    test("Inicio avisa, el reenvío respeta el 429 real tras el alta y la espera sigue en el perfil", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { banner: true });
        const banner = page.getByTestId("verify-banner");
        await expect(banner.getByRole("heading", { name: "Confirma tu correo" })).toBeVisible();
        await expect(banner).toContainText(user.email);
        await expect(banner).toContainText("Si no ves el enlace, revisa tu carpeta de spam o pídelo.");
        await expect(banner).not.toContainText("Te enviamos");
        await expectNoOverflow(page);
        if (!isDesktop(page)) {
            await expectTouchTarget(banner.getByRole("button", { name: "Ahora no" }));
            await expectTouchTarget(banner.getByTestId("resend-verification"));
        }
        const resend = banner.getByTestId("resend-verification");
        const response = page.waitForResponse("**/api/v1/auth/email-verification");
        await resend.click();
        expect((await response).status()).toBe(429);
        await expect(banner).toContainText(LIMITED);
        await expect(resend).toHaveAttribute("aria-disabled", "true");

        await page.reload();
        await expect(banner).toContainText(LIMITED);
        await goToProfile(page);
        const main = page.getByRole("main");
        await expect(main.getByTestId("email-status")).toContainText("Correo sin confirmar");
        await expect(main).toContainText(LIMITED);
        await expect(main.getByTestId("resend-verification")).toHaveAttribute("aria-disabled", "true");
    });

    test("«Ahora no» oculta el aviso en la pestaña, también tras recargar", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { banner: true });
        await page.getByTestId("verify-banner").getByRole("button", { name: "Ahora no" }).click();
        await expect(page.getByTestId("verify-banner")).toHaveCount(0);
        await page.reload();
        await expect(greeting(page, user)).toBeVisible();
        await expect(page.getByTestId("verify-banner")).toHaveCount(0);
    });
});

test.describe("/verificar-correo", () => {
    test("sin sesión confirma con el correo real y el token no queda en la URL; un enlace inventado no sirve", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await verify(page, user);
        await expect(page.getByRole("heading", { name: "Correo confirmado" })).toBeVisible();
        await expect(page).toHaveURL("/verificar-correo");
        await expectNoOverflow(page);
        await expect(page.getByRole("link", { name: "Iniciar sesión" })).toBeVisible();

        // Desde otra página: cambiar solo el fragmento no vuelve a abrir la pantalla.
        await page.goto("about:blank");
        await page.goto("/verificar-correo#token=inventado");
        await expect(page).toHaveURL("/verificar-correo");
        await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
        await page.reload();
        await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
        await expect(page.getByText("Ábrelo otra vez desde el correo.")).toBeVisible();
    });

    test("con sesión redirige al tablero con el aviso de correo verificado y sin banner", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { banner: true });
        await expect(page.getByTestId("verify-banner")).toBeVisible();
        await verify(page, user);
        await expect(page).toHaveURL("/");
        await expect(page.getByText("Correo confirmado.")).toBeVisible();
        await expect(greeting(page, user)).toBeVisible();
        await expect(page.getByTestId("verify-banner")).toHaveCount(0);
        await goToProfile(page);
        await expect(page.getByTestId("email-status")).toContainText("Correo confirmado");
    });

    test("con un token rechazado y sesión sin confirmar ofrece reenviar", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await page.goto("/verificar-correo#token=inventado");
        await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
        await expect(page.getByTestId("resend-verification")).toBeVisible();
    });
});

test.describe("recuperar y restablecer", () => {
    test("ida y vuelta sin sesión: pedir desde el acceso, abrir el correo, cambiar y entrar", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await openLogin(page);
        await page.getByLabel("Correo electrónico").fill(user.email);
        await page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }).click();
        await expect(page).toHaveURL("/acceso?modo=recuperar");
        await expect(page.getByRole("heading", { name: "Recupera tu contraseña" })).toBeFocused();
        await expect(page.getByRole("tablist")).toHaveCount(0);
        await expect(page.locator("zx-login-form")).toHaveCount(0);
        await expect(page.getByLabel("Correo electrónico")).toHaveValue(user.email);
        await page.getByRole("button", { name: "Enviar enlace" }).click();
        await expect(page.getByText(SENT)).toContainText("spam");
        await expect(page.getByRole("button", { name: "Reenviar correo" })).toHaveAttribute("aria-disabled", "true");
        await expectNoOverflow(page);

        await page.goto(await mailedLink(user.email, RESET_SUBJECT));
        await expect(page.getByRole("heading", { name: "Elige una contraseña nueva" })).toBeVisible();
        await expect(page).toHaveURL("/restablecer-contrasena");
        const field = page.getByLabel("Contraseña nueva");
        await field.fill("corta");
        await page.getByRole("button", { name: "Guardar contraseña" }).click();
        await expect(field).toHaveAttribute("aria-invalid", "true");
        await field.fill(NEW_PASSWORD);
        await page.getByRole("button", { name: "Guardar contraseña" }).click();
        await expect(page).toHaveURL("/acceso?motivo=restablecida");
        await expect(page.getByText("Contraseña cambiada. Inicia sesión con la nueva.")).toBeVisible();
        await fillLogin(page, user.email, NEW_PASSWORD);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(greeting(page, user)).toBeVisible();
    });

    test("un correo sin cuenta recibe la misma respuesta", async ({ page }) => {
        await page.goto("/acceso?modo=recuperar");
        await page.getByLabel("Correo electrónico").fill(uniqueEmail());
        await page.getByRole("button", { name: "Enviar enlace" }).click();
        await expect(page.getByText(SENT)).toBeVisible();
    });

    test("con sesión avisa con cuenta atrás, cierra la sesión y el enlace ya usado ofrece mi perfil o pedir otro", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const asked = await request.post("/api/v1/auth/password-recovery", { data: { email: user.email } });
        expect(asked.status()).toBe(202);
        const link = await mailedLink(user.email, RESET_SUBJECT);
        await page.goto(link);
        await page.getByLabel("Contraseña nueva").fill(NEW_PASSWORD);
        await page.getByRole("button", { name: "Guardar contraseña" }).click();
        await expect(page.getByTestId("closing-clock")).toContainText(/en [1-5] segundos?\./);
        expect(await storedSession(page)).not.toBeNull();
        await expect(page).toHaveURL("/acceso?motivo=restablecida", { timeout: 10_000 });
        expect(await storedSession(page)).toBeNull();

        await page.goto(link);
        await page.getByLabel("Contraseña nueva").fill(NEW_PASSWORD);
        await page.getByRole("button", { name: "Guardar contraseña" }).click();
        await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
        await page.getByRole("link", { name: "Pedir otro enlace" }).click();
        await expect(page).toHaveURL("/acceso?modo=recuperar");
        await expect(page.getByRole("heading", { name: "Recupera tu contraseña" })).toBeVisible();
    });
});

test.describe("sesión iniciada", () => {
    test("cambiar la contraseña conserva la sesión en esta pestaña, en otra y tras recargar", async ({
        context,
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await confirmEmail(request, user);
        await signIn(page, user, { remember: true });
        const other = await context.newPage();
        await other.goto("/");
        await expect(greeting(other, user)).toBeVisible();

        await goToProfile(page);
        await page.getByRole("link", { name: "Cambiar contraseña" }).click();
        const dialog = page.getByRole("dialog", { name: "Cambiar contraseña" });
        await expect(dialog).toContainText("Se cerrarán tus otras sesiones.");
        const current = dialog.getByLabel("Contraseña actual");
        await expect(current).toBeFocused();
        await current.fill("equivocada-9");
        await dialog.getByLabel("Contraseña nueva").fill(NEW_PASSWORD);
        await dialog.getByTestId("submit").click();
        await expect(dialog.getByText("La contraseña actual no es correcta.")).toBeVisible();
        await current.fill(user.password);
        await dialog.getByTestId("submit").click();
        await dialog.getByLabel("Código de 6 dígitos").fill(await mailedCode(user.email, PASSWORD_CODE_SUBJECT));
        await dialog.getByRole("button", { name: "Cambiar contraseña" }).click();
        await expect(page.getByText("Contraseña actualizada.")).toBeVisible();
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL("/perfil");

        const listed = other.waitForResponse(
            (response) => new URL(response.url()).pathname === "/api/v1/cuentas" && response.status() === 200,
        );
        await other.bringToFront();
        await goToAccounts(other);
        await listed;
        await expect(other).toHaveURL("/cuentas");

        await page.bringToFront();
        await page.reload();
        await expect(page.getByRole("heading", { name: "Perfil", level: 1 })).toBeVisible();
        expect(await loginStatus(request, user.email, NEW_PASSWORD)).toBe(200);
    });

    test("el modal pide el enlace, avisa al descartar y es hoja inferior en móvil", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await goToProfile(page);
        await page.getByRole("link", { name: "Cambiar contraseña" }).click();
        const dialog = page.getByRole("dialog", { name: "Cambiar contraseña" });
        await dialog.getByRole("button", { name: /Envíame un enlace/ }).click();
        await expect(dialog.getByText(SENT)).toBeVisible();
        await mailedLink(user.email, RESET_SUBJECT);
        await expectNoOverflow(page);
        if (!isDesktop(page)) {
            const frame = await dialog.locator("zx-modal-frame").boundingBox();
            const height = page.viewportSize()?.height ?? 0;
            await expect
                .poll(async () => {
                    const box = await dialog.locator("zx-modal-frame").boundingBox();
                    return Math.round((box?.y ?? 0) + (box?.height ?? 0));
                })
                .toBe(height);
            expect(Math.round(frame?.width ?? 0)).toBe(page.viewportSize()?.width);
        }
        await dialog.getByLabel("Contraseña actual").fill("algo");
        await page.keyboard.press("Escape");
        const discard = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: "¿Descartar los cambios?" }));
        await expect(discard.first()).toContainText("La contraseña no se ha cambiado.");
    });

    test("cambiar un correo confirmado pide la contraseña y lo deja sin confirmar", async ({ page, request }) => {
        const user = await verifiedUser(page, request);
        await signIn(page, user);
        await goToProfile(page);
        const main = page.getByRole("main");
        const email = main.getByLabel("Correo electrónico");
        await expect(main.getByLabel("Contraseña actual")).toHaveCount(0);
        const next = uniqueEmail();
        await email.fill(next);
        await expect(main.getByText("La pedimos para proteger tu cuenta.")).toBeVisible();
        await email.fill(user.email);
        await expect(main.getByLabel("Contraseña actual")).toHaveCount(0);
        await email.fill(next);
        await main.getByLabel("Contraseña actual").fill("equivocada-9");
        await main.getByRole("button", { name: "Continuar" }).click();
        await expect(main.getByText("La contraseña actual no es correcta.")).toBeVisible();
        await main.getByLabel("Contraseña actual").fill(user.password);
        await main.getByRole("button", { name: "Continuar" }).click();
        await main.getByLabel("Código de 6 dígitos").fill(await mailedCode(user.email, EMAIL_CODE_SUBJECT));
        await main.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(main.getByText("Te enviamos un correo a la dirección nueva.")).toBeVisible();
        await expect(main.getByTestId("email-status")).toContainText("Correo sin confirmar");
        await expect(main.getByLabel("Contraseña actual")).toHaveCount(0);
        await mailedLink(next, VERIFY_SUBJECT);
        await loginViaApi(request, { ...user, email: next });
    });
});

test.describe("documentos legales y presentación", () => {
    test("el acceso y el perfil enlazan los documentos estáticos", async ({ page, request }) => {
        await openLogin(page);
        await page.locator("zx-legal-links").getByRole("link", { name: "Privacidad" }).click();
        await expect(page).toHaveURL("/privacidad.html");
        await expect(page.getByRole("heading", { name: "Política de privacidad" })).toBeVisible();
        const user = await registerViaApi(request);
        await signIn(page, user);
        await goToProfile(page);
        await page.locator("zx-legal-links").getByRole("link", { name: "Condiciones" }).click();
        await expect(page).toHaveURL("/terminos.html");
        await expect(page.getByRole("heading", { name: "Condiciones del servicio" })).toBeVisible();
    });

    for (const theme of ["light", "dark"] as const) {
        test(`las pantallas de enlace y recuperación caben sin desbordar en ${theme} y sin movimiento`, async ({
            page,
        }) => {
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            for (const [url, title] of [
                ["/verificar-correo#token=inventado", "Este enlace ya no sirve"],
                ["/restablecer-contrasena#token=inventado", "Elige una contraseña nueva"],
                ["/acceso?modo=recuperar", "Recupera tu contraseña"],
            ] as const) {
                await page.goto(url);
                await expect(page.getByRole("heading", { name: title })).toBeVisible();
                await expectNoOverflow(page);
                const legal = page.locator("zx-legal-links").getByRole("link", { name: "Condiciones" });
                await expectTouchTarget(legal, { axis: "height" });
                if (theme === "dark") {
                    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
                }
            }
            await expect(page.getByRole("button", { name: "Enviar enlace" })).toBeVisible();
            await expectTouchTarget(page.getByRole("button", { name: "Volver a iniciar sesión" }), { axis: "height" });
        });
    }

    test("el enlace de recuperación del acceso mide al menos 44 px", async ({ page }) => {
        await openLogin(page);
        await expectTouchTarget(page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }), { axis: "height" });
    });
});
