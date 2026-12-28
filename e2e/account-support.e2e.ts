import { expect, test, type APIRequestContext, type Page, type Route } from "@playwright/test";
import { isDesktop, mockUnreadCount, signIn } from "./support/access";
import { TARGET_ID, actAsSystemAdmin, backend, mockAdminApi, simUser, threeUsers } from "./support/admin";
import { expectTouchTarget } from "./support/geometry";
import { idOf } from "./support/groups";
import { registerViaApi, type TestUser } from "./support/users";

const WIDTHS = [360, 412, 768, 1280];
const REASON = "Perdió el acceso a su buzón anterior";
const LONG_EMAIL = `${"persona.con.un.correo.larguisimo.".repeat(4)}@example.com`;

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function expectNoOverflowAtEveryWidth(page: Page): Promise<void> {
    const original = page.viewportSize();
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await expect.poll(() => overflow(page), { message: `ancho ${String(width)}` }).toBeLessThanOrEqual(0);
    }
    if (original) {
        await page.setViewportSize(original);
    }
}

interface SupportState {
    requests: Record<string, unknown>[];
    posts: { path: string; body: unknown }[];
    deletes: string[];
}

function supportRequest(adminId: string, email: string, patch: Record<string, unknown> = {}) {
    return {
        id: "44444444-4444-4444-8444-444444444401",
        kind: "email_change",
        status: "AWAITING_CONFIRMATION",
        reason: REASON,
        user: { id: TARGET_ID, name: "Luis Prueba", email },
        requestedBy: { id: adminId, name: "Ana Prueba" },
        newEmail: "nuevo@example.com",
        createdAt: "2026-12-16T15:00:00.000Z",
        expiresAt: "2026-12-18T15:00:00.000Z",
        confirmedAt: null,
        appliesAt: null,
        closedAt: null,
        cancelledBy: null,
        failureReason: null,
        ...patch,
    };
}

async function mockSupport(page: Page, adminId: string, email: string): Promise<SupportState> {
    const state: SupportState = { requests: [], posts: [], deletes: [] };
    const open = () => state.requests.find((item) => item["status"] === "AWAITING_CONFIRMATION") ?? null;
    await page.route(/\/api\/v1\/soporte\//, async (route: Route) => {
        const request = route.request();
        const { pathname } = new URL(request.url());
        if (request.method() === "DELETE") {
            state.deletes.push(pathname);
            state.requests = state.requests.map((item) => ({ ...item, status: "CANCELLED", cancelledBy: "ADMIN" }));
            await route.fulfill({ status: 204 });
        } else if (request.method() === "POST") {
            state.posts.push({ path: pathname, body: request.postDataJSON() });
            const change = pathname.endsWith("/cambio-correo");
            const created = supportRequest(
                adminId,
                email,
                change ? {} : { kind: "password_link", status: "PENDING", newEmail: null },
            );
            if (change) {
                state.requests = [created];
            }
            await route.fulfill({ status: change ? 201 : 202, json: created });
        } else if (pathname.includes("/usuarios/")) {
            await route.fulfill({
                json: {
                    id: TARGET_ID,
                    name: "Luis Prueba",
                    email,
                    emailVerified: true,
                    hasPassword: true,
                    googleLinked: false,
                    mailEnabled: true,
                    blockedReason: null,
                    openRequest: open(),
                },
            });
        } else {
            await route.fulfill({
                json: { data: state.requests, page: 1, limit: 20, total: state.requests.length, totalPages: 1 },
            });
        }
    });
    return state;
}

async function adminSession(page: Page, request: APIRequestContext, email = "luis@example.com") {
    const user = await registerViaApi(request);
    const id = await idOf(request, user);
    const me = simUser({ id, email: user.email, name: user.name, role: "SYSTEM_ADMIN" });
    const users = threeUsers(me).map((item) => (item.id === TARGET_ID ? { ...item, email } : item));
    await actAsSystemAdmin(page);
    await mockAdminApi(page, backend(users));
    const state = await mockSupport(page, id, email);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return { user, state };
}

const accountPath = `/administracion/soporte/${TARGET_ID}`;

test.describe("Soporte en Administración (administrador simulado)", () => {
    test("desde «Usuarios» se abre la ficha y se envía el enlace de contraseña con el teclado", async ({
        page,
        request,
    }) => {
        const { state } = await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        const support = page.getByRole("link", { name: "Soporte para Luis Prueba" });
        if (!isDesktop(page)) {
            await expectTouchTarget(support);
        }
        await support.focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(accountPath);
        await expect(page).toHaveTitle("Soporte · Administración · Zaldeo");
        await expect(page.getByRole("tab", { name: "Soporte" })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId("support-account")).toContainText("Correo confirmado");

        const open = page.getByRole("button", { name: "Enviar enlace de contraseña" });
        await open.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByLabel("Motivo")).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(open).toBeFocused();

        await open.click();
        await expect(dialog).toContainText("luis@example.com");
        await expect(dialog.locator("input[type=password]")).toHaveCount(0);
        const submit = dialog.getByRole("button", { name: "Enviar enlace" });
        await expect(submit).toHaveAttribute("aria-disabled", "true");
        await dialog.getByLabel("Motivo").fill(REASON);
        await dialog.getByText("Verifiqué su identidad").click();
        if (!isDesktop(page)) {
            await expectTouchTarget(submit);
        }
        await submit.dblclick();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByText("Enlace en camino a luis@example.com")).toBeVisible();
        expect(state.posts).toEqual([
            {
                path: `/api/v1/soporte/usuarios/${TARGET_ID}/enlace-contrasena`,
                body: { reason: REASON, identityVerified: true },
            },
        ]);
        await expect(open).toBeFocused();
        const stored = await page.evaluate(() =>
            JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]),
        );
        expect(stored).not.toContain(REASON);
    });

    test("cambiar correo pide la contraseña propia, crea la solicitud y se cancela desde el historial", async ({
        page,
        request,
    }) => {
        const { user, state } = await adminSession(page, request);
        await page.goto(accountPath);
        await page.getByRole("button", { name: "Cambiar correo" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByTestId("email-change-notice")).toContainText("24 horas para cancelar");
        await dialog.getByLabel("Correo nuevo").fill("nuevo@example.com");
        await dialog.getByLabel("Motivo").fill(REASON);
        await dialog.getByText("Verifiqué su identidad").click();
        await dialog.getByLabel("Tu contraseña actual").fill(user.password);
        await dialog.getByRole("button", { name: "Crear solicitud" }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByText("Solicitud creada. nuevo@example.com debe confirmarla en 48 horas")).toBeVisible();
        expect(state.posts[0]?.body).toEqual({
            newEmail: "nuevo@example.com",
            reason: REASON,
            identityVerified: true,
            currentPassword: user.password,
        });
        await expect(page.getByTestId("open-request")).toContainText("Esperando confirmación");
        await expect(page.getByRole("button", { name: "Cambiar correo" })).toHaveAttribute("aria-disabled", "true");
        await expect(page.getByTestId("email-blocked-reason")).toHaveText("Ya hay un cambio en curso");

        await page.getByRole("tab", { name: "Soporte" }).click();
        await expect(page).toHaveURL("/administracion/soporte");
        const cancel = page.getByRole("button", { name: "Cancelar solicitud" });
        if (!isDesktop(page)) {
            await expectTouchTarget(cancel);
        }
        await cancel.click();
        const confirm = page.getByRole("alertdialog", { name: "¿Cancelar la solicitud?" });
        await confirm.getByRole("button", { name: "Cancelar solicitud" }).click();
        await expect(page.getByText("Solicitud cancelada.")).toBeVisible();
        await expect(page.getByTestId("request-status")).toHaveText("Cancelado");
        await expect(cancel).toHaveCount(0);
        expect(state.deletes).toHaveLength(1);
    });

    test("cuatro pestañas, historial, ficha y diálogos con correos largos no desbordan en ningún ancho", async ({
        page,
        request,
    }) => {
        const { state } = await adminSession(page, request, LONG_EMAIL);
        state.requests = [supportRequest("admin", LONG_EMAIL, { newEmail: LONG_EMAIL })];
        await page.goto("/administracion/soporte");
        await expect(page.getByRole("tab")).toHaveCount(4);
        await expect(page.getByTestId("support-request")).toHaveCount(1);
        if (!isDesktop(page)) {
            await expectTouchTarget(page.getByRole("tab", { name: "Soporte" }), { axis: "height" });
            await expectTouchTarget(page.getByTestId("refresh"), { axis: "height" });
        }
        await expectNoOverflowAtEveryWidth(page);
        await page.goto(accountPath);
        await expect(page.getByTestId("support-account")).toBeVisible();
        await expectNoOverflowAtEveryWidth(page);
        await page.getByRole("button", { name: "Enviar enlace de contraseña" }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expectNoOverflowAtEveryWidth(page);
        await page.goto("/administracion/usuarios");
        await expect(page.getByTestId("user-row")).toHaveCount(3);
        await expectNoOverflowAtEveryWidth(page);
    });

    test("con movimiento reducido los diálogos solo se funden", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await adminSession(page, request);
        await page.goto(accountPath);
        await page.getByRole("button", { name: "Enviar enlace de contraseña" }).click();
        const animation = await page
            .locator("zx-password-link-dialog")
            .evaluate((element) => getComputedStyle(element).animationName);
        expect(animation).toBe("zx-fade-in");
    });
});

test.describe("páginas de los enlaces de correo", () => {
    for (const [path, endpoint, title, action] of [
        ["/confirmar-correo-nuevo", "confirm", "Confirma tu correo nuevo", "Confirmar correo"],
        ["/cancelar-cambio-correo", "cancel", "¿Cancelar el cambio de correo?", "Cancelar cambio"],
    ] as const) {
        test(`${path}: no llama al abrir, quita el token y el backend rechaza uno inventado`, async ({ page }) => {
            const posts: string[] = [];
            page.on("request", (sent) => {
                if (sent.url().includes("/api/v1/auth/email-change")) {
                    posts.push(sent.method());
                }
            });
            await page.goto(`${path}#token=${"a".repeat(43)}`);
            await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
            await expect(page).toHaveURL(path);
            const button = page.getByRole("button", { name: action });
            await expectTouchTarget(button, { axis: "height" });
            expect(posts).toEqual([]);
            await expectNoOverflowAtEveryWidth(page);
            const response = page.waitForResponse(`**/api/v1/auth/email-change/${endpoint}`);
            await button.focus();
            await page.keyboard.press("Enter");
            expect((await response).status()).toBe(422);
            const heading = page.getByRole("heading", { level: 1, name: "Este enlace ya no sirve" });
            await expect(heading).toBeFocused();
            expect(posts).toEqual(["POST"]);
        });
    }

    test("confirmar muestra la fecha de aplicación y cancelar, el consejo", async ({ page }) => {
        await page.route("**/api/v1/auth/email-change/confirm", (route) =>
            route.fulfill({ json: { appliesAt: "2026-12-29T18:30:00.000Z" } }),
        );
        await page.route("**/api/v1/auth/email-change/cancel", (route) => route.fulfill({ status: 204 }));
        await page.goto("/confirmar-correo-nuevo#token=abc");
        await page.getByRole("button", { name: "Confirmar correo" }).click();
        await expect(page.getByRole("heading", { level: 1, name: "Correo confirmado" })).toBeVisible();
        await expect(page.getByText("El cambio se aplicará a partir del 29 dic 2026, 12:30.")).toBeVisible();
        await expectNoOverflowAtEveryWidth(page);
        await page.goto("/cancelar-cambio-correo#token=abc");
        await page.getByRole("button", { name: "Cancelar cambio" }).click();
        await expect(page.getByRole("heading", { level: 1, name: "Cambio cancelado" })).toBeVisible();
        await expect(page.getByText("Si no pediste este cambio, cambia tu contraseña.")).toBeVisible();
    });

    test("privacidad explica el soporte", async ({ request }) => {
        const body = (await (await request.get("/privacidad.html")).text()).replace(/\s+/g, " ");
        expect(body).toContain("Nunca ve ni elige tu contraseña.");
        expect(body).toContain("solicitudes de soporte y sesiones");
    });
});

test.describe("aviso al titular", () => {
    async function withPending(page: Page, user: TestUser): Promise<{ deletes: () => number }> {
        let pending: object | null = {
            newEmailMasked: "n***@example.com",
            status: "SCHEDULED",
            appliesAt: "2026-12-29T18:30:00.000Z",
            createdAt: "2026-12-28T12:00:00.000Z",
        };
        let deletes = 0;
        await page.route("**/api/v1/auth/email-change", async (route) => {
            if (route.request().method() === "DELETE") {
                deletes += 1;
                pending = null;
                await route.fulfill({ status: 204 });
            } else {
                await route.fulfill({ json: { pending } });
            }
        });
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        return { deletes: () => deletes };
    }

    test("sale en todas las pantallas sin desbordar y «Cancelar cambio» lo retira", async ({ page, request }) => {
        const state = await withPending(page, await registerViaApi(request));
        const banner = page.getByRole("region", { name: "Hay un cambio de correo en curso" });
        for (const path of ["/", "/cuentas", "/perfil"]) {
            await page.goto(path);
            await expect(banner).toContainText("n***@example.com");
            await expect(banner).toContainText("Se aplicará a partir del");
            await expectNoOverflowAtEveryWidth(page);
        }
        const cancel = banner.getByRole("button", { name: "Cancelar cambio" });
        if (!isDesktop(page)) {
            await expectTouchTarget(cancel, { axis: "height" });
        }
        await cancel.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog", { name: "¿Cancelar el cambio de correo?" });
        await dialog.getByRole("button", { name: "Volver" }).click();
        await expect(dialog).toHaveCount(0);
        await expect(cancel).toBeFocused();
        expect(state.deletes()).toBe(0);
        await cancel.click();
        await dialog.getByRole("button", { name: "Cancelar cambio" }).click();
        await expect(page.getByText("Cambio de correo cancelado")).toBeVisible();
        await expect(banner).toHaveCount(0);
        await expect(page.locator("main")).toBeFocused();
        expect(state.deletes()).toBe(1);
    });

    test("sin solicitud, con el backend real, no hay aviso ni hueco", async ({ page, request }) => {
        await mockUnreadCount(page, 0);
        const read = page.waitForResponse("**/api/v1/auth/email-change");
        await signIn(page, await registerViaApi(request));
        expect((await read).status()).toBe(200);
        await expect(page.locator("zx-email-change-banner")).toBeHidden();
        await expect(page.getByTestId("email-change-banner")).toHaveCount(0);
    });
});
