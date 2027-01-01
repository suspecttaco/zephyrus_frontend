import { expect, test, type Page, type Route } from "@playwright/test";
import {
    SESSION_KEY,
    fillRegister,
    goToProfile,
    openRegister,
    signIn,
    signOut,
    storedSession,
    trackConsole,
    greeting,
} from "./support/access";
import {
    advanceToRenewal,
    countRequests,
    isRenewal,
    LIVE_COOKIE,
    REFRESH_COOKIE,
    REFRESH_URL,
    refreshCookie,
    renewalCalls,
    REVOKE_URL,
    rotate,
} from "./support/session";
import { newUser, registerViaApi } from "./support/users";

const UNAUTHORIZED = { error: { code: "unauthorized", message: "Unauthorized" } };

function isApi(url: string, suffix: string): boolean {
    return new URL(url).pathname === `/api/v1${suffix}`;
}

test.describe("cookie de renovación", () => {
    test("el login emite zx_refresh HttpOnly y SameSite=Strict, sin refreshToken en la respuesta ni en el almacenamiento", async ({
        page,
        context,
        request,
    }) => {
        const messages = trackConsole(page);
        const user = await registerViaApi(request);
        await page.goto("/acceso");
        expect(await page.evaluate(() => "locks" in navigator && typeof BroadcastChannel === "function")).toBe(true);
        const loginResponse = page.waitForResponse((response) => isApi(response.url(), "/auth/login"));
        await signIn(page, user);
        const response = await loginResponse;
        expect(response.request().postDataJSON()).toMatchObject({ refreshTransport: "cookie" });
        const body = (await response.json()) as Record<string, unknown>;
        expect("refreshToken" in body).toBe(false);
        const setCookie = (await response.allHeaders())["set-cookie"] ?? "";
        expect(setCookie).toContain(`${REFRESH_COOKIE}=`);
        expect(setCookie).toContain("HttpOnly");
        expect(setCookie).toContain("SameSite=Strict");
        expect(setCookie).toContain("Path=/api/v1/auth");

        const cookie = (await context.cookies()).find((item) => item.name === REFRESH_COOKIE);
        expect(cookie?.httpOnly).toBe(true);
        expect(cookie?.sameSite).toBe("Strict");
        expect(cookie?.path).toBe("/api/v1/auth");
        const value = cookie?.value ?? "";
        expect(value.length).toBeGreaterThan(0);

        const visible = await page.evaluate(
            ({ name, key }) => ({
                documentCookie: document.cookie,
                session: sessionStorage.getItem(key) ?? "",
                local: JSON.stringify(Object.entries(localStorage)),
                names: document.cookie.includes(name),
            }),
            { name: REFRESH_COOKIE, key: SESSION_KEY },
        );
        expect(visible.names).toBe(false);
        expect(visible.documentCookie.includes(value)).toBe(false);
        expect(visible.session.includes(value)).toBe(false);
        expect(visible.local.includes(value)).toBe(false);
        expect(messages.some((message) => message.includes(value))).toBe(false);
    });

    test("el registro también emite la cookie y no devuelve refreshToken", async ({ page, context }) => {
        const user = newUser();
        await openRegister(page);
        await fillRegister(page, user);
        const registerResponse = page.waitForResponse((response) => isApi(response.url(), "/auth/register"));
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        const response = await registerResponse;
        expect(response.request().postDataJSON()).toMatchObject({ refreshTransport: "cookie" });
        expect("refreshToken" in ((await response.json()) as Record<string, unknown>)).toBe(false);
        await expect(greeting(page, user)).toBeVisible();
        const cookie = (await context.cookies()).find((item) => item.name === REFRESH_COOKIE);
        expect(cookie?.httpOnly).toBe(true);
        expect(cookie?.sameSite).toBe("Strict");
    });
});

test.describe("renovación", () => {
    test("rotación proactiva: una sola llamada 200, cookie y token nuevos, sin aviso ni navegación", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await page.clock.install();
        await signIn(page, user);
        const calls = renewalCalls(page);
        const before = { cookie: await refreshCookie(context), session: await storedSession(page) };
        await rotate(page);
        await expect
            .poll(async () => (await storedSession(page))?.accessToken !== before.session?.accessToken)
            .toBe(true);
        const after = { cookie: await refreshCookie(context), session: await storedSession(page) };
        expect(calls.count()).toBe(1);
        expect(after.cookie !== null && after.cookie !== before.cookie).toBe(true);
        expect(after.session?.accessToken !== before.session?.accessToken).toBe(true);
        const me = await request.get("/api/v1/auth/me", {
            headers: { Authorization: `Bearer ${after.session?.accessToken ?? ""}` },
        });
        expect(me.status()).toBe(200);
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("status")).toHaveCount(0);
        await expect(greeting(page, user)).toBeVisible();
    });

    test("un 401 simulado renueva una vez y repite la petición con el Bearer nuevo sin navegar", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await goToProfile(page);
        const calls = renewalCalls(page);
        const authorizations: string[] = [];
        let attempts = 0;
        await page.route("**/api/v1/usuarios/*", async (route) => {
            if (route.request().method() !== "PATCH") {
                await route.fallback();
                return;
            }
            attempts += 1;
            authorizations.push((await route.request().allHeaders())["authorization"] ?? "");
            if (attempts === 1) {
                await route.fulfill({ status: 401, json: UNAUTHORIZED });
            } else {
                await route.continue();
            }
        });
        await page.getByLabel("Nombre completo").fill("Ana María Renovada");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByRole("status").filter({ hasText: "Perfil actualizado." })).toBeVisible();
        expect(attempts).toBe(2);
        expect(calls.count()).toBe(1);
        expect(authorizations[0] !== authorizations[1]).toBe(true);
        expect(authorizations.every((value) => value.startsWith("Bearer "))).toBe(true);
        await expect(page).toHaveURL("/perfil");
        await expect(page.locator("#profile-name")).toHaveText("Ana María Renovada");
    });

    test("tres peticiones paralelas con 401 producen una sola renovación y las tres terminan", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const calls = renewalCalls(page);
        const held: Route[] = [];
        let served = 0;
        await page.route("**/api/v1/**", async (route) => {
            const { pathname } = new URL(route.request().url());
            if (
                pathname === "/api/v1/health" ||
                pathname.startsWith("/api/v1/auth/") ||
                pathname.startsWith("/api/v1/grupohogares") ||
                pathname.startsWith("/api/v1/novedades") ||
                served >= 3
            ) {
                await route.fallback();
                return;
            }
            served += 1;
            held.push(route);
            if (held.length === 3) {
                await Promise.all(held.map((item) => item.fulfill({ status: 401, json: UNAUTHORIZED })));
            }
        });
        const completed = new Set<string>();
        page.on("response", (response) => {
            const { pathname } = new URL(response.url());
            if (
                response.status() === 200 &&
                pathname !== "/api/v1/health" &&
                !pathname.startsWith("/api/v1/auth/") &&
                !pathname.startsWith("/api/v1/grupohogares") &&
                !pathname.startsWith("/api/v1/novedades") &&
                pathname.startsWith("/api/v1/")
            ) {
                completed.add(pathname);
            }
        });
        await page.goto("/cortes");
        await expect.poll(() => completed.size).toBe(3);
        await expect(page).toHaveURL("/cortes");
        expect(served).toBe(3);
        expect(calls.count()).toBe(1);
    });

    test("restauración: una pestaña nueva entra por la cookie sin /auth/me y recargar no renueva", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const other = await context.newPage();
        const me = countRequests(other, "GET", "/api/v1/auth/me");
        const renewals = renewalCalls(other);
        await other.goto("/");
        await expect(greeting(other, user)).toBeVisible();
        expect(renewals.count()).toBe(1);
        expect(me.count()).toBe(0);
        await other.reload();
        await expect(greeting(other, user)).toBeVisible();
        expect(renewals.count()).toBe(1);
        expect(me.count()).toBe(1);
        await expect(page).toHaveURL("/");
        await expect(greeting(page, user)).toBeVisible();
    });

    test("sin cookie, la renovación proactiva recibe 400 y termina en /acceso?motivo=expirada", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await page.clock.install();
        await signIn(page, user, { remember: true });
        await context.clearCookies({ name: REFRESH_COOKIE });
        const response = page.waitForResponse((candidate) => isRenewal(candidate.url(), candidate.request().method()));
        await advanceToRenewal(page);
        expect((await response).status()).toBe(400);
        await expect(page).toHaveURL("/acceso?motivo=expirada");
        await expect(page.getByRole("status")).toContainText("Tu sesión expiró. Inicia sesión de nuevo.");
        expect(await storedSession(page)).toBeNull();
    });

    test("un 409 simulado en la primera renovación se reintenta y la sesión se conserva", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await page.clock.install();
        await signIn(page, user);
        const before = await refreshCookie(context);
        let attempts = 0;
        await page.route(`**${REFRESH_URL}`, async (route) => {
            attempts += 1;
            if (attempts === 1) {
                await route.fulfill({ status: 409, json: { error: { code: "conflict", message: "Conflict" } } });
            } else {
                await route.continue();
            }
        });
        const second = page.waitForResponse(
            (response) => isRenewal(response.url(), response.request().method()) && attempts === 2,
        );
        await advanceToRenewal(page);
        expect((await second).status()).toBe(200);
        expect(attempts).toBe(2);
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("status")).toHaveCount(0);
        expect((await refreshCookie(context)) !== before).toBe(true);
    });

    test("un 429 simulado conserva la sesión, no vuelve a llamar y la petición muestra «demasiados intentos»", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await goToProfile(page);
        const calls = renewalCalls(page);
        await page.route(`**${REFRESH_URL}`, async (route) => {
            await route.fulfill({
                status: 429,
                headers: { "Retry-After": "120" },
                json: { error: { code: "too_many_requests", message: "Too many login attempts" } },
            });
        });
        await page.route("**/api/v1/usuarios/*", async (route) => {
            if (route.request().method() === "PATCH") {
                await route.fulfill({ status: 401, json: UNAUTHORIZED });
            } else {
                await route.fallback();
            }
        });
        await page.getByLabel("Nombre completo").fill("Ana María Limitada");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(
            page.getByRole("alert").filter({ hasText: "Demasiados intentos. Espera 120 segundos" }),
        ).toBeVisible();
        await expect(page).toHaveURL("/perfil");
        expect(calls.count()).toBe(1);
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByRole("alert").filter({ hasText: "Demasiados intentos" })).toBeVisible();
        expect(calls.count()).toBe(1);
        expect((await storedSession(page))?.accessToken).toBeTruthy();
    });
});

test.describe("cierre de sesión", () => {
    test("llama a /auth/logout y /auth/refresh-token/revoke, borra la cookie y revoca token y familia", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const token = (await storedSession(page))?.accessToken ?? "";
        const oldCookie = (await refreshCookie(context)) ?? "";
        const logout = page.waitForResponse((response) => isApi(response.url(), "/auth/logout"));
        const revoke = page.waitForResponse((response) => new URL(response.url()).pathname === REVOKE_URL);
        await signOut(page, user);
        await expect(page).toHaveURL("/acceso");
        expect((await logout).status()).toBe(204);
        expect((await revoke).status()).toBe(204);
        expect(await storedSession(page)).toBeNull();
        expect(await refreshCookie(context)).toBeNull();
        const me = await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${token}` } });
        expect(me.status()).toBe(401);
        const renew = await request.post(REFRESH_URL, { data: { refreshToken: oldCookie } });
        expect(renew.status()).toBe(401);
    });

    test("otra pestaña del mismo navegador termina en /acceso al cerrar sesión", async ({ page, context, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const other = await context.newPage();
        await other.goto("/");
        await expect(greeting(other, user)).toBeVisible();
        await signOut(page, user);
        await expect(page).toHaveURL("/acceso");
        await expect(other).toHaveURL("/acceso");
        expect(await storedSession(other)).toBeNull();
    });

    test("con /logout rechazado por token vencido, /revoke deja la familia revocada", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const oldCookie = (await refreshCookie(context)) ?? "";
        await page.route("**/api/v1/auth/logout", async (route) => {
            await route.fulfill({ status: 401, json: UNAUTHORIZED });
        });
        const revoke = page.waitForResponse((response) => new URL(response.url()).pathname === REVOKE_URL);
        await signOut(page, user);
        await expect(page).toHaveURL("/acceso");
        expect((await revoke).status()).toBe(204);
        const renew = await request.post(REFRESH_URL, { data: { refreshToken: oldCookie } });
        expect(renew.status()).toBe(401);
        expect(await refreshCookie(context)).toBeNull();
    });
});

async function expectNoLiveCookie(page: Page): Promise<void> {
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === LIVE_COOKIE)).toBe(false);
}

test.describe("marcadores", () => {
    test("el cierre de sesión borra zx.session, zx.refresh-hint y zx_live", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        expect(await page.evaluate(() => localStorage.getItem("zx.refresh-hint"))).toBe("browser");
        expect((await page.context().cookies()).some((cookie) => cookie.name === LIVE_COOKIE)).toBe(true);
        await signOut(page, user);
        await expect(page).toHaveURL("/acceso");
        expect(await page.evaluate(() => localStorage.getItem("zx.refresh-hint"))).toBeNull();
        await expectNoLiveCookie(page);
    });
});
