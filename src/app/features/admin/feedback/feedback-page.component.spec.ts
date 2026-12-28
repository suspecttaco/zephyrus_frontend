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
    toastMessages,
    type Env,
    type SetupOptions,
} from "../admin-testing";
import { feedback, feedbackPage } from "./feedback-fixtures";
import type { Feedback, FeedbackPage } from "@app/core/feedback";

const URL = "/api/v1/comentarios";
const SECOND = "33333333-3333-4333-8333-333333333302";

afterEach(() => {
    resetBody();
});

const lists = (env: Env) => env.http.match((request) => request.url === URL && request.params.get("limit") === "20");
const counts = (env: Env) => env.http.match((request) => request.url === URL && request.params.get("limit") === "1");
const cards = (env: Env) => allByTestId(env.root, "feedback-card");
const two = () => [feedback(), feedback({ id: SECOND, type: "IDEA", message: "Sería útil exportar." })];

async function answerList(env: Env, page: FeedbackPage) {
    const [request] = lists(env);
    request.flush(page);
    await settle(env.fixture);
    return request;
}

async function answerCount(env: Env, total: number) {
    const [request] = counts(env);
    request.flush(feedbackPage([], { total, limit: 1 }));
    await settle(env.fixture);
}

async function loaded(data: Feedback[] = two(), options: SetupOptions = {}, total = 1) {
    const env = await setup({ url: "/administracion/comentarios", ...options });
    await answerCount(env, total);
    await answerList(env, feedbackPage(data));
    return env;
}

async function choose(env: Env, index: number, name: string) {
    const radio = [...cards(env)[index].querySelectorAll<HTMLButtonElement>("[role=radio]")].find(
        (item) => item.textContent.trim() === name,
    );
    must(radio).click();
    await settle(env.fixture);
}

const tab = (env: Env) => must(byTestId(env.root, "section-tab-comentarios"));

describe("Comentarios: lista (R14, R16, R20)", () => {
    it("pide 20, los más recientes primero, muestra el esqueleto y después las tarjetas con el total", async () => {
        const env = await setup({ url: "/administracion/comentarios" });
        await answerCount(env, 2);
        expect(spacedText(must(env.root.querySelector("zx-skeleton")))).toContain("Cargando comentarios…");
        const request = await answerList(env, feedbackPage(two()));
        expect(request.request.params.toString()).toBe("page=1&limit=20&order=desc");
        expect(env.root.querySelector("zx-skeleton")).toBeNull();
        expect(cards(env)).toHaveLength(2);
        expect(spacedText(must(byTestId(env.root, "feedback-total")))).toBe("2 comentarios");
        expect(tab(env).getAttribute("aria-selected")).toBe("true");
        expect(env.root.querySelector("h2")?.textContent.trim()).toBe("Comentarios");
    });

    it("aplica los filtros y el orden de la URL y descarta los desconocidos", async () => {
        const env = await setup({ url: "/administracion/comentarios?estado=READ&tipo=nada&orden=antiguos" });
        const [request] = lists(env);
        expect(request.request.params.toString()).toBe("page=1&limit=20&order=asc&estado=READ");
    });

    it("los chips y el orden escriben la URL y vuelven a la página 1", async () => {
        const env = await loaded(two(), { url: "/administracion/comentarios?pagina=1" });
        press(must(byTestId(env.root, "status-filter")), "Resueltos");
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/comentarios?estado=RESOLVED");
        await answerList(env, feedbackPage([]));
        press(must(byTestId(env.root, "type-filter")), "Ideas");
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/comentarios?estado=RESOLVED&tipo=IDEA");
        await answerList(env, feedbackPage([]));
        must(byTestId(env.root, "order-toggle")).click();
        await settle(env.fixture);
        expect(env.router.url).toContain("orden=antiguos");
        expect(spacedText(must(byTestId(env.root, "order-toggle")))).toBe("Más antiguos");
        const [request] = lists(env);
        expect(request.request.params.get("order")).toBe("asc");
        const chips = (id: string) =>
            [...must(byTestId(env.root, id)).querySelectorAll("button")].map((item) => item.textContent.trim());
        expect(chips("status-filter")).toEqual(["Todos", "Nuevos", "Leídos", "Resueltos"]);
        expect(chips("type-filter")).toEqual(["Todos", "Problemas", "Ideas", "Otros"]);
    });

    it("pagina en la URL y una página fuera de rango vuelve a la última", async () => {
        const env = await setup({ url: "/administracion/comentarios?pagina=9" });
        await answerCount(env, 0);
        await answerList(env, feedbackPage([], { page: 9, total: 45, totalPages: 3 }));
        expect(env.router.url).toBe("/administracion/comentarios?pagina=3");
        await answerList(env, feedbackPage(two(), { page: 3, total: 45, totalPages: 3 }));
        must(byTestId(env.root, "pager-prev")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/comentarios?pagina=2");
        expect(lists(env)[0].request.params.get("page")).toBe("2");
    });

    it("vacío sin filtros", async () => {
        const env = await loaded([]);
        const empty = spacedText(must(env.root.querySelector("zx-empty-state")));
        expect(empty).toBe("Todavía no hay comentarios Cuando alguien envíe uno aparecerá aquí.");
    });

    it("vacío filtrado con «Quitar filtros»", async () => {
        const env = await loaded([], { url: "/administracion/comentarios?estado=NEW&tipo=BUG&orden=antiguos" });
        expect(spacedText(must(env.root.querySelector("zx-empty-state")))).toContain(
            "No hay comentarios con esos filtros.",
        );
        press(env.root, "Quitar filtros");
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/comentarios?orden=antiguos");
    });

    it("error con reintento", async () => {
        const env = await setup({ url: "/administracion/comentarios" });
        const [request] = lists(env);
        const { body, init } = failure(400);
        request.flush(body, init);
        await settle(env.fixture);
        expect(env.root.querySelector("zx-error-state")).not.toBeNull();
        press(env.root, "Reintentar");
        await settle(env.fixture);
        expect(lists(env)).toHaveLength(1);
    });

    it("una recarga fallida conserva lo visible y avisa; «Actualizar» vuelve a contar", async () => {
        const env = await loaded(two(), {}, 2);
        must(byTestId(env.root, "refresh")).click();
        await settle(env.fixture);
        await answerCount(env, 5);
        const [request] = lists(env);
        request.flush("", { status: 500, statusText: "e" });
        await settle(env.fixture);
        expect(cards(env)).toHaveLength(2);
        expect(spacedText(must(byTestId(env.root, "reload-failed")))).toContain(
            "No se pudo actualizar la lista. Mostramos lo que ya tenías.",
        );
        expect(tab(env).getAttribute("aria-label")).toBe("Comentarios, 5 nuevos");
    });

    it("un 403 al listar aplica la pérdida de rol", async () => {
        const env = await setup({ url: "/administracion/comentarios" });
        const [request] = lists(env);
        const { body, init } = failure(403);
        request.flush(body, init);
        await settle(env.fixture);
        env.http.expectOne(ME_URL).flush({ ...sessionAdmin(), role: "MEMBER" });
        await settle(env.fixture);
        expect(env.router.url).toBe("/");
        expect(toastMessages(env)).toEqual(["Tu rol cambió y ya no tienes acceso a esta sección."]);
    });
});

describe("Comentarios: cambio de estado (R19, R21)", () => {
    it.each([
        ["Leído", "READ", "Comentario marcado como leído."],
        ["Resuelto", "RESOLVED", "Comentario marcado como resuelto."],
        ["Nuevo", "NEW", "Comentario marcado como nuevo."],
    ] as const)("«%s» envía PATCH, refleja y confirma", async (label, status, message) => {
        const before = status === "NEW" ? "READ" : "NEW";
        const env = await loaded([feedback({ status: before })]);
        await choose(env, 0, label);
        const request = env.http.expectOne(`${URL}/${feedback().id}`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({ status });
        expect(cards(env)[0].querySelector<HTMLButtonElement>("[role=radio]")?.disabled).toBe(true);
        request.flush(feedback({ status }));
        await settle(env.fixture);
        expect(spacedText(must(byTestId(cards(env)[0], "status-badge")))).toContain(label);
        expect(toastMessages(env)).toEqual([message]);
        expect(counts(env)).toHaveLength(1);
        expect(lists(env)).toHaveLength(0);
    });

    it("si deja de cumplir el filtro sale de la lista y recarga la página", async () => {
        const env = await loaded(two(), { url: "/administracion/comentarios?estado=NEW" }, 2);
        await choose(env, 0, "Leído");
        env.http.expectOne(`${URL}/${feedback().id}`).flush(feedback({ status: "READ" }));
        await settle(env.fixture);
        expect(cards(env)).toHaveLength(1);
        await answerCount(env, 1);
        await answerList(env, feedbackPage([two()[1]]));
        expect(tab(env).getAttribute("aria-label")).toBe("Comentarios, 1 nuevo");
    });

    it("al salir la última fila muestra la carga y no el vacío hasta recargar", async () => {
        const env = await loaded([feedback()], { url: "/administracion/comentarios?estado=NEW" });
        await choose(env, 0, "Resuelto");
        env.http.expectOne(`${URL}/${feedback().id}`).flush(feedback({ status: "RESOLVED" }));
        await settle(env.fixture);
        expect(env.root.querySelector("zx-empty-state")).toBeNull();
        await answerList(env, feedbackPage([]));
        expect(env.root.querySelector("zx-empty-state")).not.toBeNull();
    });

    it("un doble clic manda un solo PATCH", async () => {
        const env = await loaded([feedback()]);
        await choose(env, 0, "Leído");
        await choose(env, 0, "Leído");
        expect(env.http.match(`${URL}/${feedback().id}`)).toHaveLength(1);
    });

    async function failing(status: number) {
        const env = await loaded([feedback()]);
        await choose(env, 0, "Leído");
        const request = env.http.expectOne(`${URL}/${feedback().id}`);
        const { body, init } = failure(status);
        request.flush(body, init);
        await settle(env.fixture);
        return env;
    }
    const checked = (env: Env) => cards(env)[0].querySelector("[role=radio][aria-checked=true]")?.textContent.trim();

    it("403: comprueba la pérdida de rol", async () => {
        const env = await failing(403);
        env.http.expectOne(ME_URL).flush({ ...sessionAdmin(), role: "MEMBER" });
        await settle(env.fixture);
        expect(env.router.url).toBe("/");
    });

    it("404: avisa que ya no existe y recarga", async () => {
        const env = await failing(404);
        expect(toastMessages(env)).toEqual(["Ese comentario ya no existe."]);
        expect(checked(env)).toBe("Nuevo");
        expect(lists(env)).toHaveLength(1);
        expect(counts(env)).toHaveLength(1);
    });

    it("5xx: conserva el estado anterior y recarga porque el resultado es desconocido", async () => {
        const env = await failing(500);
        expect(checked(env)).toBe("Nuevo");
        expect(toastMessages(env)).toEqual(["Algo salió mal de nuestro lado. Inténtalo más tarde."]);
        expect(lists(env)).toHaveLength(1);
    });

    it("429: conserva el estado anterior sin recargar", async () => {
        const env = await failing(429);
        expect(checked(env)).toBe("Nuevo");
        expect(toastMessages(env)).toEqual(["Demasiados intentos. Espera un momento e inténtalo de nuevo."]);
        expect(lists(env)).toHaveLength(0);
    });
});
