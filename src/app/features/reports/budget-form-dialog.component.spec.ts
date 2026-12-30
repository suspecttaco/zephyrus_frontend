import { queryInput } from "@app/testing/dom";
import { category, householdCategories, ownCategoryId } from "@app/core/categories/categories-testing";
import { categoryList } from "@app/core/categories/categories-testing";
import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, REA_ID, trio } from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { ALIMENTOS_ID, budget } from "./reports-fixtures";
import {
    answer,
    BUDGETS_URL,
    byTestId,
    CATEGORIES_URL,
    choose,
    failure,
    fill,
    flushGroups,
    MEMBERS_URL,
    mountBudgetForm,
    must,
    resetBody,
    rosterTable,
    selectOf,
    settle,
    text,
    toastMessages,
    type SetupOptions,
    type Table,
} from "./reports-testing";

const table = (): Table => ({ ...rosterTable(), categories: { url: CATEGORIES_URL, fallback: categoryList() } });

type Env = ReturnType<typeof mountBudgetForm>;

async function openForm(options: SetupOptions = {}, params: Record<string, string> = {}) {
    const env = mountBudgetForm(options, params);
    await flushGroups(env);
    await answer(env, table());
    await answer(env, table());
    return env;
}

const posts = (env: Env) => env.http.match((r) => r.method === "POST" && r.url === BUDGETS_URL);

async function press(env: Env, element: HTMLElement): Promise<void> {
    element.click();
    await settle(env.fixture);
}

const submit = (env: Env) => press(env, must(byTestId(env, "submit")));
const otherPeriod = (env: Env) => press(env, query(env.el, "[role='radio']:not([aria-checked='true'])"));

function fillValid(env: Env, amount = "4000.10"): void {
    choose(env, "Categoría", ALIMENTOS_ID);
    fill(env, "Límite", amount);
}

afterEach(() => {
    resetBody();
});

describe("BudgetFormDialogComponent", () => {
    it("R1: título, hogar, nota de no edición, campos, periodo y pie del mockup", async () => {
        const env = await openForm();
        expect(text(env.el.querySelector("h2"))).toBe("Registrar presupuesto");
        expect(text(env.el.querySelector("#d-id"))).toBe("Hogar: Familia Gómez");
        expect(text(byTestId(env, "no-edit"))).toContain(
            "Un presupuesto no se puede editar ni eliminar después; si te equivocas, tendrás que dejarlo hasta que termine su periodo.",
        );
        expect([...env.el.querySelectorAll("label")].map((label) => text(label))).toEqual(["Categoría", "Límite"]);
        expect(text(selectOf(env.el).options[0])).toBe("Elige una categoría");
        expect(env.el.querySelector("input[placeholder='0.00']")).not.toBeNull();
        expect(env.el.querySelector("[role='radiogroup'][aria-label='Tipo de periodo']")).not.toBeNull();
        expect([...env.el.querySelectorAll("[role='radio']")].map((radio) => text(radio))).toEqual([
            "Un mes",
            "Otro periodo",
        ]);
        expect(text(env.el.querySelector("[data-testid='month-label']"))).toBe("diciembre de 2026");
        expect(env.el.querySelector("[data-testid='month-today']")).toBeNull();
        expect(text(env.el)).toContain("Volver a presupuestos");
        expect(text(byTestId(env, "submit"))).toBe("Guardar");
    });

    it("«Volver a presupuestos» pide cerrar el modal", async () => {
        const env = await openForm();
        const back = must([...env.el.querySelectorAll("button")].find((b) => text(b) === "Volver a presupuestos"));
        await press(env, back);
        expect(env.requestClose).toHaveBeenCalledOnce();
    });

    it("«Un mes» envía un solo POST con el cuerpo exacto, cierra y avisa a la lista", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const [request] = posts(env);
        expect(must(request).request.body).toEqual({
            groupId: GROUP_ID,
            categoryId: ALIMENTOS_ID,
            limitAmountInCents: 400_010,
            periodStart: "2026-12-01T00:00:00-06:00",
            periodEnd: "2027-01-01T00:00:00-06:00",
        });
        expect(must(request).request.headers.has("Idempotency-Key")).toBe(false);
        const created = budget();
        must(request).flush(created, { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "budget-saved", id: created.id });
        expect(env.router.url).toBe("/presupuestos");
        expect(toastMessages()).toContain("Presupuesto registrado.");
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });

    it("«Otro periodo» incluye el día «Hasta»: periodEnd es el inicio del día siguiente", async () => {
        const env = await openForm();
        await otherPeriod(env);
        fillValid(env, "250");
        fill(env, "Desde", "2026-12-01");
        fill(env, "Hasta", "2026-12-15");
        await submit(env);
        expect(must(posts(env)[0]).request.body).toMatchObject({
            limitAmountInCents: 25_000,
            periodStart: "2026-12-01T00:00:00-06:00",
            periodEnd: "2026-12-16T00:00:00-06:00",
        });
    });

    it("un mes futuro navega al mes de periodStart con el parámetro", async () => {
        const env = await openForm();
        fillValid(env);
        await press(env, query(env.el, "[data-testid='month-next']"));
        await submit(env);
        const [request] = posts(env);
        expect(must(request).request.body).toMatchObject({ periodStart: "2027-01-01T00:00:00-06:00" });
        must(request).flush(
            budget({ periodStart: "2027-01-01T06:00:00.000Z", periodEnd: "2027-02-01T06:00:00.000Z" }),
            { status: 201, statusText: "Created" },
        );
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos?mes=2027-01");
    });

    it.each([["0"], [""], ["-4"]])("el límite %j no se envía", async (amount) => {
        const env = await openForm();
        choose(env, "Categoría", ALIMENTOS_ID);
        fill(env, "Límite", amount);
        await submit(env);
        expect(posts(env)).toHaveLength(0);
        expect(text(env.el)).toContain("Escribe un límite válido");
    });

    it("la categoría es obligatoria", async () => {
        const env = await openForm();
        fill(env, "Límite", "10");
        await submit(env);
        expect(posts(env)).toHaveLength(0);
        expect(text(env.el)).toContain("Elige una categoría.");
    });

    it.each([
        ["2026-12-10", "2026-12-09", "anterior"],
        ["2028-01-01", "2029-01-01", "366 días"],
    ])("el periodo %s a %s se rechaza antes de enviar (%s)", async (from, to, fragment) => {
        const env = await openForm();
        await otherPeriod(env);
        fillValid(env);
        fill(env, "Desde", from);
        fill(env, "Hasta", to);
        await submit(env);
        expect(posts(env)).toHaveLength(0);
        expect(text(env.el)).toContain(fragment);
    });

    it("366 días exactos se envían", async () => {
        const env = await openForm();
        await otherPeriod(env);
        fillValid(env);
        fill(env, "Desde", "2028-01-01");
        fill(env, "Hasta", "2028-12-31");
        await submit(env);
        expect(posts(env)).toHaveLength(1);
    });

    it("un doble toque síncrono hace un solo POST", async () => {
        const env = await openForm();
        fillValid(env);
        const form = must(env.el.querySelector("form"));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(env.fixture);
        expect(posts(env)).toHaveLength(1);
    });

    it.each([
        [409, "conflict", "Ya existe un presupuesto de esa categoría que se cruza con ese periodo."],
        [
            422,
            "unprocessable_entity",
            "No se pudo registrar: revisa que la categoría exista y que el periodo no pase de 366 días.",
        ],
    ])("un %i muestra su texto, deja los datos intactos y no reenvía", async (status, code, message) => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(status, code);
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(env.el)).toContain(message);
        expect(selectOf(env.el).value).toBe(ALIMENTOS_ID);
        expect(env.complete).not.toHaveBeenCalled();
        expect(posts(env)).toHaveLength(0);
    });

    it("400 se ve en el campo que corresponde", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        must(posts(env)[0]).flush(
            {
                error: {
                    code: "invalid_request",
                    message: "x",
                    details: [{ field: "limitAmountInCents", message: "Must be at least 1 value." }],
                },
            },
            { status: 400, statusText: "e" },
        );
        await settle(env.fixture);
        expect(text(env.el)).toContain("Escribe un límite válido");
    });

    it("429 informa el tiempo de espera", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(429, "too_many_requests", { "Retry-After": "9" });
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(env.el)).toContain("Espera 9 segundos");
    });

    it.each([[500], [503]])("un %i queda como no confirmado, con «Revisar» y sin reintentar", async (status) => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(status, status === 503 ? "service_unavailable" : "internal_server_error");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(env, "unknown-panel"))).toContain(
            "No pudimos confirmar si se guardó. Revisa tus presupuestos antes de reintentar.",
        );
        expect(posts(env)).toHaveLength(0);
        await press(env, must(byTestId(env, "review")));
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "budget-saved", id: "" });
        expect(env.router.url).toBe("/presupuestos");
    });

    it("403 muestra el texto de permiso y conserva el hogar si todavía se puede leer", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(403, "forbidden");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        for (let round = 0; round < 2; round++) {
            for (const request of env.http.match((r) => r.url === MEMBERS_URL)) {
                request.flush({ data: trio() });
            }
            await settle(env.fixture);
        }
        expect(text(env.el)).toContain("Solo la administración del hogar puede registrar presupuestos.");
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
    });

    it("403 con el hogar ya ilegible lo descarta", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(403, "forbidden");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        for (const request of env.http.match((r) => r.url === MEMBERS_URL)) {
            request.flush(body, init);
        }
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
    });

    it("el hogar del cuerpo se fija al enviar aunque se cambie de hogar a mitad de vuelo", async () => {
        const env = mountBudgetForm();
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Otra casa" })]);
        await answer(env, table());
        fillValid(env);
        await submit(env);
        const [request] = posts(env);
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        must(request).flush(budget(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect((must(request).request.body as { groupId: string }).groupId).toBe(GROUP_ID);
        expect(posts(env)).toHaveLength(0);
    });

    it("con cambios sin guardar pide descartar y sin cambios no", async () => {
        const env = await openForm();
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        fill(env, "Límite", "10");
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it.each([
        ["miembro", { me: LUIS_ID }],
        ["lector del grupo", { me: REA_ID }],
        ["lector global", { role: "READER" }],
    ] as const)("R3: el %s ve el aviso y ningún formulario", async (_, options) => {
        const env = await openForm(options);
        expect(text(byTestId(env, "read-only"))).toBe("Solo la administración del hogar puede registrar presupuestos.");
        expect(env.el.querySelector("form")).toBeNull();
        expect(byTestId(env, "submit")).toBeNull();
    });

    it("R3: la categoría del enlace llega puesta y no cuenta como cambio; una desconocida se ignora", async () => {
        const known = await openForm({}, { categoria: ALIMENTOS_ID });
        expect(selectOf(known.el).value).toBe(ALIMENTOS_ID);
        expect(known.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        resetBody();
        const unknown = await openForm({}, { categoria: "c0000000-0000-4000-8000-0000000000ff" });
        expect(selectOf(unknown.el).value).toBe("");
        resetBody();
        const garbage = await openForm({}, { categoria: "nada" });
        expect(selectOf(garbage.el).value).toBe("");
    });

    it("si el catálogo falla muestra «Reintentar» y lo vuelve a pedir", async () => {
        const env = mountBudgetForm();
        await flushGroups(env);
        await answer(env, table(), { categories: { fail: 500 } });
        expect(text(byTestId(env, "categories-error"))).toContain("No pudimos cargar las categorías.");
        const retry = must(
            [...must(byTestId(env, "categories-error")).querySelectorAll("button")].find(
                (b) => text(b) === "Reintentar",
            ),
        );
        await press(env, retry);
        expect(env.http.match((r) => r.url === CATEGORIES_URL)).toHaveLength(1);
    });

    it("sin hogar lo dice dentro del modal", async () => {
        const env = mountBudgetForm();
        await flushGroups(env, []);
        expect(byTestId(env, "no-house")).not.toBeNull();
        expect(env.el.querySelector("form")).toBeNull();
        expect(TestBed.inject(ToastService).toasts()).toHaveLength(0);
    });
});

describe("BudgetFormDialogComponent: administrador del sistema", () => {
    it.each([
        ["miembro", LUIS_ID],
        ["lector", REA_ID],
    ] as const)("que es %s del hogar ve el aviso y ningún formulario", async (_, me) => {
        const env = await openForm({ role: "SYSTEM_ADMIN", me });
        expect(byTestId(env, "read-only")).not.toBeNull();
        expect(env.el.querySelector("form")).toBeNull();
    });

    it("espera el roster y muestra el error como los demás", async () => {
        const env = mountBudgetForm({ role: "SYSTEM_ADMIN" });
        await flushGroups(env);
        expect(env.el.querySelector("form")).toBeNull();
        await answer(env, table(), { members: { fail: 500 } });
        expect(env.el.querySelector("form")).toBeNull();
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
    });
});

describe("registro de presupuesto: tope (F66)", () => {
    it("el tope no se presenta como cruce de periodos y conserva lo escrito", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(409, "limit_reached");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(env.el)).toContain("Llegaste a un límite de la aplicación.");
        expect(text(env.el)).not.toContain("se cruza con ese periodo");
        expect(selectOf(env.el).value).toBe(ALIMENTOS_ID);
    });
});

describe("BudgetFormDialogComponent: categorías del hogar (F69 R16, R22)", () => {
    const PETS = ownCategoryId(1);
    const withArchived = (): Table => ({
        ...rosterTable(),
        categories: {
            url: CATEGORIES_URL,
            fallback: categoryList([...householdCategories(), category(PETS, "Mascotas", { archived: true })]),
        },
    });

    it("no ofrece archivadas y el enlace con una archivada abre sin preselección", async () => {
        const env = mountBudgetForm({}, { categoria: PETS });
        await flushGroups(env);
        await answer(env, withArchived());
        await answer(env, withArchived());
        expect(selectOf(env.el).value).toBe("");
        expect([...selectOf(env.el).options].map((option) => text(option))).not.toContain("Mascotas");
    });

    it.each([
        ["unknown_category", "La categoría ya no existe. Elige otra."],
        ["category_archived", "Esa categoría está archivada. Elige otra."],
    ])("un 422 %s marca el campo, lo vacía, recarga y conserva el límite", async (reason, message) => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(422, "unprocessable_entity");
        must(posts(env)[0]).flush(
            { error: { ...body.error, details: [{ field: "categoryId", reason, message: "English." }] } },
            init,
        );
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === CATEGORIES_URL)).toHaveLength(1);
        expect(text(env.el)).toContain(message);
        expect(text(env.el)).not.toContain("Elige una categoría.");
        expect(selectOf(env.el).value).toBe("");
        expect(queryInput(env.el, "input[placeholder='0.00']").value).toBe("4000.10");
    });
});
