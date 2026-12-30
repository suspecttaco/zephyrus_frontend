import { vi } from "vitest";
import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, GROUP_ID, LUIS_ID, member, REA_ID } from "@app/core/groups/group-fixtures";
import {
    debtExpense,
    debtExpensePage,
    debtIn,
    EXPENSE_ID,
    MARIANA_ID,
} from "@app/core/household-debts/household-debts-fixtures";
import { query } from "@app/testing/dom";
import {
    ALIMENTOS,
    answer,
    choose,
    CATEGORIES_URL,
    categoryPage,
    DEBTS_URL,
    EXPENSES_URL,
    failure,
    fill,
    flushGroups,
    formTable,
    openForm,
    pick,
    resetBody,
    mountForm,
    settle,
    text,
    toastMessages,
    valueOf,
    type Env,
    type Mounted,
} from "./debts-testing";

afterEach(resetBody);

const FORMAT = /^[A-Za-z0-9_-]{8,64}$/;
const mariana = { me: MARIANA_ID, name: "Mariana" };
const luis = { me: LUIS_ID, name: "Luis" };

const submit = async (env: Mounted) => {
    query(env.el, "form").dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(env.fixture);
};
const alerts = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("zx-alert")].map(text);
const submitButton = (env: Pick<Env, "el">) => query(env.el, "button[type='submit']") as HTMLButtonElement;
const origin = (env: Pick<Env, "el">, label: string) =>
    pick([...env.el.querySelectorAll<HTMLElement>("[role='radio']")], (node) => text(node) === label);

async function fillNew(env: Mounted, debtor = MARIANA_ID) {
    choose(env, "¿Quién debe?", debtor);
    fill(env, "Concepto", "Súper de la semana");
    fill(env, "Monto de la deuda", "40.00");
    fill(env, "Monto del gasto", "100.00");
    choose(env, "Categoría", ALIMENTOS);
    await settle(env.fixture);
}

describe("diálogo: cuentas eliminadas", () => {
    const erased = member(MARIANA_ID, "MEMBER", { name: "Usuario eliminado", email: null, deleted: true });
    const members = [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "MEMBER"), erased];
    const optionsOf = (env: Pick<Env, "el">, label: string) => {
        const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
        return [...env.el.querySelectorAll<HTMLOptionElement>(`#${found?.htmlFor ?? "-"} option`)].map((o) => o.value);
    };

    const open = () => openForm({ me: ANA_ID, role: "SYSTEM_ADMIN" }, { members: { body: { data: members } } });

    it("no se ofrecen como quien debe ni como quien pagó", async () => {
        const env = await open();
        expect(optionsOf(env, "¿Quién debe?")).toEqual(["", LUIS_ID]);
        expect(optionsOf(env, "¿Quién pagó?")).toEqual([ANA_ID, LUIS_ID]);
    });

    it("un gasto que pagó una cuenta eliminada no se puede elegir", async () => {
        const env = await open();
        origin(env, "Gasto existente").click();
        await settle(env.fixture);
        env.http.expectOne((r) => r.url === EXPENSES_URL).flush(debtExpensePage([debtExpense({ paidBy: MARIANA_ID })]));
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='picker-choose']")).toBeNull();
        expect(text(query(env.el, "[data-testid='picker-unusable']"))).toBe("Quien lo pagó eliminó su cuenta.");
    });
});

describe("diálogo: gasto nuevo (R5)", () => {
    it("muestra el hogar, los campos del gasto nuevo y pide categorías y miembros", async () => {
        const env = await openForm(luis);
        expect(text(query(env.el, "h2"))).toBe("Registrar deuda");
        expect(env.el.textContent).toContain("Hogar: Familia Gómez");
        expect(origin(env, "Gasto nuevo").getAttribute("aria-checked")).toBe("true");
        for (const label of [
            "¿Quién debe?",
            "Concepto",
            "Monto de la deuda",
            "Monto del gasto",
            "Categoría",
            "Fecha",
            "Descripción del gasto",
            "Notas",
        ]) {
            expect(
                [...env.el.querySelectorAll("label")].some((l) => l.textContent.trim().startsWith(label)),
                label,
            ).toBe(true);
        }
        expect(env.el.querySelector("[data-testid='on-behalf']")).toBeNull();
        expect(submitButton(env).textContent.trim()).toBe("Registrar deuda");
        expect(env.seen["categories"]).toHaveLength(1);
        expect(env.seen["members"].length).toBeGreaterThanOrEqual(1);
    });

    it("la lista de deudores excluye al acreedor y la descripción sigue al concepto hasta que se edita", async () => {
        const env = await openForm(luis);
        const select = [...env.el.querySelectorAll("label")].find((l) =>
            l.textContent.trim().startsWith("¿Quién debe?"),
        );
        const options = [...env.el.querySelectorAll<HTMLOptionElement>(`#${select?.htmlFor ?? "-"} option`)];
        expect(options.map((o) => o.textContent.trim())).toEqual(["Elige a una persona", "Ana", "Rea", "Mariana"]);
        fill(env, "Concepto", "Gasolina");
        expect(valueOf(env, "Descripción del gasto")).toBe("Gasolina");
        fill(env, "Descripción del gasto", "Gasolina del coche");
        fill(env, "Concepto", "Gasolina mayo");
        expect(valueOf(env, "Descripción del gasto")).toBe("Gasolina del coche");
    });

    it("validación local: vacío no envía nada, enfoca el primer campo inválido y muestra los mensajes", async () => {
        const env = await openForm(luis);
        await submit(env);
        const text_ = env.el.textContent;
        expect(text_).toContain("Elige quién debe.");
        expect(text_).toContain("Escribe el concepto.");
        expect(text_).toContain("Escribe un monto mayor a cero.");
        expect(text_).toContain("Escribe el monto del gasto.");
        expect(text_).toContain("Elige una categoría.");
        env.http.expectNone((r) => r.method === "POST");
    });

    it("la deuda no puede superar el monto del gasto y el concepto y las notas respetan sus límites", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        fill(env, "Monto de la deuda", "120.00");
        await submit(env);
        expect(env.el.textContent).toContain("La deuda no puede superar el monto del gasto.");
        fill(env, "Monto de la deuda", "40.00");
        fill(env, "Concepto", "x".repeat(201));
        fill(env, "Notas", "y".repeat(501));
        await submit(env);
        expect(env.el.textContent).toContain("El concepto no puede superar 200 caracteres.");
        expect(env.el.textContent).toContain("Las notas no pueden superar 500 caracteres.");
        env.http.expectNone((r) => r.method === "POST");
    });

    it("envía el cuerpo NEW_EXPENSE con montos en centavos y sin fecha cuando es hoy, con una sola petición e Idempotency-Key", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        fill(env, "Notas", "  Para la semana ");
        const first = submit(env);
        const second = submit(env);
        await Promise.all([first, second]);
        const request = env.http.expectOne((r) => r.method === "POST" && r.url === DEBTS_URL);
        expect(request.request.body).toEqual({
            groupId: GROUP_ID,
            debtorId: MARIANA_ID,
            concept: "Súper de la semana",
            notes: "Para la semana",
            amountInCents: 4000,
            source: {
                type: "NEW_EXPENSE",
                categoryId: ALIMENTOS,
                description: "Súper de la semana",
                spentInCents: 10_000,
            },
        });
        expect(request.request.headers.get("Idempotency-Key")).toMatch(FORMAT);
        const created = debtIn("ACTIVE", { creditorUserId: LUIS_ID });
        request.flush(created, { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect(toastMessages()).toContain("Deuda registrada.");
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "household-debt-saved", id: created.id });
    });

    it("con una fecha distinta de hoy envía el mediodía local en ISO", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        fill(env, "Fecha", "2026-12-10");
        await submit(env);
        const request = env.http.expectOne((r) => r.method === "POST");
        expect((request.request.body as { source: { date: string } }).source.date).toBe("2026-12-10T12:00:00-06:00");
    });

    it("el administrador elige quién pagó, ve el aviso y envía paidBy solo si no es él", async () => {
        const env = await openForm({});
        expect(valueOf(env, "¿Quién pagó?")).toBe(ANA_ID);
        expect(env.el.querySelector("[data-testid='on-behalf']")).toBeNull();
        choose(env, "¿Quién pagó?", LUIS_ID);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='on-behalf']"))).toBe("Registras esta deuda en nombre de Luis.");
        await fillNew(env, MARIANA_ID);
        await submit(env);
        const request = env.http.expectOne((r) => r.method === "POST");
        expect((request.request.body as { source: { paidBy: string } }).source.paidBy).toBe(LUIS_ID);
    });

    it("un miembro no ve el selector de quién pagó y el cuerpo no lleva paidBy", async () => {
        const env = await openForm(luis);
        expect([...env.el.querySelectorAll("label")].some((l) => l.textContent.trim().startsWith("¿Quién pagó?"))).toBe(
            false,
        );
        await fillNew(env);
        await submit(env);
        const request = env.http.expectOne((r) => r.method === "POST");
        expect("paidBy" in (request.request.body as { source: object }).source).toBe(false);
    });

    it("un lector global o de grupo ve el aviso de solo lectura y no hay formulario", async () => {
        const reader = await openForm({ me: REA_ID, name: "Rea" });
        expect(text(query(reader.el, "[data-testid='read-only']"))).toBe(
            "Tu rol en este hogar es de solo lectura: no puedes registrar deudas.",
        );
        expect(reader.el.querySelector("form")).toBeNull();
    });

    it("el 400 por campo se pega al campo en español y deja el formulario editable", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        await submit(env);
        const request = env.http.expectOne((r) => r.method === "POST");
        const body = failure(400, "invalid_request", [
            { field: "source.description", message: "Must be at most 200 characters." },
            { field: "concept", message: "Must be at most 200 characters." },
        ]);
        request.flush(body.body, body.init);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("La descripción no puede superar 200 caracteres.");
        expect(env.el.textContent).toContain("El concepto no puede superar 200 caracteres.");
        expect(env.el.textContent).not.toContain("backend text");
        expect(submitButton(env).disabled).toBe(false);
    });

    it.each([
        [403, "forbidden", "Tu rol en este hogar no permite registrar esta deuda."],
        [409, "conflict", "No se pudo registrar la deuda: los datos cambiaron. Actualiza e inténtalo de nuevo."],
        [
            422,
            "unprocessable_entity",
            "Revisa los datos: el gasto o alguna de las personas ya no pertenece al hogar, o la deuda supera el gasto.",
        ],
    ])("un %i muestra el mensaje en español sin perder lo escrito", async (status, code, message) => {
        const env = await openForm(luis);
        await fillNew(env);
        await submit(env);
        const request = env.http.expectOne((r) => r.method === "POST");
        request.flush(failure(status, code).body, failure(status).init);
        await settle(env.fixture);
        expect(alerts(env)).toContain(message);
        expect(valueOf(env, "Concepto")).toBe("Súper de la semana");
        env.http.match((r) => r.url.includes("/miembros"));
    });

    it("un 404 de hogar avisa, descarta el hogar y cierra el modal", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        await submit(env);
        env.http.expectOne((r) => r.method === "POST").flush(failure(404, "not_found").body, failure(404).init);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Este hogar ya no existe o ya no tienes acceso.");
        expect(env.requestClose).toHaveBeenCalledOnce();
        expect(env.complete).not.toHaveBeenCalled();
        env.http.match(() => true);
    });

    it("un fallo de red avisa, no reenvía solo y el reintento repite la misma clave", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        await submit(env);
        const first = env.http.expectOne((r) => r.method === "POST");
        const key = first.request.headers.get("Idempotency-Key");
        first.error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='unknown-panel']"))).toBe(
            "No pudimos confirmar si se registró. Puedes volver a intentarlo: si ya se había registrado, no se duplicará.",
        );
        env.http.expectNone((r) => r.method === "POST");
        await submit(env);
        const second = env.http.expectOne((r) => r.method === "POST");
        expect(second.request.headers.get("Idempotency-Key")).toBe(key);
        second.flush(debtIn("ACTIVE"), { status: 200, statusText: "OK" });
        await settle(env.fixture);
        expect(env.complete).toHaveBeenCalledOnce();
    });

    it("sin otras personas en el hogar avisa y no hay a quién elegir", async () => {
        const only = [member(ANA_ID, "GROUP_ADMIN")];
        const env = await openForm({}, { members: { body: { data: only } } });
        expect(text(query(env.el, "[data-testid='no-debtors']"))).toBe(
            "No hay otras personas en el hogar a quienes registrar una deuda.",
        );
    });
});

describe("diálogo: gasto existente (R5)", () => {
    const own = () => debtExpense({ paidBy: LUIS_ID });
    const foreign = () =>
        debtExpense({ id: "55555555-5555-4555-8555-555555555502", description: "Renta", paidBy: ANA_ID });

    it("el selector pide /gastos del hogar, ordena por fecha y deja elegir solo los gastos que se pueden usar", async () => {
        const env = await openForm(luis);
        await settle(env.fixture);
        origin(env, "Gasto existente").click();
        await settle(env.fixture);
        const request = env.http.expectOne((r) => r.url === EXPENSES_URL);
        expect(request.request.params.get("grupo")).toBe(GROUP_ID);
        expect(request.request.params.get("sortBy")).toBe("date");
        expect(request.request.params.get("order")).toBe("desc");
        expect(request.request.params.get("limit")).toBe("20");
        request.flush(debtExpensePage([own(), foreign()]));
        await settle(env.fixture);
        expect(env.el.querySelectorAll("[data-testid='picker-row']")).toHaveLength(2);
        expect(env.el.querySelectorAll("[data-testid='picker-choose']")).toHaveLength(1);
        expect(text(query(env.el, "[data-testid='picker-unusable']"))).toBe("Lo registra Ana");
    });

    it("al elegir un gasto muestra el resumen, quita el pagador y excluye al acreedor de los deudores", async () => {
        const env = await openForm(luis);
        origin(env, "Gasto existente").click();
        await settle(env.fixture);
        env.http.expectOne((r) => r.url === EXPENSES_URL).flush(debtExpensePage([own()]));
        await settle(env.fixture);
        query(env.el, "[data-testid='picker-choose']").click();
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='chosen-expense']"))).toContain("Súper");
        expect(env.el.querySelector("[data-testid='change-expense']")).not.toBeNull();
        expect(
            [...env.el.querySelectorAll("label")].some((l) => l.textContent.trim().startsWith("Descripción del gasto")),
        ).toBe(false);
        fill(env, "Concepto", "Mi parte del súper");
        fill(env, "Monto de la deuda", "40.00");
        choose(env, "¿Quién debe?", MARIANA_ID);
        await submit(env);
        const request = env.http.expectOne((r) => r.method === "POST");
        expect((request.request.body as { source: unknown }).source).toEqual({
            type: "EXPENSE",
            expenseId: EXPENSE_ID,
        });
        expect(request.request.headers.get("Idempotency-Key")).toMatch(FORMAT);
    });

    it("sin gasto elegido muestra el aviso y no envía", async () => {
        const env = await openForm(luis);
        origin(env, "Gasto existente").click();
        await settle(env.fixture);
        env.http
            .match((r) => r.url === EXPENSES_URL)
            .forEach((r) => {
                r.flush(debtExpensePage([own()]));
            });
        await settle(env.fixture);
        fill(env, "Concepto", "x");
        fill(env, "Monto de la deuda", "10.00");
        choose(env, "¿Quién debe?", MARIANA_ID);
        await submit(env);
        expect(env.el.querySelector("[data-testid='expense-issue']")).not.toBeNull();
        env.http.expectNone((r) => r.method === "POST");
    });

    it("?gasto= precarga el gasto, fija el origen y el hogar del gasto, y lista las deudas que ya tiene", async () => {
        const withDebts = debtExpense({
            paidBy: LUIS_ID,
            debts: [
                {
                    id: debtIn("ACTIVE").id,
                    debtorUserId: ANA_ID,
                    amountInCents: 1000,
                    status: "ACTIVE",
                } as never,
            ],
        });
        const env = mountForm({ ...luis, query: `gasto=${EXPENSE_ID}` });
        await flushGroups(env);
        env.http.expectOne(`/api/v1/gastos/${EXPENSE_ID}`).flush(withDebts);
        await settle(env.fixture);
        await answer(env, formTable());
        expect(origin(env, "Gasto existente").getAttribute("aria-checked")).toBe("true");
        expect(env.el.querySelector("[data-testid='change-expense']")).not.toBeNull();
        expect(env.el.querySelectorAll("[data-testid='expense-debts'] li")).toHaveLength(1);
        expect(text(query(env.el, "[data-testid='expense-debts']"))).toContain("Activa");
    });

    it("?gasto= de un gasto ajeno al usuario no se puede registrar: aviso y botón bloqueado", async () => {
        const env = mountForm({ ...mariana, query: `gasto=${EXPENSE_ID}` });
        await flushGroups(env);
        env.http.expectOne(`/api/v1/gastos/${EXPENSE_ID}`).flush(debtExpense({ paidBy: ANA_ID }));
        await settle(env.fixture);
        await answer(env, formTable());
        expect(text(query(env.el, "[data-testid='not-usable']"))).toBe("Lo registra Ana");
        expect(submitButton(env).getAttribute("aria-disabled")).toBe("true");
    });

    it("?gasto= inexistente muestra «ya no existe»; uno que no es UUID se ignora sin pedir nada", async () => {
        const gone = mountForm({ ...luis, query: `gasto=${EXPENSE_ID}` });
        await flushGroups(gone);
        gone.http.expectOne(`/api/v1/gastos/${EXPENSE_ID}`).flush(failure(404, "not_found").body, failure(404).init);
        await settle(gone.fixture);
        expect(text(query(gone.el, "[data-testid='expense-gone']"))).toBe(
            "Ese gasto ya no existe o no está disponible.",
        );
        resetBody();
        const invalid = mountForm({ ...luis, query: "gasto=abc" });
        await flushGroups(invalid);
        expect(invalid.el.querySelector("[data-testid='expense-gone']")).toBeNull();
        invalid.http.expectNone((r) => r.url.startsWith("/api/v1/gastos"));
    });

    it("un 409 sobre un gasto existente explica los motivos posibles", async () => {
        const env = mountForm({ ...luis, query: `gasto=${EXPENSE_ID}&deudor=${MARIANA_ID}` });
        await flushGroups(env);
        env.http.expectOne(`/api/v1/gastos/${EXPENSE_ID}`).flush(debtExpense({ paidBy: LUIS_ID }));
        await settle(env.fixture);
        await answer(env, formTable());
        expect(valueOf(env, "¿Quién debe?")).toBe(MARIANA_ID);
        fill(env, "Concepto", "x");
        fill(env, "Monto de la deuda", "10.00");
        await submit(env);
        env.http.expectOne((r) => r.method === "POST").flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        expect(alerts(env).join(" ")).toContain("esa persona ya tiene una deuda por este gasto");
    });
});

describe("diálogo: cambios sin guardar y carga (R5, R12)", () => {
    it("hasUnsavedChanges es falso al abrir, verdadero tras escribir y falso tras guardar", async () => {
        const env = await openForm(luis);
        const dialog = env.fixture.componentInstance as { hasUnsavedChanges(): boolean };
        expect(dialog.hasUnsavedChanges()).toBe(false);
        await fillNew(env);
        expect(dialog.hasUnsavedChanges()).toBe(true);
        await submit(env);
        env.http
            .expectOne((r) => r.method === "POST")
            .flush(debtIn("ACTIVE", { creditorUserId: LUIS_ID }), { status: 201, statusText: "c" });
        await settle(env.fixture);
        expect(dialog.hasUnsavedChanges()).toBe(false);
    });

    it("«Cancelar» cierra el modal", async () => {
        const env = await openForm(luis);
        query(env.el, "[data-testid='cancel']").click();
        expect(env.requestClose).toHaveBeenCalledOnce();
    });

    it("mientras cargan los miembros muestra el esqueleto y sin formulario", async () => {
        const env = mountForm(luis);
        await flushGroups(env);
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(env.el.querySelector("form")).toBeNull();
        env.http.match(() => true);
    });

    it("sin hogar activo muestra el aviso y ofrece cerrar", async () => {
        const env = mountForm(luis);
        await flushGroups(env, []);
        expect(env.el.querySelector("form")).toBeNull();
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
        env.http.match(() => true);
    });

    it("no guarda nada en localStorage ni pide cuentas, movimientos o tablero", async () => {
        const spy = vi.spyOn(Storage.prototype, "setItem");
        const env = await openForm(luis);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
        const paths = env.urls.map((url) => new URL(url, "http://localhost").pathname);
        for (const forbidden of ["/cuentas", "/movimientos", "/tablero", "/auth/"]) {
            expect(paths.some((path) => path.includes(forbidden))).toBe(false);
        }
    });

    it("el formulario y el cuadro de origen usan el sistema de movimiento", async () => {
        const env = await openForm(luis);
        expect(env.el.querySelector("form.zx-content-in")).not.toBeNull();
        expect(env.el.querySelector("[data-testid='origin-help'].zx-content-in")).not.toBeNull();
    });
});

describe("diálogo: homónimos", () => {
    it("distingue por correo a los deudores con el mismo nombre", async () => {
        const env = mountForm(luis);
        await flushGroups(env);
        const members = [
            member(ANA_ID, "GROUP_ADMIN", { name: "Rea", email: "otra@example.com" }),
            member(LUIS_ID, "MEMBER"),
            member(REA_ID, "READER"),
        ];
        await answer(env, formTable(), { members: { body: { data: members } } });
        const label = [...env.el.querySelectorAll("label")].find((l) =>
            l.textContent.trim().startsWith("¿Quién debe?"),
        );
        const options = [...env.el.querySelectorAll<HTMLOptionElement>(`#${label?.htmlFor ?? "-"} option`)];
        expect(options.map((o) => o.textContent.trim())).toEqual([
            "Elige a una persona",
            "Rea (otra@example.com)",
            "Rea (rea@example.com)",
        ]);
    });
});

describe("diálogo: vencimiento (F68 R14-R16)", () => {
    const dueInput = (env: Pick<Env, "el">) =>
        query(env.el, "[data-testid='due-date-field'] input") as HTMLInputElement;

    it("es opcional con mínimo hoy y su ayuda; vacío no viaja y con fecha viaja tal cual", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        expect(dueInput(env).value).toBe("");
        expect(dueInput(env).min).toBe("2026-12-15");
        expect(text(query(env.el, "[data-testid='due-date-field']"))).toContain(
            "Les avisaremos a ambos antes de esa fecha, según sus recordatorios.",
        );
        fill(env, "Vence (opcional)", "2027-01-10");
        await submit(env);
        const request = env.http.expectOne((r) => r.method === "POST" && r.url === DEBTS_URL);
        expect((request.request.body as { dueDate?: string }).dueDate).toBe("2027-01-10");
    });

    it("una fecha pasada no envía y el 400 del servidor cae en el campo", async () => {
        const env = await openForm(luis);
        await fillNew(env);
        fill(env, "Vence (opcional)", "2026-12-14");
        await submit(env);
        env.http.expectNone((r) => r.method === "POST");
        expect(text(query(env.el, "[data-testid='due-date-field']"))).toContain("La fecha debe ser hoy o posterior.");
        fill(env, "Vence (opcional)", "2027-01-10");
        await submit(env);
        const { body, init } = failure(400, "invalid_request", [
            { field: "dueDate", message: "dueDate must be today or later" },
        ]);
        env.http.expectOne((r) => r.method === "POST").flush(body, init);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='due-date-field']"))).toContain("La fecha debe ser hoy o posterior.");
        expect(env.el.textContent).not.toContain("today or later");
        expect(valueOf(env, "Concepto")).toBe("Súper de la semana");
    });

    it("un gasto existente también admite vencimiento y cuenta como cambio", async () => {
        const env = await openForm(luis);
        const dialog = env.fixture.componentInstance as { hasUnsavedChanges(): boolean };
        expect(dialog.hasUnsavedChanges()).toBe(false);
        fill(env, "Vence (opcional)", "2027-01-10");
        expect(dialog.hasUnsavedChanges()).toBe(true);
        origin(env, "Gasto existente").click();
        await settle(env.fixture);
        expect(dueInput(env).value).toBe("2027-01-10");
    });
});

describe("diálogo: categorías del hogar (F69 R14, R16)", () => {
    it.each([
        ["unknown_category", "La categoría ya no existe. Elige otra."],
        ["category_archived", "Esa categoría está archivada. Elige otra."],
    ])("un 422 %s marca la categoría, la vacía, recarga y conserva lo escrito", async (reason, message) => {
        const env = await openForm(luis);
        await fillNew(env);
        await submit(env);
        const post = env.http.expectOne((r) => r.method === "POST" && r.url === DEBTS_URL);
        post.flush(
            {
                error: {
                    code: "unprocessable_entity",
                    message: "English.",
                    details: [{ field: "categoryId", reason, message: "English." }],
                },
            },
            { status: 422, statusText: "e" },
        );
        await settle(env.fixture);
        env.http.expectOne(CATEGORIES_URL).flush(categoryPage());
        await settle(env.fixture);
        expect(env.el.textContent).toContain(message);
        const select = [...env.el.querySelectorAll("select")].find((node) =>
            [...node.options].some((option) => option.textContent.trim() === "Alimentos"),
        );
        expect(select?.value).toBe("");
        expect((query(env.el, "input[placeholder='0.00']") as HTMLInputElement).value).toBe("40.00");
    });
});
