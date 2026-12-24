import { expect, test } from "@playwright/test";
import { signIn, storedSession } from "./support/access";
import { advanceToRenewal, apiRefresh, bodyLogin, refreshCookie, rotate } from "./support/session";
import { newUser, registerViaApi } from "./support/users";

const GRACE_MS = 3500;

test.describe("reuso del refresh token", () => {
    test("un token consumido presentado tras la gracia da 401, mata la familia y la pestaña termina en motivo=terminada", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        // Sin canal en vivo: su 401 renovaría en vuelo y el salto de reloj agotaría el límite de esa petición.
        await page.routeWebSocket(/\/api\/v1\/ws/, () => undefined);
        await page.clock.install();
        await signIn(page, user);
        const consumed = (await refreshCookie(context)) ?? "";
        await rotate(page);
        const current = (await refreshCookie(context)) ?? "";
        const lastToken = (await storedSession(page))?.accessToken ?? "";
        expect(current !== consumed).toBe(true);

        await new Promise((resolve) => setTimeout(resolve, GRACE_MS));
        expect((await apiRefresh(request, consumed)).status()).toBe(401);
        expect((await apiRefresh(request, current)).status()).toBe(401);
        const me = await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${lastToken}` } });
        expect(me.status()).toBe(401);

        await advanceToRenewal(page);
        await expect(page).toHaveURL(/\/acceso\?motivo=terminada/);
        await expect(page.getByRole("status")).toContainText(
            "Tu sesión ya no es válida: pudo cerrarse por inactividad o desde otro dispositivo. Inicia sesión de nuevo.",
        );
        expect(await storedSession(page)).toBeNull();
        expect(await refreshCookie(context)).toBeNull();
    });
});

test.describe("gracia 409 (API)", () => {
    test("dos renovaciones simultáneas con el mismo token dan 200 y 409 sin matar la familia", async ({ request }) => {
        const user = await registerViaApi(request, newUser());
        const { refreshToken } = await bodyLogin(request, user);
        const [first, second] = await Promise.all([
            apiRefresh(request, refreshToken),
            apiRefresh(request, refreshToken),
        ]);
        const statuses = [first.status(), second.status()].sort();
        expect(statuses).toEqual([200, 409]);
        const winner = first.status() === 200 ? first : second;
        const child = ((await winner.json()) as { refreshToken: string }).refreshToken;
        expect((await apiRefresh(request, child)).status()).toBe(200);
    });
});

test.describe("tope de sesiones (API)", () => {
    test("al iniciar sesión 11 veces la primera ya no puede renovar y la 2.ª y la 11.ª siguen", async ({ request }) => {
        const user = await registerViaApi(request, newUser());
        const tokens: string[] = [];
        for (let index = 0; index < 11; index++) {
            tokens.push((await bodyLogin(request, user)).refreshToken);
        }
        expect((await apiRefresh(request, tokens[0] ?? "")).status()).toBe(401);
        expect((await apiRefresh(request, tokens[1] ?? "")).status()).toBe(200);
        expect((await apiRefresh(request, tokens[10] ?? "")).status()).toBe(200);
    });
});
