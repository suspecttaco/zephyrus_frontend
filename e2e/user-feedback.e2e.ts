import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { isDesktop, mockUnreadCount, openMoreSheet, signIn } from "./support/access";
import { actAsSystemAdmin, backend, mockAdminApi, simUser, threeUsers } from "./support/admin";
import { expectTouchTarget } from "./support/geometry";
import { idOf } from "./support/groups";
import { registerViaApi, type TestUser } from "./support/users";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
};

const WIDTHS = [360, 412, 768, 1280];
const LONG_WORD = "x".repeat(120);

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const sendModal = (page: Page) => page.getByRole("dialog", { name: "Enviar comentario" });
const messageBox = (page: Page) => page.getByLabel("Tu comentario");

async function loggedIn(page: Page, request: APIRequestContext): Promise<TestUser> {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return user;
}

async function openFromNav(page: Page): Promise<void> {
    if (isDesktop(page)) {
        await page.getByRole("button", { name: /^Menú de cuenta de / }).click();
        await page
            .getByRole("dialog", { name: "Menú de cuenta" })
            .getByRole("link", { name: "Enviar comentario" })
            .click();
    } else {
        const sheet = await openMoreSheet(page);
        await sheet.getByRole("link", { name: "Enviar comentario" }).click();
    }
    await expect(sendModal(page)).toBeVisible();
}

test.describe("enviar un comentario (backend real)", () => {
    test("desde una pantalla con query manda el cuerpo del contrato, avisa y vuelve a la misma vista", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await page.goto("/movimientos?vista=plazos");
        await openFromNav(page);
        await expect(page).toHaveURL(/\/movimientos\(modal:comentario\)\?vista=plazos$/);
        const modal = sendModal(page);
        await expect(modal.getByRole("radio", { name: "Problema" })).toHaveAttribute("aria-checked", "true");
        await expect(modal.getByTestId("feedback-notice")).toBeVisible();
        await modal.getByRole("radio", { name: "Idea" }).click();
        await messageBox(page).fill("  Sería útil exportar los plazos.\nGracias.  ");
        const sent = page.waitForRequest(
            (candidate) => candidate.url().endsWith("/api/v1/comentarios") && candidate.method() === "POST",
        );
        await modal.getByRole("button", { name: "Enviar" }).click();
        const outgoing = await sent;
        expect(outgoing.postDataJSON()).toEqual({
            type: "IDEA",
            message: "Sería útil exportar los plazos.\nGracias.",
            page: "/movimientos",
            appVersion: version,
            screenWidth: page.viewportSize()?.width,
            screenHeight: page.viewportSize()?.height,
        });
        expect((await outgoing.response())?.status()).toBe(201);
        await expect(page.getByText("Comentario enviado. Gracias.")).toBeVisible();
        await expect(modal).toBeHidden();
        await expect(page).toHaveURL(/\/movimientos\?vista=plazos$/);
    });

    test("con el texto corto no envía y muestra el error bajo el campo", async ({ page, request }) => {
        await loggedIn(page, request);
        const posts: string[] = [];
        page.on("request", (candidate) => {
            if (candidate.url().includes("/api/v1/comentarios")) {
                posts.push(candidate.method());
            }
        });
        await openFromNav(page);
        await messageBox(page).fill("corto");
        await sendModal(page).getByRole("button", { name: "Enviar" }).click();
        await expect(sendModal(page).getByText("Escribe al menos 10 caracteres.")).toBeVisible();
        await expect(messageBox(page)).toBeFocused();
        expect(posts).toEqual([]);
    });

    test("un lector también puede abrirlo", async ({ page, request }) => {
        const user = await registerViaApi(request);
        for (const path of ["**/api/v1/auth/login", "**/api/v1/auth/me"]) {
            await page.route(path, async (route) => {
                const response = await route.fetch();
                const body = (await response.json()) as { role?: string; user?: { role?: string } };
                if (body.user) {
                    body.user.role = "READER";
                } else {
                    body.role = "READER";
                }
                await route.fulfill({ response, json: body });
            });
        }
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        await openFromNav(page);
        await expect(sendModal(page).getByRole("button", { name: "Enviar" })).toBeEnabled();
    });

    test("429: conserva el texto, bloquea «Enviar» y muestra la cuenta atrás", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.route("**/api/v1/comentarios", async (route) => {
            await route.fulfill({
                status: 429,
                headers: { "Retry-After": "75" },
                json: { error: { code: "too_many_requests", message: "Too many requests." } },
            });
        });
        await openFromNav(page);
        await messageBox(page).fill("Un comentario que no cabe todavía");
        const send = sendModal(page).getByRole("button", { name: "Enviar" });
        await send.click();
        await expect(sendModal(page).getByText("Llegaste al límite de envíos.")).toBeVisible();
        await expect(sendModal(page).getByTestId("retry-clock")).toHaveText(/^01:\d\d$/);
        await expect(send).toHaveAttribute("aria-disabled", "true");
        await expect(messageBox(page)).toHaveValue("Un comentario que no cabe todavía");
    });

    test("con texto escrito, cerrar, Escape y «atrás» piden confirmación; sin texto cierra", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        const confirm = page.getByRole("alertdialog", { name: "¿Descartar el comentario?" });
        await openFromNav(page);
        await page.keyboard.press("Escape");
        await expect(sendModal(page)).toBeHidden();
        await expect(confirm).toBeHidden();

        await openFromNav(page);
        await messageBox(page).fill("Algo que no quiero perder");
        await page.keyboard.press("Escape");
        await expect(confirm).toContainText("Lo que escribiste no se ha enviado.");
        await confirm.getByRole("button", { name: "Seguir escribiendo" }).click();
        await expect(messageBox(page)).toHaveValue("Algo que no quiero perder");
        await page.goBack();
        await expect(confirm).toBeVisible();
        await confirm.getByRole("button", { name: "Seguir escribiendo" }).click();
        await expect(sendModal(page)).toBeVisible();
        await sendModal(page).getByRole("button", { name: "Cancelar" }).click();
        await confirm.getByRole("button", { name: "Descartar" }).click();
        await expect(sendModal(page)).toBeHidden();
        await expect(page).not.toHaveURL(/modal:/);
    });

    test("la URL directa abre el modal y se cierra sobre Inicio", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.goto("/(modal:comentario)");
        await expect(sendModal(page)).toBeVisible();
        await sendModal(page).getByRole("button", { name: "Cerrar" }).click();
        await expect(sendModal(page)).toBeHidden();
        await expect(page).toHaveURL(/\/$/);
    });

    test("al cerrar, el foco vuelve a quien lo abrió y la app vuelve a ser accesible", async ({ page, request }) => {
        await loggedIn(page, request);
        await openFromNav(page);
        await sendModal(page).getByRole("button", { name: "Cerrar" }).click();
        await expect(sendModal(page)).toBeHidden();
        const opener = isDesktop(page)
            ? page.getByRole("button", { name: /^Menú de cuenta de / })
            : page.getByRole("button", { name: "Más" });
        await expect(opener).toBeFocused();
        await expect(page.locator("zx-root")).not.toHaveAttribute("aria-hidden", "true");
    });

    test("sin desbordamiento y con objetivos de 44 px a 360, 412, 768 y 1280 px", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.goto("/(modal:comentario)");
        const modal = sendModal(page);
        await expect(modal).toBeVisible();
        await messageBox(page).fill(LONG_WORD);
        for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 800 });
            await expect.poll(() => overflow(page), { message: `${String(width)} px` }).toBeLessThanOrEqual(0);
            const box = await modal.boundingBox();
            expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
            expect(await messageBox(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
            if (width < 768) {
                for (const name of ["Problema", "Idea", "Otro"]) {
                    await expectTouchTarget(modal.getByRole("radio", { name }), { axis: "height" });
                }
                await expectTouchTarget(modal.getByRole("button", { name: "Enviar" }), { axis: "height" });
                await expectTouchTarget(modal.getByRole("button", { name: "Cancelar" }), { axis: "height" });
            }
        }
    });
});

interface SimFeedback {
    id: string;
    type: "BUG" | "IDEA" | "OTHER";
    message: string;
    page: string | null;
    appVersion: string | null;
    userAgent: string | null;
    screenWidth: number | null;
    screenHeight: number | null;
    status: "NEW" | "READ" | "RESOLVED";
    createdAt: string;
    statusChangedAt: string | null;
    author: { id: string; name: string; email: string };
}

function simFeedback(index: number, patch: Partial<SimFeedback> = {}): SimFeedback {
    return {
        id: `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`,
        type: "BUG",
        message: `Comentario número ${String(index)} sobre los reportes.`,
        page: "/reportes",
        appVersion: "1.3.0",
        userAgent: "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile",
        screenWidth: 412,
        screenHeight: 915,
        status: "NEW",
        createdAt: new Date(Date.UTC(2026, 11, 20 - index, 15, 30)).toISOString(),
        statusChangedAt: null,
        author: { id: "11111111-1111-4111-8111-111111111103", name: "Luis Prueba", email: "luis@example.com" },
        ...patch,
    };
}

const SEED = () => [
    simFeedback(1, {
        message: `Primera línea\n<b>no es negrita</b>\n${"texto largo ".repeat(40)}${LONG_WORD}`,
        author: {
            id: "11111111-1111-4111-8111-111111111104",
            name: "Persona con un nombre larguísimo de prueba",
            email: `correo.muy.largo.${"a".repeat(60)}@example.com`,
        },
    }),
    simFeedback(2, { type: "IDEA", userAgent: "A".repeat(280) }),
    simFeedback(3, { type: "OTHER", status: "READ" }),
];

async function adminWithFeedback(page: Page, request: APIRequestContext) {
    const user = await registerViaApi(request);
    const me = simUser({ id: await idOf(request, user), email: user.email, name: user.name, role: "SYSTEM_ADMIN" });
    const items = SEED();
    const patches: unknown[] = [];
    await actAsSystemAdmin(page);
    await mockAdminApi(page, backend(threeUsers(me)));
    await page.route(/\/api\/v1\/comentarios(\?.*)?$/, async (route) => {
        const query = new URL(route.request().url()).searchParams;
        const limit = Number(query.get("limit") ?? 20);
        const matching = items
            .filter((item) => !query.has("estado") || item.status === query.get("estado"))
            .filter((item) => !query.has("tipo") || item.type === query.get("tipo"))
            .sort((a, b) => (query.get("order") === "asc" ? 1 : -1) * a.createdAt.localeCompare(b.createdAt));
        await route.fulfill({
            json: {
                data: matching.slice(0, limit),
                page: 1,
                limit,
                total: matching.length,
                totalPages: Math.ceil(matching.length / limit),
            },
        });
    });
    await page.route(/\/api\/v1\/comentarios\/[^/?]+$/, async (route) => {
        const id = route.request().url().split("/").at(-1);
        const item = items.find((candidate) => candidate.id === id);
        const body = route.request().postDataJSON() as { status: SimFeedback["status"] };
        patches.push(body);
        if (!item) {
            await route.fulfill({ status: 404, json: { error: { code: "not_found", message: "x" } } });
            return;
        }
        item.status = body.status;
        await route.fulfill({ json: item });
    });
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return { patches };
}

const commentsTab = (page: Page) => page.getByRole("tab", { name: /^Comentarios/ });
const cards = (page: Page) => page.getByTestId("feedback-card");

test.describe("Administración: comentarios (administrador simulado)", () => {
    test("el contador se ve desde «Usuarios»; la pestaña lista, filtra y expande texto plano", async ({
        page,
        request,
    }) => {
        await adminWithFeedback(page, request);
        await page.goto("/administracion/usuarios");
        await expect(commentsTab(page)).toHaveAccessibleName("Comentarios, 2 nuevos");
        await expect(page.getByTestId("section-tab-badge")).toHaveText("2");
        await commentsTab(page).click();
        await expect(page).toHaveURL(/\/administracion\/comentarios$/);
        await expect(page).toHaveTitle("Comentarios · Administración · Zaldeo");
        await expect(cards(page)).toHaveCount(3);
        await expect(page.getByTestId("feedback-total")).toHaveText("3 comentarios");

        const first = cards(page).first();
        await expect(first.getByTestId("message")).toContainText("<b>no es negrita</b>");
        await expect(first.getByTestId("message").locator("b")).toHaveCount(0);
        await first.getByRole("button", { name: "Ver completo" }).click();
        await expect(first.getByTestId("message")).toContainText(LONG_WORD);
        await first.getByText("Detalles técnicos").click();
        await expect(first).toContainText("412 × 915 px");

        await page.getByRole("group", { name: "Tipo" }).getByRole("button", { name: "Ideas" }).click();
        await expect(page).toHaveURL(/tipo=IDEA/);
        await expect(cards(page)).toHaveCount(1);
        await page.getByRole("group", { name: "Estado" }).getByRole("button", { name: "Resueltos" }).click();
        await expect(page.getByText("No hay comentarios con esos filtros.")).toBeVisible();
        await page.getByRole("button", { name: "Quitar filtros" }).click();
        await expect(cards(page)).toHaveCount(3);
    });

    test("cambiar el estado envía PATCH, confirma, actualiza el contador y saca la fila del filtro", async ({
        page,
        request,
    }) => {
        const { patches } = await adminWithFeedback(page, request);
        await page.goto("/administracion/comentarios?estado=NEW");
        await expect(cards(page)).toHaveCount(2);
        const status = cards(page)
            .filter({ hasText: "Comentario número 2" })
            .getByRole("radiogroup", { name: "Estado del comentario de Luis Prueba" });
        await status.getByRole("radio", { name: "Leído" }).click();
        await expect(page.getByText("Comentario marcado como leído.")).toBeVisible();
        await expect(cards(page)).toHaveCount(1);
        await expect(page.getByTestId("section-tab-badge")).toHaveText("1");
        expect(patches).toEqual([{ status: "READ" }]);
    });

    test("con el teclado el foco sigue en el control después de cambiar el estado", async ({ page, request }) => {
        await adminWithFeedback(page, request);
        await page.goto("/administracion/comentarios");
        const card = cards(page).filter({ hasText: "Comentario número 2" });
        await card.getByRole("radio", { name: "Nuevo" }).focus();
        await page.keyboard.press("ArrowRight");
        await expect(card.getByTestId("status-badge")).toContainText("Leído");
        await expect(card.getByRole("radio", { name: "Leído" })).toBeFocused();
    });

    test("sin desbordamiento y con objetivos de 44 px a 360, 412, 768 y 1280 px", async ({ page, request }) => {
        await adminWithFeedback(page, request);
        await page.goto("/administracion/comentarios");
        await expect(cards(page)).toHaveCount(3);
        const first = cards(page).first();
        await first.getByRole("button", { name: "Ver completo" }).click();
        for (const card of await cards(page).all()) {
            await card.getByText("Detalles técnicos").click();
        }
        for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 800 });
            await expect.poll(() => overflow(page), { message: `${String(width)} px` }).toBeLessThanOrEqual(0);
            for (const card of await cards(page).all()) {
                expect(await card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
            }
            if (width < 768) {
                await expectTouchTarget(commentsTab(page), { axis: "height" });
                await expectTouchTarget(first.getByRole("button", { name: "Ocultar" }), { axis: "height" });
                await expectTouchTarget(first.getByRole("radio", { name: "Resuelto" }), { axis: "height" });
                await expectTouchTarget(first.locator("summary"), { axis: "height" });
                await expectTouchTarget(page.getByRole("button", { name: "Ideas" }), { axis: "height" });
                await expectTouchTarget(page.getByTestId("order-toggle"), { axis: "height" });
                await expectTouchTarget(page.getByTestId("refresh"), { axis: "height" });
            }
        }
    });

    for (const reduced of [false, true]) {
        test(`las filas y el texto expandido se animan${reduced ? " sin desplazamientos ni escalas" : ""}`, async ({
            page,
            request,
        }) => {
            await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
            await adminWithFeedback(page, request);
            await page.goto("/administracion/comentarios");
            const row = page.getByTestId("feedback-list").locator("li").first();
            expect(await row.evaluate((el) => getComputedStyle(el).animationName)).toBe(
                reduced ? "zx-fade-in" : "zx-toast-in",
            );
            const first = cards(page).first();
            await first.getByRole("button", { name: "Ver completo" }).click();
            await expect(first.getByTestId("message")).toHaveCSS("animation-name", "zx-fade-in");
        });
    }
});
