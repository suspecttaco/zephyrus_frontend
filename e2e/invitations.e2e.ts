import { expect, test, type Page } from "@playwright/test";
import {
    fillLogin,
    fillRegister,
    greeting,
    hideVerifyBanner,
    mockUnreadCount,
    openLogin,
    signIn,
} from "./support/access";
import { expectTouchTarget } from "./support/geometry";
import { continueWithGoogle, newGoogleAccount } from "./support/google";
import { groupsApi } from "./support/groups";
import { newUser, registerViaApi, type TestUser } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const UNAVAILABLE = "Esta invitación no está disponible.";

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const storedCode = (page: Page) => page.evaluate(() => sessionStorage.getItem("zx.invitation"));
const pending = (page: Page) => page.getByRole("list", { name: "Invitaciones pendientes" }).getByRole("listitem");
const preview = (page: Page) => page.getByRole("heading", { name: "Te invitaron a Familia Gómez" });
const accept = (page: Page) => page.getByRole("button", { name: "Aceptar y unirme" });

async function home(request: Request, page: Page) {
    const ana = await registerViaApi(request, newUser("Ana Gómez"));
    const api = await groupsApi(request, ana);
    const group = await api.create("Familia Gómez");
    await mockUnreadCount(page, 0);
    return { ana, api, group };
}

// Ninguna petición propia puede llevar el código en la dirección; solo en el cuerpo de consultar y aceptar.
function watchCode(page: Page, code: string): string[] {
    const leaks: string[] = [];
    const bare = code.replaceAll("-", "");
    const has = (text: string) => text.includes(code) || text.includes(bare);
    page.on("request", (sent) => {
        const url = new URL(sent.url());
        const own = url.pathname.startsWith("/api/");
        if (own && has(sent.url())) {
            leaks.push(`url ${sent.url()}`);
        }
        const body = sent.postData() ?? "";
        if (own && has(body) && !/\/invitaciones\/(consultar|aceptar)$/.test(url.pathname)) {
            leaks.push(`cuerpo ${url.pathname}`);
        }
    });
    page.on("console", (message) => {
        if (has(message.text())) {
            leaks.push(`consola ${message.type()}`);
        }
    });
    return leaks;
}

async function expectNoTrace(page: Page, code: string): Promise<void> {
    expect(page.url()).not.toContain(code);
    expect(await page.title()).not.toContain(code);
    const persisted = await page.evaluate(() =>
        JSON.stringify([
            Object.entries(localStorage),
            document.cookie,
            history.state,
            sessionStorage.getItem("zx.google-flow"),
        ]),
    );
    expect(persisted).not.toContain(code);
}

async function arrive(page: Page, code: string): Promise<void> {
    await hideVerifyBanner(page);
    await page.goto(`/invitacion#codigo=${code}`);
    await expect(page).toHaveURL("/invitacion");
}

async function signInFrom(page: Page, user: TestUser): Promise<void> {
    await fillLogin(page, user.email, user.password);
    await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
}

async function expectJoined(page: Page, groupId: string): Promise<void> {
    await expect(toast(page, "Ya formas parte de Familia Gómez.")).toBeVisible();
    await expect(page).toHaveURL(`/grupo/${groupId}`);
    await expect(page.getByTestId("header-meta")).toHaveText("2 miembros · División equitativa por defecto");
    expect(await storedCode(page)).toBeNull();
}

test.describe("invitar y revocar", () => {
    test("crea una invitación, copia el código y el enlace, la lista la muestra y al revocarla deja de servir", async ({
        page,
        context,
        request,
    }) => {
        const { ana, api, group } = await home(request, page);
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await signIn(page, ana);
        await page.goto(`/grupo/${group.id}/ajustes`);
        await expect(page.getByText("No hay invitaciones pendientes.")).toBeVisible();
        await page.getByTestId("invite-member").click();
        const modal = page.getByRole("dialog", { name: "Invitar al hogar" });
        await expect(modal.getByRole("radio", { name: /^Miembro/ })).toBeChecked();
        await modal.getByRole("radio", { name: /^Lector/ }).check();
        await modal.getByRole("button", { name: "Crear invitación" }).click();
        await expect(modal.getByRole("heading", { name: "Invitación lista" })).toBeFocused();
        const code = await modal.getByLabel("Código").inputValue();
        expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
        const link = `${new URL(page.url()).origin}/invitacion#codigo=${code}`;
        await expect(modal.getByLabel("Enlace")).toHaveValue(link);
        await expect(modal).toContainText("Solo se muestra ahora. Si lo pierdes, revócala y crea otra.");
        await modal.getByRole("button", { name: "Copiar código" }).click();
        await expect(
            page.getByRole("region", { name: "Avisos", includeHidden: true }).getByText("Copiado."),
        ).toBeVisible();
        await expect(modal.getByTestId("invite-announcement")).toHaveText("Copiado.");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
        await modal.getByRole("button", { name: "Copiar enlace" }).click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(link);
        for (const name of ["Copiar enlace", "Copiar código", "Listo"]) {
            await expectTouchTarget(modal.getByRole("button", { name }), { axis: "height" });
        }
        for (const width of [360, 412, 768, 1280]) {
            await page.setViewportSize({ width, height: 900 });
            await expect(modal.getByLabel("Enlace")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const clipped = await modal.getByLabel("Enlace").evaluate((el) => el.scrollWidth - el.clientWidth);
            expect(clipped).toBeLessThanOrEqual(0);
        }
        await modal.getByRole("button", { name: "Listo" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(pending(page)).toHaveCount(1);
        await expect(pending(page)).toContainText("Lector");
        await expect(pending(page)).toContainText("Creada por ti");
        await expectNoTrace(page, code);
        expect(await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)))).not.toContain(code);

        const revoke = pending(page).getByRole("button", { name: /^Revocar la invitación 1 del/ });
        await revoke.click();
        const confirm = page.getByRole("alertdialog");
        await confirm.getByRole("button", { name: "Cancelar" }).click();
        await expect(revoke).toBeFocused();
        await revoke.click();
        await expect(confirm).toContainText("El enlace y el código dejarán de funcionar.");
        await confirm.getByRole("button", { name: "Revocar" }).click();
        await expect(toast(page, "Invitación revocada.")).toBeVisible();
        await expect(page.getByText("No hay invitaciones pendientes.")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Invitaciones pendientes" })).toBeFocused();
        const guest = await registerViaApi(request, newUser("Beto"));
        const token = await groupsApi(request, guest);
        const response = await request.post("/api/v1/invitaciones/consultar", {
            headers: { Authorization: `Bearer ${token.token}` },
            data: { code },
        });
        expect(response.status()).toBe(404);
        expect(await api.members(group.id)).toHaveLength(1);
    });
});

test("privacidad explica las invitaciones y lleva la fecha del cambio", async ({ request }) => {
    const body = (await (await request.get("/privacidad.html")).text()).replace(/\s+/g, " ");
    expect(body).toContain("Última actualización: 29 de diciembre de 2026.");
    expect(body).toContain(
        "Quien tenga un código vigente y haya iniciado sesión ve el nombre del hogar y el de quien invita",
    );
    expect(body).toContain("al aceptar, los miembros del hogar ven tu nombre y tu correo.");
    expect(body).toContain("Las invitaciones vencidas se borran.");
});

test.describe("llegar con un código", () => {
    test("sin cuenta: el enlace sobrevive al registro, se ve antes de aceptar y nada lo filtra", async ({
        page,
        request,
    }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id);
        const guest = newUser("Luis Pérez");
        const leaks = watchCode(page, code);
        await arrive(page, code);
        await expect(
            page.getByText("Tienes una invitación a un hogar. Inicia sesión o crea tu cuenta para ver de quién es."),
        ).toBeVisible();
        await expectNoTrace(page, code);
        await page.getByRole("link", { name: "Crear cuenta" }).click();
        await expect(page).toHaveURL("/acceso?modo=registro&retorno=%2Finvitacion");
        await expect(page.getByText("Al entrar verás tu invitación.")).toBeVisible();
        await fillRegister(page, guest);
        await page.locator("#access-panel button[type=submit]").click();
        await expect(page).toHaveURL("/invitacion");
        await expect(preview(page)).toBeVisible();
        await expect(page.getByText("Ana Gómez te invita como Miembro.")).toBeVisible();
        await expect(page.getByText("Los miembros del hogar verán tu nombre y tu correo.")).toBeVisible();
        expect(await api.members(group.id)).toHaveLength(1);
        await expectTouchTarget(accept(page), { axis: "height" });
        await accept(page).click();
        await expectJoined(page, group.id);
        await expectNoTrace(page, code);
        await page.goBack();
        expect(page.url()).not.toContain("/invitacion");
        expect(leaks).toEqual([]);
    });

    test("con Google: el código sobrevive a la ida y vuelta", async ({ page, request }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id);
        const leaks = watchCode(page, code);
        await arrive(page, code);
        await page.getByRole("link", { name: "Iniciar sesión" }).click();
        await expect(page.getByText("Al entrar verás tu invitación.")).toBeVisible();
        await continueWithGoogle(page, newGoogleAccount());
        await expect(preview(page)).toBeVisible();
        await expect(page).toHaveURL("/invitacion");
        await accept(page).click();
        await expectJoined(page, group.id);
        expect(leaks).toEqual([]);
    });

    test("un Lector acepta el enlace, ve el hogar y puede abandonarlo", async ({ page, request }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id, "READER");
        const rea = await registerViaApi(request, newUser("Rea Díaz"));
        await arrive(page, code);
        await page.getByRole("link", { name: "Iniciar sesión" }).click();
        await signInFrom(page, rea);
        await expect(page.getByText("Lector: solo consulta.")).toBeVisible();
        await accept(page).click();
        await expectJoined(page, group.id);
        await expect(page.getByTestId("register-expense")).toHaveCount(0);
        await page.getByTestId("household-settings").click();
        await expect(page.getByRole("article", { name: "Rea Díaz" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Invitar" })).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Invitaciones pendientes" })).toHaveCount(0);
        await page.getByRole("button", { name: "Abandonar grupo" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Abandonar grupo" }).click();
        await expect(toast(page, "Saliste del grupo.")).toBeVisible();
        expect(await api.members(group.id)).toHaveLength(1);
    });

    test("«Ahora no» olvida el código y cerrar sesión también", async ({ page, request }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id);
        const guest = await registerViaApi(request, newUser("Beto"));
        await signIn(page, guest);
        await page.goto(`/invitacion#codigo=${code}`);
        await expect(preview(page)).toBeVisible();
        await page.getByRole("button", { name: "Ahora no" }).click();
        await expect(page).toHaveURL("/grupo");
        expect(await storedCode(page)).toBeNull();
        expect(await api.members(group.id)).toHaveLength(1);
    });

    test("el código escrito desde «Grupo familiar» lleva a la vista previa y a unirse", async ({ page, request }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id);
        const guest = await registerViaApi(request, newUser("Beto"));
        await signIn(page, guest);
        await page.goto("/grupo");
        await page.getByTestId("join-group-empty").click();
        await expect(page).toHaveURL("/grupo(modal:unirme)");
        const modal = page.getByRole("dialog", { name: "Unirme con un código" });
        await expect(modal.getByLabel("Código de invitación")).toBeFocused();
        await modal.getByRole("button", { name: "Continuar" }).click();
        await expect(modal.getByText("Escribe el código.")).toBeVisible();
        await modal.getByLabel("Código de invitación").fill(code.toLowerCase().replaceAll("-", " "));
        await modal.getByRole("button", { name: "Continuar" }).click();
        await expect(modal.getByRole("heading", { name: "Te invitaron a Familia Gómez" })).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await modal.getByRole("button", { name: "Aceptar y unirme" }).click();
        await expectJoined(page, group.id);
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("desde acceso, «Tengo un código de invitación» guarda el código escrito hasta entrar", async ({
        page,
        request,
    }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id);
        const guest = await registerViaApi(request, newUser("Beto"));
        await openLogin(page);
        await page.getByRole("link", { name: "Tengo un código de invitación" }).click();
        await expect(page).toHaveURL("/invitacion");
        await page.getByLabel("Código de invitación").fill(code);
        await page.getByRole("button", { name: "Continuar" }).click();
        await page.getByRole("link", { name: "Iniciar sesión" }).click();
        await signInFrom(page, guest);
        await expect(preview(page)).toBeVisible();
    });
});

test.describe("errores", () => {
    test("un código que no sirve y uno de quien ya es miembro se explican", async ({ page, request }) => {
        const { ana, api, group } = await home(request, page);
        const code = await api.invite(group.id);
        await signIn(page, ana);
        await page.goto("/invitacion#codigo=ZZZZ-ZZZZ-ZZZZ");
        await expect(page.getByText(UNAVAILABLE)).toBeVisible();
        expect(await storedCode(page)).toBeNull();
        await page.getByLabel("Código de invitación").fill(code);
        await page.getByRole("button", { name: "Continuar" }).click();
        await expect(page.getByRole("heading", { name: "Ya formas parte de este hogar." })).toBeFocused();
        await expect(accept(page)).toHaveCount(0);
        await page.getByRole("button", { name: "Ir a mis grupos" }).click();
        await expect(page).toHaveURL("/grupo");
        await expect(page.getByRole("article", { name: "Familia Gómez" })).toBeVisible();
    });

    test("el freno de intentos y un fallo del servidor conservan el código y ofrecen «Reintentar»", async ({
        page,
        request,
    }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id);
        const guest = await registerViaApi(request, newUser("Beto"));
        await signIn(page, guest);
        // Respuestas simuladas: el freno real está apagado en las e2e.
        let status = 429;
        await page.route("**/api/v1/invitaciones/consultar", async (route) => {
            if (status === 200) {
                await route.fallback();
                return;
            }
            await route.fulfill({
                status,
                headers: status === 429 ? { "Retry-After": "90" } : {},
                json: {
                    error: { code: status === 429 ? "too_many_requests" : "internal_server_error", message: "x" },
                },
            });
        });
        await page.goto(`/invitacion#codigo=${code}`);
        await expect(
            page.getByText("Demasiados intentos con códigos de invitación. Podrás intentarlo en 01:30."),
        ).toBeVisible();
        expect(await storedCode(page)).toContain(code);
        status = 500;
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(page.getByText("Algo salió mal de nuestro lado.")).toBeVisible();
        status = 200;
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(preview(page)).toBeVisible();
    });

    test("con 10 hogares la vista previa avisa y «Aceptar y unirme» queda bloqueado", async ({ page, request }) => {
        const { api, group } = await home(request, page);
        const code = await api.invite(group.id);
        const guest = await registerViaApi(request, newUser("Beto"));
        await signIn(page, guest);
        await page.route("**/api/v1/limites", (route) =>
            route.fulfill({ json: { writes: null, resources: [{ resource: "households", used: 10, limit: 10 }] } }),
        );
        await page.goto(`/invitacion#codigo=${code}`);
        await expect(page.getByTestId("limit-notice")).toContainText(
            "Ya perteneces a 10 hogares, el máximo. Sal de uno para crear o unirte a otro.",
        );
        await expect(accept(page)).toHaveAttribute("aria-disabled", "true");
        await accept(page).click({ force: true });
        expect(await api.members(group.id)).toHaveLength(1);
        await expect(greeting(page, guest)).toHaveCount(0);
    });

    test("con 10 invitaciones pendientes el modal de invitar avisa y bloquea", async ({ page, request }) => {
        const { ana, api, group } = await home(request, page);
        for (let index = 0; index < 10; index++) {
            await api.invite(group.id);
        }
        await signIn(page, ana);
        await page.goto(`/grupo/${group.id}/invitar`);
        const modal = page.getByRole("dialog", { name: "Invitar al hogar" });
        await expect(modal.getByTestId("limit-notice")).toContainText(
            "El hogar llegó al máximo de 10 invitaciones pendientes. Revoca alguna para crear otra.",
        );
        await expect(modal.getByRole("button", { name: "Crear invitación" })).toHaveAttribute("aria-disabled", "true");
    });
});
