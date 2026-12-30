import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { dataChanges, dataChangesInterceptor, errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import type { CategoryScope } from "@app/core/categories";
import { LimitsService } from "@app/core/limits/limits.service";
import {
    categoriesUrl,
    category,
    categoryList,
    householdCategories,
    householdCategoryId,
    ownCategoryId,
} from "@app/core/categories/categories-testing";
import { ANA_ID, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { realCategories } from "@app/testing/categories-stub";
import { query, spacedText } from "@app/testing/dom";
import { ConfirmDialogService } from "../dialog/confirm-dialog.service";
import { ToastService } from "../toast/toast.service";
import { CategoryManagerComponent } from "./category-manager.component";

const HOME: CategoryScope = { kind: "household", groupId: GROUP_ID };
const PERSONAL: CategoryScope = { kind: "personal" };
const PETS = ownCategoryId(1);
const OLD = ownCategoryId(2);

function fullList() {
    return categoryList([
        ...householdCategories(),
        category(PETS, "Mascotas"),
        category(OLD, "Jardín viejo", { archived: true }),
    ]);
}

interface Options {
    scope?: CategoryScope;
    canWrite?: boolean;
    confirm?: boolean;
    usage?: { active?: number; total?: number };
}

const user = { id: ANA_ID, role: "MEMBER" };

async function setup(options: Options = {}) {
    const confirm = vi.fn(() => Promise.resolve(options.confirm ?? true));
    stubLimits(options.usage ?? {});
    realCategories();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([dataChangesInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user: () => user, role: () => "MEMBER" } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const scope = options.scope ?? HOME;
    const fixture = TestBed.createComponent(CategoryManagerComponent);
    fixture.componentRef.setInput("scope", scope);
    fixture.componentRef.setInput("canWrite", options.canWrite ?? true);
    fixture.componentRef.setInput("regionLabel", "Categorías del hogar");
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const http = TestBed.inject(HttpTestingController);
    const env = { fixture, el, http, confirm, scope, url: categoriesUrl(scope) };
    await settle(env);
    return env;
}

type Env = Awaited<ReturnType<typeof setup>>;

// El arranque de pruebas silencia los topes: aquí se sustituyen por las cifras del caso.
function stubLimits(usage: { active?: number; total?: number }): void {
    const resources = (prefix: string) => [
        { resource: `${prefix}_categories`, used: usage.active ?? 8, limit: 15 },
        { resource: `${prefix}_categories_total`, used: usage.total ?? 2, limit: 100 },
    ];
    const writes = { used: 0, limit: 500, resetInSeconds: 60 };
    TestBed.overrideProvider(LimitsService, {
        useValue: {
            version: dataChanges,
            mine: () => Promise.resolve({ resources: resources("personal"), writes }),
            household: () => Promise.resolve({ resources: resources("household") }),
        },
    });
}

async function settle(env: Pick<Env, "fixture">): Promise<void> {
    for (let i = 0; i < 4; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        env.fixture.detectChanges();
    }
}

async function open(options: Options = {}, list = fullList()) {
    const env = await setup(options);
    env.http.expectOne(env.url).flush(list);
    await settle(env);
    return env;
}

const all = (env: Env, id: string) => [...env.el.querySelectorAll<HTMLElement>(`[data-testid='${id}']`)];
const one = (env: Env, id: string) => env.el.querySelector<HTMLElement>(`[data-testid='${id}']`);
const must = (env: Env, id: string) => query(env.el, `[data-testid='${id}']`);
const names = (env: Env) => all(env, "category-name").map((node) => node.textContent.trim());
const labelled = (env: Env, label: string) => query(env.el, `[aria-label='${label}']`);
const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);
const dialog = () => document.querySelector<HTMLElement>("zx-category-dialog");
const inDialog = (selector: string) => {
    const found = dialog()?.querySelector<HTMLElement>(selector);
    if (!found) {
        throw new Error(`Sin ${selector} en el diálogo`);
    }
    return found;
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function press(env: Env, element: HTMLElement): Promise<void> {
    element.click();
    await settle(env);
}

async function submit(env: Env, name: string): Promise<void> {
    const input = inDialog("input") as HTMLInputElement;
    input.value = name;
    input.dispatchEvent(new Event("input"));
    inDialog("form").dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(env);
}

const writes = (env: Env, method: string) => env.http.match((r) => r.method === method && r.url.startsWith(env.url));

const conflict = (reason: string, extra: Record<string, unknown> = {}) =>
    [
        {
            error: {
                code: "conflict",
                message: "English",
                details: [{ field: "name", message: "m", reason, ...extra }],
            },
        },
        { status: 409, statusText: "Conflict" },
    ] as const;

const fail = (status: number, code: string, details?: unknown[]) =>
    [{ error: { code, message: "English", ...(details ? { details } : {}) } }, { status, statusText: "e" }] as const;

afterEach(async () => {
    TestBed.inject(ToastService).clear();
    await wait(250);
    document.body.replaceChildren();
    TestBed.resetTestingModule();
});

describe("zx-category-manager: lectura (F69 R1, R2, R11, R21)", () => {
    it("muestra las activas en el orden del servidor, con icono por id, total y buscador", async () => {
        const env = await open();
        expect(names(env)).toEqual([
            "Alimentos",
            "Renta",
            "Servicios",
            "Transporte",
            "Entretenimiento",
            "Salud",
            "Otros",
            "Mascotas",
        ]);
        const rows = all(env, "category-row");
        expect(rows[0]?.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("shopping_bag");
        expect(rows[7]?.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("sell");
        expect(one(env, "total")?.textContent.trim()).toBe("8 categorías");
        expect(env.el.querySelector("section[aria-label='Categorías del hogar']")).not.toBeNull();
        const input = query(env.el, "input[type='search']") as HTMLInputElement;
        expect(input.placeholder).toBe("Buscar por nombre…");
        expect(spacedText(env.el)).not.toContain("Alta:");
    });

    it("mientras carga muestra un esqueleto de 4 filas sin filas ni total", async () => {
        const env = await setup();
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(query(env.el, "section").getAttribute("aria-busy")).toBe("true");
        expect(all(env, "category-row")).toHaveLength(0);
        expect(one(env, "total")).toBeNull();
        env.http.expectOne(env.url);
    });

    it("el error tiene reintento", async () => {
        const env = await setup();
        env.http.expectOne(env.url).flush(...fail(500, "internal_server_error"));
        await settle(env);
        await press(env, query(env.el, "zx-error-state button"));
        env.http.expectOne(env.url).flush(fullList());
        await settle(env);
        expect(names(env)).toHaveLength(8);
    });

    it("busca sin acentos en el cliente y ofrece quitar la búsqueda sin coincidencias", async () => {
        const env = await open();
        const input = query(env.el, "input[type='search']") as HTMLInputElement;
        const search = async (value: string) => {
            input.value = value;
            input.dispatchEvent(new Event("input"));
            await settle(env);
        };
        await search("ENTRETENIMIÉNTO");
        expect(names(env)).toEqual(["Entretenimiento"]);
        env.http.expectNone(env.url);
        await search("zzz");
        expect(spacedText(env.el)).toContain("No hay categorías que coincidan.");
        expect(spacedText(env.el)).toContain("Prueba con otra búsqueda.");
        await press(
            env,
            [...env.el.querySelectorAll("button")].find((b) =>
                b.textContent.includes("Quitar búsqueda"),
            ) as HTMLElement,
        );
        expect(names(env)).toHaveLength(8);
    });

    it("al cambiar de hogar no queda nada del anterior ni de la búsqueda", async () => {
        const env = await open();
        const input = query(env.el, "input[type='search']") as HTMLInputElement;
        input.value = "masc";
        input.dispatchEvent(new Event("input"));
        await settle(env);
        const next: CategoryScope = { kind: "household", groupId: OTHER_GROUP_ID };
        env.fixture.componentRef.setInput("scope", next);
        await settle(env);
        expect(all(env, "category-row")).toHaveLength(0);
        expect(input.value).toBe("");
        env.http.expectOne(categoriesUrl(next)).flush(categoryList(householdCategories(["Renta"])));
        await settle(env);
        expect(names(env)).toEqual(["Renta"]);
    });

    it("quien no puede escribir no ve acciones, archivadas ni avisos", async () => {
        const env = await open({ canWrite: false, usage: { active: 15 } });
        for (const id of ["new-category", "rename", "remove", "restore", "archived", "limit-notice"]) {
            expect(one(env, id), id).toBeNull();
        }
    });

    it("las protegidas no se pueden quitar y cada acción nombra su categoría (R3, R30)", async () => {
        const env = await open();
        expect(labelled(env, "Renombrar Otros")).not.toBeNull();
        expect(env.el.querySelector("[aria-label='Quitar Otros']")).toBeNull();
        expect(labelled(env, "Quitar Alimentos").tagName).toBe("BUTTON");
        expect(all(env, "remove")).toHaveLength(7);
    });

    it("las archivadas van plegadas, con su total y «Restaurar» (R8)", async () => {
        const env = await open();
        const archived = query(env.el, "[data-testid='archived']");
        expect(query(archived, "summary").textContent).toContain("Archivadas (1)");
        expect((query(archived, "details") as HTMLDetailsElement).open).toBe(false);
        expect(labelled(env, "Restaurar Jardín viejo")).not.toBeNull();
        expect(names(env)).not.toContain("Jardín viejo");
    });
});

describe("zx-category-manager: crear y renombrar (F69 R4, R5, R10)", () => {
    it("crea con el nombre recortado, avisa y refresca sin esqueleto", async () => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, "  Viajes  ");
        const [post] = writes(env, "POST");
        expect(post.request.url).toBe(env.url);
        expect(post.request.body).toEqual({ name: "Viajes" });
        post.flush(category(ownCategoryId(3), "Viajes"), { status: 201, statusText: "Created" });
        await wait(250);
        await settle(env);
        expect(env.el.querySelector("zx-skeleton")).toBeNull();
        env.http.expectOne(env.url).flush(categoryList([...fullList().data, category(ownCategoryId(3), "Viajes")]));
        await settle(env);
        expect(toasts()).toContain("Categoría creada.");
        expect(names(env)).toContain("Viajes");
        expect(dialog()).toBeNull();
    });

    it.each([
        ["", "Escribe un nombre."],
        ["x".repeat(41), "El nombre puede tener hasta 40 caracteres."],
    ])("«%s» no se envía y dice «%s»", async (name, message) => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, name);
        expect(dialog()?.textContent).toContain(message);
        expect(writes(env, "POST")).toHaveLength(0);
    });

    it("un nombre antiguo más largo se muestra completo y al renombrar pide acortarlo", async () => {
        const long = "Categoría muy larga ".repeat(5);
        const env = await open({}, categoryList([category(PETS, long)]));
        expect(names(env)).toEqual([long.trim()]);
        expect(all(env, "category-name")[0]?.className).toContain("[overflow-wrap:anywhere]");
        await press(env, must(env, "rename"));
        expect(dialog()?.textContent).not.toContain("40 caracteres");
    });

    it("renombra con PATCH sobre el id y avisa", async () => {
        const env = await open();
        await press(env, labelled(env, "Renombrar Mascotas"));
        expect((inDialog("input") as HTMLInputElement).value).toBe("Mascotas");
        await submit(env, "Perros");
        const [patch] = writes(env, "PATCH");
        expect(patch.request.url).toBe(`${env.url}/${PETS}`);
        patch.flush(category(PETS, "Perros"));
        await wait(250);
        await settle(env);
        env.http.expectOne(env.url).flush(fullList());
        await settle(env);
        expect(toasts()).toContain("Categoría renombrada.");
    });

    it("name_taken deja el diálogo abierto con el motivo en el campo y un doble toque manda una petición", async () => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, "renta");
        inDialog("form").dispatchEvent(new Event("submit", { cancelable: true }));
        const sent = writes(env, "POST");
        expect(sent).toHaveLength(1);
        sent[0].flush(...conflict("name_taken", { categoryId: householdCategoryId(2) }));
        await settle(env);
        expect(dialog()?.textContent).toContain("Ya existe una categoría con ese nombre.");
        expect(inDialog("input").getAttribute("aria-invalid")).toBe("true");
        expect(dialog()?.textContent).not.toContain("Restaurar");
    });

    it("name_archived ofrece restaurar la del categoryId, con su nombre vigente, y cierra al lograrlo", async () => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, "jardin viejo");
        writes(env, "POST")[0].flush(...conflict("name_archived", { categoryId: OLD }));
        await settle(env);
        expect(dialog()?.textContent).toContain("Hay una categoría archivada con ese nombre.");
        const restore = inDialog("[data-testid='category-restore']");
        expect(restore.textContent.trim()).toBe("Restaurar «Jardín viejo»");
        await press(env, restore);
        const [post] = writes(env, "POST");
        expect(post.request.url).toBe(`${env.url}/${OLD}/restaurar`);
        post.flush(category(OLD, "Jardín viejo"));
        await wait(250);
        await settle(env);
        env.http.expectOne(env.url).flush(fullList());
        await settle(env);
        expect(dialog()).toBeNull();
        expect(toasts()).toContain("Categoría restaurada.");
    });

    it("si restaurar desde el diálogo da con el tope, el texto se queda en el diálogo", async () => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, "Jardín viejo");
        writes(env, "POST")[0].flush(...conflict("name_archived", { categoryId: OLD }));
        await settle(env);
        await press(env, inDialog("[data-testid='category-restore']"));
        writes(env, "POST")[0].flush(
            ...fail(409, "limit_reached", [
                { field: "limit", message: "m", reason: "limit_reached", resource: "household_categories", limit: 15 },
            ]),
        );
        await settle(env);
        expect(inDialog("[data-testid='category-error']").textContent).toContain(
            "El hogar llegó al máximo de 15 categorías. Quita alguna para crear otra.",
        );
    });

    it.each([
        [403, "forbidden", "No tienes permiso para cambiar estas categorías."],
        [404, "not_found", "La categoría ya no existe."],
        [429, "too_many_requests", "Demasiados intentos."],
    ])("un %i al guardar se explica en el diálogo", async (status, code, message) => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, "Viajes");
        writes(env, "POST")[0].flush(...fail(status, code));
        await settle(env);
        expect(inDialog("[data-testid='category-error']").textContent).toContain(message);
    });

    it("un 400 de name va al campo", async () => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, "Viajes");
        writes(env, "POST")[0].flush(
            ...fail(400, "invalid_request", [{ field: "name", message: "Must be at most 40 characters." }]),
        );
        await settle(env);
        expect(dialog()?.textContent).toContain("El nombre puede tener hasta 40 caracteres.");
    });
});

describe("zx-category-manager: quitar y restaurar (F69 R6-R10, R30)", () => {
    async function remove(env: Env) {
        await press(env, labelled(env, "Quitar Mascotas"));
        const [request] = writes(env, "DELETE");
        expect(request.request.url).toBe(`${env.url}/${PETS}`);
        return request;
    }

    it("pregunta con el texto acordado y, si no se confirma, no manda nada", async () => {
        const env = await open({ confirm: false });
        await press(env, labelled(env, "Quitar Mascotas"));
        expect(env.confirm).toHaveBeenCalledWith({
            title: "¿Quitar «Mascotas»?",
            message: "Si ya se usó quedará archivada y el historial conservará su nombre; si no, se borra.",
            confirmLabel: "Quitar",
            destructive: true,
        });
        expect(writes(env, "DELETE")).toHaveLength(0);
    });

    it("quita, avisa, refresca y devuelve el foco al título si la fila desapareció", async () => {
        const env = await open();
        const request = await remove(env);
        request.flush(null, { status: 204, statusText: "No Content" });
        await settle(env);
        env.http.expectOne(env.url).flush(categoryList(householdCategories()));
        await settle(env);
        expect(toasts()).toContain("Categoría quitada.");
        expect(names(env)).not.toContain("Mascotas");
        expect(document.activeElement).toBe(query(env.el, "h2"));
    });

    it.each([
        ["household" as const, 2, "No se puede quitar: la usan 2 presupuestos vigentes o futuros."],
        ["household" as const, 1, "No se puede quitar: la usa 1 presupuesto vigente o futuro."],
        ["personal" as const, 3, "No se puede quitar: la usan 3 pagos recurrentes o compras a plazos activos."],
        ["personal" as const, 1, "No se puede quitar: la usa 1 pago recurrente o compra a plazos activa."],
    ])("category_in_use en el ámbito %s con %i", async (kind, count, message) => {
        const env = await open({ scope: kind === "household" ? HOME : PERSONAL });
        const request = await remove(env);
        request.flush(...conflict("category_in_use", { count }));
        await settle(env);
        expect(toasts()).toContain(message);
        expect(names(env)).toContain("Mascotas");
        env.http.expectNone(env.url);
    });

    it.each([
        [conflict("category_protected"), "Esta categoría no se puede quitar."],
        [fail(403, "forbidden"), "No tienes permiso para cambiar estas categorías."],
        [fail(500, "internal_server_error"), "No pudimos guardar los cambios. Inténtalo de nuevo."],
    ])("un rechazo al quitar se avisa", async (reply, message) => {
        const env = await open();
        const [body, init] = reply;
        (await remove(env)).flush(body, init);
        await settle(env);
        expect(toasts()).toContain(message);
    });

    it("un 404 avisa y refresca", async () => {
        const env = await open();
        (await remove(env)).flush(...fail(404, "not_found"));
        await settle(env);
        env.http.expectOne(env.url).flush(categoryList(householdCategories()));
        await settle(env);
        expect(toasts()).toContain("La categoría ya no existe.");
    });

    it("un segundo toque con la petición en vuelo no manda otra", async () => {
        const env = await open();
        await press(env, labelled(env, "Quitar Mascotas"));
        await press(env, labelled(env, "Quitar Mascotas"));
        expect(env.confirm).toHaveBeenCalledTimes(1);
        expect(writes(env, "DELETE")).toHaveLength(1);
    });

    it("restaura una archivada y avisa", async () => {
        const env = await open();
        await press(env, labelled(env, "Restaurar Jardín viejo"));
        const [post] = writes(env, "POST");
        expect(post.request.url).toBe(`${env.url}/${OLD}/restaurar`);
        post.flush(category(OLD, "Jardín viejo"));
        await settle(env);
        env.http.expectOne(env.url).flush(fullList());
        await settle(env);
        expect(toasts()).toContain("Categoría restaurada.");
    });

    it("restaurar la última archivada lleva el foco al título aunque su fila siga saliendo", async () => {
        const env = await open();
        const button = labelled(env, "Restaurar Jardín viejo");
        button.focus();
        await press(env, button);
        writes(env, "POST")[0].flush(category(OLD, "Jardín viejo"));
        await settle(env);
        env.http.expectOne(env.url).flush(categoryList(householdCategories()));
        await settle(env);
        expect(document.activeElement).toBe(query(env.el, "h2"));
    });

    it("restaurar desde el diálogo una que ya no existe avisa y refresca la lista", async () => {
        const env = await open();
        await press(env, must(env, "new-category"));
        await submit(env, "Jardín viejo");
        writes(env, "POST")[0].flush(...conflict("name_archived", { categoryId: OLD }));
        await settle(env);
        await press(env, inDialog("[data-testid='category-restore']"));
        writes(env, "POST")[0].flush(...fail(404, "not_found"));
        await settle(env);
        env.http.expectOne(env.url).flush(categoryList(householdCategories()));
        await settle(env);
        expect(inDialog("[data-testid='category-error']").textContent).toContain("La categoría ya no existe.");
    });

    it("un tope al restaurar muestra el texto del recurso", async () => {
        const env = await open();
        await press(env, labelled(env, "Restaurar Jardín viejo"));
        writes(env, "POST")[0].flush(
            ...fail(409, "limit_reached", [
                { field: "limit", message: "m", reason: "limit_reached", resource: "household_categories", limit: 15 },
            ]),
        );
        await settle(env);
        expect(toasts()).toContain("El hogar llegó al máximo de 15 categorías. Quita alguna para crear otra.");
    });
});

describe("zx-category-manager: topes (F69 R9)", () => {
    const notices = (env: Env) => all(env, "limit-notice").map((node) => node.textContent.trim());

    it("con 11 activas no avisa y con 12 sí, sin bloquear", async () => {
        const quiet = await open({ usage: { active: 11 } });
        expect(notices(quiet)).toEqual([]);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const near = await open({ usage: { active: 12 } });
        expect(notices(near).join(" ")).toContain("12 de 15 categorías en este hogar. Quedan 3.");
        expect(one(near, "new-category")?.getAttribute("aria-disabled")).toBeNull();
    });

    it.each([15, 17])("con %i activas bloquea crear y restaurar, enlazados al aviso", async (active) => {
        const env = await open({ usage: { active } });
        const create = must(env, "new-category");
        const restore = must(env, "restore");
        for (const button of [create, restore]) {
            expect(button.getAttribute("aria-disabled")).toBe("true");
            const reason = button.getAttribute("aria-describedby") ?? "";
            expect(env.el.querySelector(`[id='${reason}']`)?.textContent).toContain("El hogar llegó al máximo de 15");
        }
        await press(env, create);
        await press(env, restore);
        expect(dialog()).toBeNull();
        expect(writes(env, "POST")).toHaveLength(0);
    });

    it("con 100 propias bloquea solo crear", async () => {
        const env = await open({ scope: PERSONAL, usage: { total: 100 } });
        expect(one(env, "new-category")?.getAttribute("aria-disabled")).toBe("true");
        expect(one(env, "restore")?.getAttribute("aria-disabled")).toBeNull();
        expect(notices(env).join(" ")).toContain(
            "Llegaste al máximo de 100 categorías propias, contando las archivadas.",
        );
    });

    it("un hogar por encima de 15 las muestra todas", async () => {
        const many = categoryList(Array.from({ length: 18 }, (_, i) => category(ownCategoryId(i), `C${String(i)}`)));
        const env = await open({ usage: { active: 18 } }, many);
        expect(all(env, "category-row")).toHaveLength(18);
    });
});
