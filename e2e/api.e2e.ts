import { expect, test } from "@playwright/test";

test.describe("API por el proxy", () => {
    test("GET /api/v1/health responde 200 con el JSON de salud", async ({ request }) => {
        const response = await request.get("/api/v1/health");
        expect(response.status()).toBe(200);
        const body = (await response.json()) as { status: string };
        expect(["ok", "degraded"]).toContain(body.status);
    });

    test("GET /api/v1/auth/me sin token devuelve el formato de error del backend", async ({ request }) => {
        const response = await request.get("/api/v1/auth/me");
        expect(response.status()).toBe(401);
        expect(response.headers()["content-type"]).toContain("application/json");
        expect(response.headers()["x-request-id"]).toBeTruthy();
        const body = (await response.json()) as { error: { code: string; message: string } };
        expect(body.error.code).toBe("unauthorized");
        expect(typeof body.error.message).toBe("string");
    });

    test("una ruta inexistente de /api no devuelve el HTML de Angular", async ({ request }) => {
        const response = await request.get("/api/v1/ruta-que-no-existe");
        expect(response.headers()["content-type"]).toContain("application/json");
        const body = (await response.json()) as { error: { code: string } };
        expect(["unauthorized", "not_found"]).toContain(body.error.code);
    });
});
