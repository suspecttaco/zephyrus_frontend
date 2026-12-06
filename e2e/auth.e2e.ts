import { expect, test } from "@playwright/test";
import {
    fillLogin,
    fillRegister,
    openLogin,
    openRegister,
    SESSION_KEY,
    signIn,
    storedSession,
    trackConsole,
} from "./support/access";
import { newUser, registerViaApi } from "./support/users";

const ENGLISH = /\b(Must be|Required|Invalid|Unknown field|The value|at least|at most)\b/;

test.describe("registro", () => {
    test("crea la cuenta, entra al inicio con el nombre y el rol Miembro, y la recarga conserva la sesión", async ({
        page,
    }) => {
        const user = newUser();
        const messages = trackConsole(page);
        await openRegister(page);
        await fillRegister(page, user);
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page).toHaveURL("/");
        await expect(page).toHaveTitle("Inicio · Zephyrus");
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
        await expect(page.getByText(user.email)).toBeVisible();
        await expect(page.getByText("Miembro", { exact: true })).toBeVisible();
        const session = await storedSession(page);
        expect(session?.accessToken.split(".")).toHaveLength(3);
        expect(session?.expiresAt).toBeGreaterThan(Date.now());
        expect(page.url()).not.toContain(session?.accessToken ?? "x");
        await page.reload();
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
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
    test("login correcto y cierre: vuelve a /acceso, borra la sesión y revoca el token", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await expect(page).toHaveURL("/");
        const session = await storedSession(page);
        expect(session).not.toBeNull();
        const token = session?.accessToken ?? "";
        const logout = page.waitForResponse((response) => response.url().endsWith("/auth/logout"));
        await page.getByRole("button", { name: "Cerrar sesión" }).click();
        await expect(page).toHaveURL("/acceso");
        expect(await storedSession(page)).toBeNull();
        expect((await logout).status()).toBe(204);
        const me = await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${token}` } });
        expect(me.status()).toBe(401);
        await page.goto("/");
        await expect(page).toHaveURL("/acceso");
    });

    test("credenciales inválidas: aviso, contraseña vacía y enfocada, correo conservado", async ({ page }) => {
        const user = newUser();
        await openLogin(page);
        await fillLogin(page, user.email, "otra-clave-9");
        await page.getByRole("button", { name: "Entrar", exact: true }).click();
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
        await page.getByRole("button", { name: "Entrar", exact: true }).click();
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
            await expect(page.getByRole("heading", { name: "Zephyrus" })).toBeVisible();
            const overflow = await page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(overflow).toBeLessThanOrEqual(0);
        });
    }

    test("objetivos táctiles de 44 px, etiquetas enlazadas y foco visible", async ({ page }) => {
        await openLogin(page);
        const targets = [
            page.getByRole("tab", { name: "Iniciar sesión" }),
            page.getByRole("tab", { name: "Crear cuenta" }),
            page.getByLabel("Correo electrónico"),
            page.getByLabel("Contraseña", { exact: true }),
            page.getByRole("button", { name: "Mostrar contraseña" }),
            page.getByRole("button", { name: "Entrar", exact: true }),
        ];
        for (const target of targets) {
            const box = await target.boundingBox();
            expect(box?.height ?? 0, await target.evaluate((el) => el.outerHTML.slice(0, 60))).toBeGreaterThanOrEqual(
                44,
            );
        }
        expect((await targets[4]?.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(44);
        await page.getByLabel("Correo electrónico").focus();
        const ring = await page.getByLabel("Correo electrónico").evaluate((el) => getComputedStyle(el).boxShadow);
        expect(ring).toContain("rgb(0, 55, 176)");
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Contraseña", { exact: true })).toBeFocused();
        await page.keyboard.press("Tab");
        const toggleRing = await page
            .getByRole("button", { name: "Mostrar contraseña" })
            .evaluate((el) => getComputedStyle(el).boxShadow);
        expect(toggleRing).toContain("rgb(0, 55, 176)");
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
