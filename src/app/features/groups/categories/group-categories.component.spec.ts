import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import type { GlobalRole } from "@app/core/auth";
import { ExpenseCategories } from "@app/core/expense-categories";
import { ToastService } from "@app/shared";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { baseProviders, failure, resetBody, settle, testAuth } from "../groups-testing";
import { CATEGORIES_URL, category, categoryPage } from "./categories-testing";
import { GroupCategoriesComponent } from "./group-categories.component";

const names = ["Alimentos", "Renta", "Servicios", "Transporte", "Entretenimiento", "Salud", "Otros"];

interface Options {
    role?: GlobalRole;
    confirm?: () => Promise<boolean>;
}

function setup(options: Options = {}) {
    const confirmCalls: unknown[] = [];
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            ...baseProviders(testAuth(options.role ?? "MEMBER"), ((data: unknown) => {
                confirmCalls.push(data);
                return options.confirm ? options.confirm() : Promise.resolve(true);
            }) as () => unknown),
        ],
    });
    const fixture = TestBed.createComponent(GroupCategoriesComponent);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate");
    return { fixture, el, http: TestBed.inject(HttpTestingController), confirmCalls, navigate };
}

type Env = ReturnType<typeof setup>;

const list = (env: Env) => env.http.match((r) => r.url === CATEGORIES_URL && r.method === "GET");

async function open(options: Options = {}, page = categoryPage(names)) {
    const env = setup(options);
    const [request] = list(env);
    must(request).flush(page);
    await settle(env.fixture);
    return { ...env, first: must(request) };
}

function must<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) {
        throw new Error("Se esperaba un valor");
    }
    return value;
}

const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
const byTestId = (env: Env, id: string) => env.el.querySelector<HTMLElement>(`[data-testid='${id}']`);
const allByTestId = (env: Env, id: string) => [...env.el.querySelectorAll<HTMLElement>(`[data-testid='${id}']`)];
const buttonByText = (env: Env, label: string) =>
    must([...env.el.querySelectorAll("button")].find((b) => text(b) === label));
const toastMessages = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const dialog = () => document.querySelector("zx-category-dialog");
const dialogInput = () => must(must(dialog()).querySelector("input"));
const searchInput = (env: Env) => queryInput(env.el, "zx-text-field input");

function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event("input"));
}

async function search(env: Env, value: string): Promise<void> {
    type(searchInput(env), value);
    await wait(350);
    await settle(env.fixture);
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("zx-group-categories: lectura (R1, R3, R4)", () => {
    it("pide la lista con los parámetros exactos y la muestra con nombre, icono, fecha y total", async () => {
        const env = await open();
        const params = env.first.request.params;
        expect(Object.fromEntries(params.keys().map((key) => [key, params.get(key)]))).toEqual({
            sortBy: "name",
            order: "asc",
            limit: "20",
            page: "1",
        });
        const rows = allByTestId(env, "category-row");
        expect(rows).toHaveLength(7);
        expect(text(must(rows[0]))).toContain("Alimentos");
        expect(text(must(rows[0]))).toContain("Alta:");
        expect(text(byTestId(env, "total"))).toBe("7 categorías");
        expect(text(byTestId(env, "shared-note"))).toBe("Las categorías son comunes a todos los hogares.");
        expect(text(env.el.querySelector("h2"))).toBe("Categorías");
        expect(env.el.querySelector("h1")).toBeNull();
        const input = searchInput(env);
        expect(input.getAttribute("placeholder")).toBe("Buscar por nombre…");
        expect(input.type).toBe("search");
        expect(text(env.el)).toContain("Buscar categoría");
        expect(env.el.querySelector("section[aria-label='Categorías del hogar']")).not.toBeNull();
    });

    it("entra con zx-item-in tras «Miembros», con ancla «categorias» y filas escalonadas (R7)", async () => {
        const env = await open();
        const anchor = query(env.el, "#categorias");
        expect(anchor.classList.contains("zx-item-in")).toBe(true);
        expect(anchor.style.getPropertyValue("--zx-index")).toBe("2");
        const rows = allByTestId(env, "category-row");
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index")).slice(0, 3)).toEqual(["0", "1", "2"]);
        expect(query(env.el, "ul").classList.contains("zx-content-in")).toBe(true);
    });

    it("mientras carga muestra un esqueleto de 4 filas", () => {
        const env = setup();
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(query(env.el, "section").getAttribute("aria-busy")).toBe("true");
        expect(allByTestId(env, "category-row")).toHaveLength(0);
        list(env);
    });

    it("un MEMBER y un lector leen sin botones de gestión y ven la nota de administración (R2)", async () => {
        for (const role of ["MEMBER", "READER"] as const) {
            const env = await open({ role });
            expect(byTestId(env, "new-category")).toBeNull();
            expect(allByTestId(env, "rename")).toHaveLength(0);
            expect(allByTestId(env, "remove")).toHaveLength(0);
            expect(text(byTestId(env, "admin-note"))).toContain(
                "Solo la administración del sistema gestiona las categorías.",
            );
            expect(byTestId(env, "admin-note")?.textContent).toContain("lock");
            resetBody();
        }
    });

    it("la búsqueda espera 300 ms, cancela la consulta anterior, manda q recortada y no navega", async () => {
        const env = await open();
        type(searchInput(env), "a");
        await wait(100);
        type(searchInput(env), " ali ");
        await wait(100);
        expect(list(env)).toHaveLength(0);
        await wait(300);
        await settle(env.fixture);
        const [first] = list(env);
        expect(must(first).request.params.get("q")).toBe("ali");
        expect(must(first).request.params.get("page")).toBe("1");
        await search(env, "alim");
        expect(must(first).cancelled).toBe(true);
        const [second] = list(env);
        expect(must(second).request.params.get("q")).toBe("alim");
        must(second).flush(categoryPage(["Alimentos"]));
        await settle(env.fixture);
        expect(allByTestId(env, "category-row")).toHaveLength(1);
        expect(env.navigate).not.toHaveBeenCalled();
    });

    it("101 caracteres avisan sin hacer petición; en blanco vuelve a la lista sin q", async () => {
        const env = await open();
        await search(env, "x".repeat(101));
        expect(list(env)).toHaveLength(0);
        expect(text(env.el)).toContain("La búsqueda puede tener hasta 100 caracteres.");
        await search(env, "ren");
        must(list(env)[0]).flush(categoryPage(["Renta"]));
        await search(env, "   ");
        const [request] = list(env);
        expect(must(request).request.params.has("q")).toBe(false);
    });

    it("sin coincidencias muestra el vacío y permite quitar la búsqueda", async () => {
        const env = await open();
        await search(env, "zzz");
        must(list(env)[0]).flush(categoryPage([]));
        await settle(env.fixture);
        expect(text(env.el)).toContain("No hay categorías que coincidan.");
        expect(text(env.el)).toContain("Prueba con otra búsqueda.");
        buttonByText(env, "Quitar búsqueda").click();
        await settle(env.fixture);
        const [request] = list(env);
        expect(must(request).request.params.has("q")).toBe(false);
        expect(searchInput(env).value).toBe("");
    });

    it("un catálogo vacío sin búsqueda no ofrece «Quitar búsqueda»", async () => {
        const env = await open({}, categoryPage([]));
        expect(text(env.el)).toContain("No hay categorías que coincidan.");
        expect(text(env.el)).not.toContain("Quitar búsqueda");
    });

    it("un error muestra el estado compacto y «Reintentar» lo repite", async () => {
        const env = setup();
        const down = failure(500, "internal_server_error");
        must(list(env)[0]).flush(down.body, down.init);
        await settle(env.fixture);
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        buttonByText(env, "Reintentar").click();
        await settle(env.fixture);
        must(list(env)[0]).flush(categoryPage(names));
        await settle(env.fixture);
        expect(allByTestId(env, "category-row")).toHaveLength(7);
    });

    it("el paginador cambia de página sin navegar y una página que ya no existe se ajusta a la última", async () => {
        const env = await open({ role: "HOUSEHOLD_ADMIN" }, categoryPage(names, { total: 21, totalPages: 2 }));
        const pager = () => must(env.el.querySelector("zx-movements-pager"));
        must([...pager().querySelectorAll("button")].at(-1)).click();
        await settle(env.fixture);
        const [second] = list(env);
        expect(must(second).request.params.get("page")).toBe("2");
        must(second).flush(categoryPage(["Última"], { page: 2, total: 21, totalPages: 2 }));
        await settle(env.fixture);
        expect(env.navigate).not.toHaveBeenCalled();
        must(byTestId(env, "remove")).click();
        await settle(env.fixture);
        must(env.http.match((r) => r.method === "DELETE")[0]).flush(null, { status: 204, statusText: "No Content" });
        await settle(env.fixture);
        list(env)
            .find((r) => r.request.params.get("limit") === "20")
            ?.flush(categoryPage([], { page: 2, total: 20, totalPages: 1 }));
        await settle(env.fixture);
        expect(list(env).map((r) => r.request.params.get("page"))).toEqual(["1"]);
    });
});

describe("zx-group-categories: administración (R2, R3)", () => {
    const admin = { role: "HOUSEHOLD_ADMIN" as const };

    it("el administrador ve «Nueva categoría», «Renombrar» y «Eliminar» y no la nota", async () => {
        const env = await open(admin);
        expect(text(byTestId(env, "new-category"))).toContain("Nueva categoría");
        expect(allByTestId(env, "rename")).toHaveLength(7);
        expect(allByTestId(env, "remove")).toHaveLength(7);
        expect(byTestId(env, "admin-note")).toBeNull();
    });

    it("el alta manda el nombre recortado, refresca la página y recarga ExpenseCategories", async () => {
        const env = await open(admin);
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
        const env = await open(admin);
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
        const second = await open(admin);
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
        const env = await open(admin);
        must(byTestId(env, "new-category")).click();
        await settle(env.fixture);
        query(must(dialog()), "[data-testid='category-save']").click();
        await settle(env.fixture);
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
        expect(text(dialog())).toContain("Escribe un nombre.");
    });

    it("409 por nombre repetido, 403 inesperado y 400 por campo se ven dentro del diálogo, que sigue abierto", async () => {
        const env = await open(admin);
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
        const env = await open({ ...admin, confirm: () => Promise.resolve(false) });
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
        const env = await open(admin);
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
        const env = await open(admin);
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

    it("renombrar una categoría que ya no existe avisa en el diálogo y refresca la lista", async () => {
        const env = await open(admin);
        must(allByTestId(env, "rename")[0]).click();
        await settle(env.fixture);
        query(must(dialog()), "[data-testid='category-save']").click();
        await settle(env.fixture);
        const gone = failure(404, "not_found");
        must(env.http.match((r) => r.method === "PATCH")[0]).flush(gone.body, gone.init);
        await settle(env.fixture);
        expect(text(dialog())).toContain("La categoría ya no existe.");
        expect(list(env).some((r) => r.request.params.get("limit") === "20")).toBe(true);
    });

    it("403, 429 y otros fallos al eliminar o guardar tienen su aviso", async () => {
        const env = await open(admin);
        for (const [status, message] of [
            [403, "Solo la administración del sistema gestiona las categorías."],
            [500, "No pudimos cargar esta información."],
        ] as const) {
            must(allByTestId(env, "remove")[0]).click();
            await settle(env.fixture);
            const rejected = failure(status, "x");
            must(env.http.match((r) => r.method === "DELETE")[0]).flush(rejected.body, rejected.init);
            await settle(env.fixture);
            expect(toastMessages()).toContain(message);
        }
        must(byTestId(env, "new-category")).click();
        await settle(env.fixture);
        type(dialogInput(), "Mascotas");
        query(must(dialog()), "[data-testid='category-save']").click();
        await settle(env.fixture);
        const throttled = failure(429, "too_many_requests");
        must(env.http.match((r) => r.method === "POST")[0]).flush(throttled.body, throttled.init);
        await settle(env.fixture);
        expect(dialog()).not.toBeNull();
        expect(env.el.ownerDocument.querySelector("[data-testid='category-error']")).not.toBeNull();
    });
});
