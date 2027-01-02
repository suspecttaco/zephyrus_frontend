import { spacedText } from "@app/testing/dom";
import {
    allByTestId,
    byTestId,
    failure,
    ME_URL,
    must,
    press,
    resetBody,
    sessionAdmin,
    settle,
    setup,
    sleep,
    toastMessages,
    type Env,
} from "../admin-testing";
import { DRAFT_ID, managedNote, managedPage, PUBLISHED_ID, publishedNote } from "./news-admin-fixtures";
import type { ManagedReleaseNote } from "@app/core/release-notes/release-note-model";

const URL = "/api/v1/novedades/gestion";
const item = (id: string) => `${URL}/${id}`;

afterEach(() => {
    resetBody();
});

const lists = (env: Env) => env.http.match((request) => request.url === URL && request.method === "GET");
const cards = (env: Env) => allByTestId(env.root, "news-card");

async function answerList(env: Env, data: ManagedReleaseNote[], patch = {}) {
    const [request] = lists(env);
    request.flush(managedPage(data, patch));
    await settle(env.fixture);
    return request;
}

async function loaded(data = [managedNote(), publishedNote()], url = "/administracion/novedades") {
    const env = await setup({ url });
    await answerList(env, data);
    return env;
}

const dialog = () => document.querySelector<HTMLElement>("zx-confirm-dialog");

async function ask(env: Env, index: number, testId: string) {
    must(byTestId(cards(env)[index], testId)).click();
    await settle(env.fixture);
    return must(dialog());
}

async function accept(env: Env, label: string) {
    press(must(dialog()), label);
    await vi.waitFor(async () => {
        await settle(env.fixture);
        expect(dialog()).toBeNull();
    });
}

async function reply(env: Env, url: string, status: number, body: object | null = null, code?: string) {
    const request = env.http.expectOne(url);
    if (status < 300) {
        request.flush(body, { status, statusText: "ok" });
    } else {
        const { body: error, init } = failure(status, code);
        request.flush(error, init);
    }
    await settle(env.fixture);
    return request;
}

describe("Gestión de novedades: lista (R10, R11)", () => {
    it("pide 20 de la más reciente a la más antigua y pinta las tarjetas con el total", async () => {
        const env = await setup({ url: "/administracion/novedades" });
        expect(spacedText(must(env.root.querySelector("zx-skeleton")))).toContain("Cargando novedades…");
        const request = await answerList(env, [managedNote({ announce: false }), publishedNote()]);
        expect(request.request.params.toString()).toBe("page=1&limit=20&order=desc");
        expect(spacedText(must(byTestId(env.root, "news-total")))).toBe("2 novedades");
        expect(must(byTestId(env.root, "section-tab-novedades")).getAttribute("aria-selected")).toBe("true");
        const [draft, published] = cards(env);
        expect(draft.querySelector("h3")?.textContent.trim()).toBe("16 dic 2026");
        expect(spacedText(must(byTestId(draft, "status-badge")))).toBe("Borrador");
        expect(spacedText(must(byTestId(draft, "silent-badge")))).toBe("Sin aviso");
        expect(byTestId(draft, "first-published")).toBeNull();
        expect(draft.querySelectorAll("li")).toHaveLength(1);
        expect(spacedText(must(byTestId(published, "status-badge")))).toBe("Publicada");
        expect(byTestId(published, "silent-badge")).toBeNull();
        expect(spacedText(must(byTestId(published, "first-published")))).toBe(
            "Publicada por primera vez: 15 dic 2026, 10:00",
        );
        expect(byTestId(published, "remove")).toBeNull();
        expect(must(byTestId(draft, "remove")).getAttribute("aria-label")).toBe("Borrar novedad del 16 dic 2026");
        expect(must(byTestId(published, "toggle-publish")).getAttribute("aria-label")).toBe(
            "Retirar novedad del 15 dic 2026",
        );
    });

    it("un texto largo se pliega y se puede ver completo", async () => {
        const text = "x".repeat(400);
        const env = await loaded([managedNote({ text })]);
        const card = cards(env)[0];
        expect(card.querySelector("p")?.textContent).toHaveLength(281);
        must(byTestId(card, "expand")).click();
        await settle(env.fixture);
        expect(card.querySelector("p")?.textContent).toBe(text);
        expect(must(byTestId(card, "expand")).getAttribute("aria-expanded")).toBe("true");
    });

    it("aplica filtro, orden y página de la URL; los controles los escriben y vuelven a la página 1", async () => {
        const env = await setup({ url: "/administracion/novedades?estado=DRAFT&orden=antiguas&pagina=2" });
        const first = await answerList(env, [managedNote()], { page: 2, total: 21, totalPages: 2 });
        expect(first.request.params.toString()).toBe("page=2&limit=20&order=asc&estado=DRAFT");
        press(must(byTestId(env.root, "status-filter")), "Publicadas");
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/novedades?estado=PUBLISHED&orden=antiguas");
        await answerList(env, [publishedNote()]);
        must(byTestId(env.root, "order-toggle")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/novedades?estado=PUBLISHED");
        const last = await answerList(env, []);
        expect(last.request.params.toString()).toBe("page=1&limit=20&order=desc&estado=PUBLISHED");
    });

    it("el paginador cambia de página y deja el foco en el encabezado", async () => {
        const env = await setup({ url: "/administracion/novedades" });
        await answerList(env, [managedNote()], { total: 21, totalPages: 2 });
        must(byTestId(env.root, "pager-next")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/novedades?pagina=2");
        await answerList(env, [publishedNote()], { page: 2, total: 21, totalPages: 2 });
        await sleep(0);
        expect(document.activeElement?.id).toBe("news-admin-heading");
    });

    it("vacío y vacío filtrado", async () => {
        const env = await loaded([]);
        expect(env.root.textContent).toContain("Todavía no hay novedades");
        must(byTestId(env.root, "status-filter"));
        press(must(byTestId(env.root, "status-filter")), "Borradores");
        await settle(env.fixture);
        await answerList(env, []);
        expect(env.root.textContent).toContain("No hay novedades con ese estado.");
        must(byTestId(env.root, "clear-filters")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/novedades");
    });

    it("un error muestra «Reintentar» y un refresco fallido conserva lo visible", async () => {
        const env = await setup({ url: "/administracion/novedades" });
        await reply(env, `${URL}?page=1&limit=20&order=desc`, 500);
        expect(env.root.querySelector("zx-error-state")).not.toBeNull();
        press(env.root, "Reintentar");
        await settle(env.fixture);
        await answerList(env, [managedNote()]);
        must(byTestId(env.root, "refresh")).click();
        await reply(env, `${URL}?page=1&limit=20&order=desc`, 500);
        expect(spacedText(must(byTestId(env.root, "reload-failed")))).toContain(
            "No se pudo actualizar la lista. Mostramos lo que ya tenías.",
        );
        expect(cards(env)).toHaveLength(1);
    });

    it("un 403 comprueba el rol y saca a quien ya no es administrador", async () => {
        const env = await setup({ url: "/administracion/novedades" });
        await reply(env, `${URL}?page=1&limit=20&order=desc`, 403);
        env.http.expectOne(ME_URL).flush(sessionAdmin({ role: "MEMBER" }));
        await settle(env.fixture);
        expect(env.router.url).toBe("/");
    });

    it("«Nueva novedad» y «Editar» abren el modal conservando la consulta", async () => {
        const env = await setup({ url: "/" });
        env.router.resetConfig([...env.router.config, { path: "novedad", outlet: "modal", children: [] }]);
        await env.router.navigateByUrl("/administracion/novedades?estado=DRAFT");
        await settle(env.fixture);
        await answerList(env, [managedNote()]);
        must(byTestId(env.root, "create")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/novedades(modal:novedad)?estado=DRAFT");
        expect(lists(env)).toHaveLength(0);
        await env.router.navigateByUrl("/administracion/novedades?estado=DRAFT");
        must(byTestId(cards(env)[0], "edit")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe(`/administracion/novedades(modal:novedad;id=${DRAFT_ID})?estado=DRAFT`);
        expect(lists(env)).toHaveLength(0);
    });
});

describe("Gestión de novedades: publicar, retirar y borrar (R14, R15)", () => {
    it.each([
        [managedNote(), "Quien tiene cuenta la verá al entrar. Corregirla después no vuelve a avisar."],
        [managedNote({ announce: false }), "Aparecerá solo en el historial, sin aviso."],
        [
            managedNote({ firstPublishedAt: "2026-12-14T16:00:00.000Z" }),
            "Vuelve al historial. A quien ya la vio no se le vuelve a avisar.",
        ],
    ])("la confirmación de publicar explica el efecto (%#)", async (note, message) => {
        const env = await loaded([note]);
        const asked = await ask(env, 0, "toggle-publish");
        expect(asked.textContent).toContain("¿Publicar la novedad?");
        expect(asked.textContent).toContain(message);
        await accept(env, "Cancelar");
        env.http.expectNone(item(note.id));
    });

    it("publicar envía el estado, ocupa la fila, avisa y recarga con el mismo filtro", async () => {
        const env = await loaded([managedNote()], "/administracion/novedades?estado=DRAFT");
        await ask(env, 0, "toggle-publish");
        await accept(env, "Publicar");
        const button = must(byTestId(cards(env)[0], "toggle-publish"));
        expect(button.getAttribute("aria-busy")).toBe("true");
        expect(must(byTestId(cards(env)[0], "edit")).getAttribute("aria-disabled")).toBe("true");
        button.click();
        await settle(env.fixture);
        expect(dialog()).toBeNull();
        const request = await reply(env, item(DRAFT_ID), 200, publishedNote({ id: DRAFT_ID }));
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({ status: "PUBLISHED" });
        expect(toastMessages(env)).toEqual(["Novedad publicada."]);
        const again = await answerList(env, []);
        expect(again.request.params.get("estado")).toBe("DRAFT");
    });

    it("retirar pide confirmación y envía DRAFT", async () => {
        const env = await loaded([publishedNote()]);
        const asked = await ask(env, 0, "toggle-publish");
        expect(asked.textContent).toContain("Dejará de verse y quien la vio no volverá a ser avisado.");
        await accept(env, "Retirar");
        const request = await reply(env, item(PUBLISHED_ID), 200, managedNote({ id: PUBLISHED_ID }));
        expect(request.request.body).toEqual({ status: "DRAFT" });
        expect(toastMessages(env)).toEqual(["Novedad retirada."]);
        await answerList(env, [managedNote({ id: PUBLISHED_ID })]);
    });

    it("borrar es destructivo, ajusta la página que queda vacía", async () => {
        const env = await setup({ url: "/administracion/novedades?pagina=2" });
        await answerList(env, [managedNote()], { page: 2, total: 21, totalPages: 2 });
        const asked = await ask(env, 0, "remove");
        expect(asked.textContent).toContain("Se borrará el borrador del 16 dic 2026. No se puede deshacer.");
        expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
        await accept(env, "Borrar");
        const request = await reply(env, item(DRAFT_ID), 204);
        expect(request.request.method).toBe("DELETE");
        expect(toastMessages(env)).toEqual(["Borrador borrado."]);
        await answerList(env, [], { page: 2, total: 20, totalPages: 1 });
        expect(env.router.url).toBe("/administracion/novedades");
        await answerList(env, [publishedNote()]);
    });

    it.each([
        ["toggle-publish", "Publicar", 404, "Esa novedad ya no existe.", true],
        ["toggle-publish", "Publicar", 409, "La novedad cambió. Revisa la lista.", true],
        ["remove", "Borrar", 409, "Esa novedad está publicada. Retírala antes de borrarla.", true],
        ["toggle-publish", "Publicar", 500, "No sabemos si se guardó. Revisa la lista antes de repetirlo.", true],
        ["toggle-publish", "Publicar", 400, "Revisa los datos e inténtalo de nuevo.", false],
    ])("%s con %s y un %i avisa «%s»", async (testId, label, status, message, reloads) => {
        const env = await loaded([managedNote()]);
        await ask(env, 0, testId);
        await accept(env, label);
        await reply(env, item(DRAFT_ID), status);
        if (status === 400) {
            expect(toastMessages(env)).toHaveLength(1);
        } else {
            expect(toastMessages(env)).toEqual([message]);
        }
        expect(lists(env)).toHaveLength(reloads ? 1 : 0);
        expect(byTestId(cards(env)[0], "toggle-publish")?.getAttribute("aria-busy")).toBeNull();
    });

    it("sin red avisa de que no se sabe si se guardó", async () => {
        const env = await loaded([managedNote()]);
        await ask(env, 0, "toggle-publish");
        await accept(env, "Publicar");
        env.http.expectOne(item(DRAFT_ID)).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(toastMessages(env)).toEqual(["No sabemos si se guardó. Revisa la lista antes de repetirlo."]);
        expect(lists(env)).toHaveLength(1);
    });

    it("un 403 al escribir comprueba el rol", async () => {
        const env = await loaded([managedNote()]);
        await ask(env, 0, "toggle-publish");
        await accept(env, "Publicar");
        await reply(env, item(DRAFT_ID), 403);
        env.http.expectOne(ME_URL).flush(sessionAdmin({ role: "MEMBER" }));
        await settle(env.fixture);
        expect(env.router.url).toBe("/");
    });
});
