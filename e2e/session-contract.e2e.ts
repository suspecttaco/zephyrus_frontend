import { expect, test } from "@playwright/test";
import { loginWithCookie, REFRESH_URL, REVOKE_URL } from "./support/session";
import { registerViaApi } from "./support/users";

test.describe("forma del contrato de renovación (API)", () => {
    test("con la cookie y sin Content-Type la renovación y la revocación responden 415", async ({ request }) => {
        const user = await registerViaApi(request);
        await loginWithCookie(request, user);
        const renew = await request.post(REFRESH_URL);
        expect(renew.status()).toBe(415);
        expect(((await renew.json()) as { error: { code: string } }).error.code).toBe("unsupported_media_type");
        const revoke = await request.post(REVOKE_URL);
        expect(revoke.status()).toBe(415);
    });

    test("con la cookie y un cuerpo JSON {} la renovación responde 200 y rota la cookie", async ({ request }) => {
        const user = await registerViaApi(request);
        await loginWithCookie(request, user);
        const renew = await request.post(REFRESH_URL, { data: {} });
        expect(renew.status()).toBe(200);
        const body = (await renew.json()) as Record<string, unknown>;
        expect("refreshToken" in body).toBe(false);
        expect(typeof body["accessToken"]).toBe("string");
    });

    test("con la cookie y un token en el cuerpo a la vez responde 400", async ({ request }) => {
        const user = await registerViaApi(request);
        await loginWithCookie(request, user);
        const renew = await request.post(REFRESH_URL, { data: { refreshToken: "x".repeat(43) } });
        expect(renew.status()).toBe(400);
    });

    test("sin cookie ni token en el cuerpo responde 400 con el detalle del campo", async ({ playwright, baseURL }) => {
        const bare = await playwright.request.newContext({ baseURL });
        const renew = await bare.post(REFRESH_URL, { data: {} });
        expect(renew.status()).toBe(400);
        const body = (await renew.json()) as { error: { details?: { field: string }[] } };
        expect(body.error.details?.[0]?.field).toBe("refreshToken");
        await bare.dispose();
    });
});
