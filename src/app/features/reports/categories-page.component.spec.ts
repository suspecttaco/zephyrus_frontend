import { query, queryInput } from "@app/testing/dom";
import { TestBed } from "@angular/core/testing";
import { ExpenseCategories } from "@app/core/expense-categories";
import { LUIS_ID } from "@app/core/groups/group-fixtures";
import { category, categoryPage } from "./reports-fixtures";
import {
    allByTestId,
    byTestId,
    CATEGORIES_URL,
    failure,
    open,
    answer,
    params,
    must,
    resetBody,
    settle,
    setup,
    text,
    toastMessages,
    type Env,
    type Replies,
    type Table,
} from "./reports-testing";

const names = ["Alimentos", "Renta", "Servicios", "Transporte", "Entretenimiento", "Salud", "Otros"];
const table = (page = categoryPage(names)): Table => ({ categories: { url: CATEGORIES_URL, fallback: page } });

const openCategories = (url = "/categorias", options = {}, replies: Replies = {}, page = categoryPage(names)) =>
    open(url, table(page), options, replies);

const list = (env: Pick<Env, "http">) => env.http.match((r) => r.url === CATEGORIES_URL && r.method === "GET");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const dialog = () => document.querySelector("zx-category-dialog");
const dialogInput = () => must(must(dialog()).querySelector("input"));

function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event("input"));
}

afterEach(() => {
    resetBody();
});

describe("CategoriesPage: catálogo (R6)", () => {
    it("pide la lista con los parámetros exactos y la muestra con nombre, icono y fecha", async () => {
        const env = await openCategories();
        const [request] = must(env.seen["categories"]);
        expect(params(must(request))).toMatchObject({ sortBy: "name", order: "asc", limit: "20", page: "1" });
        expect(must(request).request.params.has("q")).toBe(false);
        const rows = allByTestId(env, "category-row");
        expect(rows).toHaveLength(7);
        expect(text(must(rows[0]))).toContain("Alimentos");
        expect(text(must(rows[0]))).toContain("Alta:");
        expect(text(byTestId(env, "total"))).toBe("7 categorías");
        expect(text(byTestId(env, "shared-note"))).toBe("Las categorías son comunes a todos los hogares.");
        expect(text(env.el.querySelector("h1"))).toBe("Categorías");
    });

    it("F46: kicker, pestañas, buscador con su marcador y sin «Nueva categoría» para un miembro", async () => {
        const env = await openCategories();
        expect(text(byTestId(env, "kicker"))).toBe("Hogar · Familia Gómez");
        expect(env.el.querySelector("[role='tablist']")?.getAttribute("aria-label")).toBe(
            "Vistas de presupuestos y reportes",
        );
        expect(env.el.querySelector("[role='tab'][aria-selected='true']")?.textContent.trim()).toBe("Categorías");
        const input = queryInput(env.el, "zx-text-field input");
        expect(input.getAttribute("placeholder")).toBe("Buscar por nombre…");
        expect(input.type).toBe("search");
        expect(env.el.querySelector("section[aria-label='Categorías del hogar']")).not.toBeNull();
    });

    it("un MEMBER y un lector leen sin botones de gestión y ven la nota de administración", async () => {
        for (const role of ["MEMBER", "READER"] as const) {
            const env = await openCategories("/categorias", { role });
            expect(byTestId(env, "new-category")).toBeNull();
            expect(allByTestId(env, "rename")).toHaveLength(0);
            expect(allByTestId(env, "remove")).toHaveLength(0);
            expect(text(byTestId(env, "admin-note"))).toContain(
                "Solo la administración del sistema gestiona las categorías.",
            );
            resetBody();
        }
    });

    it("se lee aunque no haya hogar activo", async () => {
        const env = await setup({ url: "/categorias" });
        await answer(env, table());
        expect(allByTestId(env, "category-row")).toHaveLength(7);
    });

    it("la búsqueda espera 300 ms, cancela la consulta anterior y manda q recortada", async () => {
        const env = await openCategories();
        const input = queryInput(env.el, "zx-text-field input");
        type(input, "a");
        await wait(100);
        type(input, " ali ");
        await wait(100);
        expect(list(env)).toHaveLength(0);
        await wait(300);
        await settle(env.fixture);
        const [request] = list(env);
        expect(params(must(request))).toMatchObject({ q: "ali", page: "1" });
        expect(env.router.url).toBe("/categorias?q=ali");
        must(request).flush(categoryPage(["Alimentos"]));
        await settle(env.fixture);
        expect(allByTestId(env, "category-row")).toHaveLength(1);
    });

    it("una consulta nueva cancela la que iba en vuelo", async () => {
        const env = await openCategories();
        const input = queryInput(env.el, "zx-text-field input");
        type(input, "ali");
        await wait(350);
        await settle(env.fixture);
        const [first] = list(env);
        type(input, "alim");
        await wait(350);
        await settle(env.fixture);
        expect(must(first).cancelled).toBe(true);
        const [second] = list(env);
        expect(params(must(second))["q"]).toBe("alim");
    });

    it("101 caracteres no se envían y se avisa; vacío o en blanco no manda q", async () => {
        const env = await openCategories();
        const input = queryInput(env.el, "zx-text-field input");
        type(input, "x".repeat(101));
        await wait(350);
        await settle(env.fixture);
        const [request] = list(env);
        expect(must(request).request.params.has("q")).toBe(false);
        expect(text(env.el)).toContain("La búsqueda puede tener hasta 100 caracteres.");
        type(input, "   ");
        await wait(350);
        await settle(env.fixture);
        expect(env.router.url).toBe("/categorias");
    });

    it("sin coincidencias muestra el vacío y permite quitar la búsqueda", async () => {
        const env = await openCategories("/categorias?q=zzz", {}, {}, categoryPage([]));
        expect(text(env.el)).toContain("No hay categorías que coincidan.");
        const clear = must([...env.el.querySelectorAll("button")].find((b) => text(b) === "Quitar búsqueda"));
        clear.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/categorias");
        expect(list(env)).toHaveLength(1);
    });

    it("un error muestra «Reintentar» y lo repite", async () => {
        const env = await openCategories("/categorias", {}, { categories: { fail: 500 } });
        must([...env.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar")).click();
        await settle(env.fixture);
        const [request] = list(env);
        must(request).flush(categoryPage(names));
        await settle(env.fixture);
        expect(allByTestId(env, "category-row")).toHaveLength(7);
    });

    it("una página fuera de rango se ajusta a la última", async () => {
        const env = await openCategories(
            "/categorias?pagina=9",
            {},
            {},
            categoryPage(names, { page: 2, total: 21, totalPages: 2 }),
        );
        await settle(env.fixture);
        expect(env.router.url).toBe("/categorias?pagina=2");
        expect(env.el.querySelector("zx-movements-pager")).not.toBeNull();
    });

    it("una respuesta tardía de una consulta anterior se descarta", async () => {
        const env = await openCategories("/categorias?q=viejo");
        const input = queryInput(env.el, "zx-text-field input");
        type(input, "nuevo");
        await wait(350);
        await settle(env.fixture);
        const [request] = list(env);
        must(request).flush(categoryPage(["Nuevo"]));
        await settle(env.fixture);
        expect(text(env.el)).toContain("Nuevo");
    });
});

describe("CategoriesPage: gestión del administrador global (R7)", () => {
    const admin = { role: "HOUSEHOLD_ADMIN" as const };

    it("el administrador ve «Nueva categoría», «Renombrar» y «Eliminar» y no la nota", async () => {
        const env = await openCategories("/categorias", admin);
        expect(text(byTestId(env, "new-category"))).toContain("Nueva categoría");
        expect(allByTestId(env, "rename")).toHaveLength(7);
        expect(allByTestId(env, "remove")).toHaveLength(7);
        expect(byTestId(env, "admin-note")).toBeNull();
    });

    it("el alta manda el nombre recortado, refresca la página y recarga ExpenseCategories", async () => {
        const env = await openCategories("/categorias", admin);
        const catalog = TestBed.inject(ExpenseCategories);
        catalog.load();
        env.http
            .expectOne((r) => r.url === CATEGORIES_URL && r.params.get("limit") === "100")
            .flush(categoryPage(names, { limit: 100 }));
        await settle(env.fixture);
        must(byTestId(env, "new-category")).click();
        await settle(env.fixture);
        type(dialogInput(), "  Mascotas  ");
        query(must(dialog()), "[data-testid='category-save']").click();
        await settle(env.fixture);
        const [post] = env.http.match((r) => r.method === "POST" && r.url === CATEGORIES_URL);
        expect(must(post).request.body).toEqual({ name: "Mascotas" });
        must(post).flush(category("c0000000-0000-4000-8000-0000000000aa", "Mascotas"), {
            status: 201,
            statusText: "Created",
        });
        await settle(env.fixture);
        await wait(250);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Categoría creada.");
        const reads = list(env);
        expect(reads.some((r) => r.request.params.get("limit") === "20")).toBe(true);
        const reload = reads.find((r) => r.request.params.get("limit") === "100");
        expect(reload).toBeDefined();
        must(reload).flush(categoryPage([...names, "Mascotas"], { limit: 100 }));
        await settle(env.fixture);
        expect(catalog.categories()?.map((c) => c.name)).toContain("Mascotas");
        expect(dialog()).toBeNull();
    });

    it("renombrar usa PATCH con el id y el foco vuelve al botón de origen al cancelar", async () => {
        const env = await openCategories("/categorias", admin);
        const rename = must(allByTestId(env, "rename")[0]);
        rename.focus();
        rename.click();
        await settle(env.fixture);
        expect(dialogInput().value).toBe("Alimentos");
        type(dialogInput(), "Comida");
        query(must(dialog()), "[data-testid='category-save']").click();
        await settle(env.fixture);
        const [patch] = env.http.match((r) => r.method === "PATCH");
        expect(must(patch).request.url).toBe(`${CATEGORIES_URL}/c0000000-0000-4000-8000-000000000001`);
        expect(must(patch).request.body).toEqual({ name: "Comida" });
        must(patch).flush(category("c0000000-0000-4000-8000-000000000001", "Comida"));
        await settle(env.fixture);
        await wait(250);
        expect(toastMessages()).toContain("Categoría renombrada.");
        resetBody();
        const second = await openCategories("/categorias", admin);
        const opener = must(allByTestId(second, "rename")[1]);
        opener.focus();
        opener.click();
        await settle(second.fixture);
        query(must(dialog()), "[data-testid='category-cancel']").click();
        await wait(250);
        await settle(second.fixture);
        expect(dialog()).toBeNull();
        expect(document.activeElement).toBe(opener);
    });

    it("el diálogo valida el nombre vacío sin enviar", async () => {
        const env = await openCategories("/categorias", admin);
        must(byTestId(env, "new-category")).click();
        await settle(env.fixture);
        query(must(dialog()), "[data-testid='category-save']").click();
        await settle(env.fixture);
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
        expect(text(dialog())).toContain("Escribe un nombre.");
    });

    it("409 por nombre repetido, 403 inesperado y 400 por campo se ven dentro del diálogo, que sigue abierto", async () => {
        const env = await openCategories("/categorias", admin);
        must(byTestId(env, "new-category")).click();
        await settle(env.fixture);
        type(dialogInput(), "Renta");
        const save = () => {
            query(must(dialog()), "[data-testid='category-save']").click();
        };
        save();
        await settle(env.fixture);
        const conflict = failure(409, "conflict");
        must(env.http.match((r) => r.method === "POST")[0]).flush(conflict.body, conflict.init);
        await settle(env.fixture);
        expect(text(byTestId(env, "category-error") ?? dialog())).toContain("Ya existe una categoría con ese nombre.");
        save();
        await settle(env.fixture);
        const forbidden = failure(403, "forbidden");
        must(env.http.match((r) => r.method === "POST")[0]).flush(forbidden.body, forbidden.init);
        await settle(env.fixture);
        expect(text(dialog())).toContain("Solo la administración del sistema gestiona las categorías.");
        save();
        await settle(env.fixture);
        must(env.http.match((r) => r.method === "POST")[0]).flush(
            {
                error: {
                    code: "invalid_request",
                    message: "x",
                    details: [{ field: "name", message: "Must be at most 200 characters." }],
                },
            },
            { status: 400, statusText: "e" },
        );
        await settle(env.fixture);
        expect(text(dialog())).toContain("El nombre puede tener hasta 200 caracteres.");
        expect(dialog()).not.toBeNull();
    });

    it("eliminar pide confirmación con el texto y cancelar no envía nada", async () => {
        const env = await openCategories("/categorias", { ...admin, confirm: () => Promise.resolve(false) });
        must(allByTestId(env, "remove")[0]).click();
        await settle(env.fixture);
        expect(env.confirmCalls).toHaveLength(1);
        expect(env.confirmCalls[0]).toMatchObject({
            title: "¿Eliminar «Alimentos»?",
            message: "Solo se pueden eliminar categorías sin gastos ni presupuestos.",
            destructive: true,
        });
        expect(env.http.match((r) => r.method === "DELETE")).toHaveLength(0);
    });

    it("confirmar elimina, refresca y recarga el catálogo; un doble toque abre una sola confirmación", async () => {
        const env = await openCategories("/categorias", admin);
        const button = must(allByTestId(env, "remove")[1]);
        button.click();
        button.click();
        await settle(env.fixture);
        expect(env.confirmCalls).toHaveLength(1);
        const deletes = env.http.match((r) => r.method === "DELETE");
        expect(deletes).toHaveLength(1);
        expect(must(deletes[0]).request.url).toBe(`${CATEGORIES_URL}/c0000000-0000-4000-8000-000000000002`);
        must(deletes[0]).flush(null, { status: 204, statusText: "No Content" });
        await settle(env.fixture);
        expect(toastMessages()).toContain("Categoría eliminada.");
        expect(list(env).length).toBeGreaterThan(0);
    });

    it("409 al eliminar y 404 tienen su texto; el 404 refresca la lista", async () => {
        const env = await openCategories("/categorias", admin);
        must(allByTestId(env, "remove")[0]).click();
        await settle(env.fixture);
        const conflict = failure(409, "conflict");
        must(env.http.match((r) => r.method === "DELETE")[0]).flush(conflict.body, conflict.init);
        await settle(env.fixture);
        expect(toastMessages()).toContain("No se puede eliminar: la categoría se usa en gastos o en presupuestos.");
        must(allByTestId(env, "remove")[0]).click();
        await settle(env.fixture);
        const gone = failure(404, "not_found");
        must(env.http.match((r) => r.method === "DELETE")[0]).flush(gone.body, gone.init);
        await settle(env.fixture);
        expect(toastMessages()).toContain("La categoría ya no existe.");
        expect(list(env).length).toBeGreaterThan(0);
    });

    it("sin e2e de gestión: un MEMBER con un id de otro usuario no abre diálogos", async () => {
        await openCategories("/categorias", { me: LUIS_ID });
        expect(dialog()).toBeNull();
    });
});
