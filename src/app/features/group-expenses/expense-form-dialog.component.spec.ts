import { category, ownCategoryId } from "@app/core/categories/categories-testing";
import { categoryList } from "@app/core/categories/categories-testing";
import { TestBed } from "@angular/core/testing";
import type { GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import {
    ANA_ID,
    group,
    GROUP_ID,
    LUIS_ID,
    member,
    OTHER_GROUP_ID,
    REA_ID,
    trio,
} from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { ALIMENTOS_ID, categories, categoryPage, expense } from "./expense-fixtures";
import { ExpenseMutations } from "./expense-mutations.service";
import { ExpenseFormDialogComponent } from "./expense-form-dialog.component";
import {
    API,
    CATEGORIES_URL,
    EXPENSES_URL,
    failure,
    flushActive,
    flushCategories,
    GROUPS_URL,
    mountDialog,
    resetBody,
    settle,
    SPLIT_URL,
} from "./expenses-testing";
import type { Member } from "@app/core/groups";

const MEMBERS_URL = `${GROUPS_URL}/${GROUP_ID}/miembros`;
const OTHER_MEMBERS_URL = `${GROUPS_URL}/${OTHER_GROUP_ID}/miembros`;
const FAMILIA = group({ name: "Familia Gómez" });
const CASA = group({ id: OTHER_GROUP_ID, name: "Casa de playa" });
const CREATED_ID = "55555555-5555-4555-8555-555555555555";
const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

async function setup(
    options: { role?: GlobalRole; me?: string; members?: Member[]; groups?: ReturnType<typeof group>[] } = {},
) {
    const { role = "MEMBER", me = ANA_ID, members = trio(), groups = [FAMILIA] } = options;
    const v = mountDialog(ExpenseFormDialogComponent, {}, role, me);
    await flushActive(v.http, groups);
    await flushCategories(v.http);
    await settle(v.fixture);
    const first = [...groups].sort((a, b) => a.name.localeCompare(b.name, "es-MX"))[0];
    v.http.expectOne(first.id === OTHER_GROUP_ID ? OTHER_MEMBERS_URL : MEMBERS_URL).flush({ data: members });
    await settle(v.fixture);
    return v;
}

type View = Awaited<ReturnType<typeof setup>>;

describe("ExpenseFormDialogComponent: homónimos", () => {
    it("distingue por correo a quienes comparten nombre, en «Quién pagó» y en el reparto", async () => {
        const members = [
            member(ANA_ID, "GROUP_ADMIN"),
            member(LUIS_ID, "MEMBER", { name: "Rea", email: "otra@example.com" }),
            member(REA_ID, "READER"),
        ];
        const v = await setup({ members });
        const select = v.field("Quién pagó") as unknown as HTMLSelectElement;
        const labels = ["Tú", "Rea (otra@example.com)", "Rea (rea@example.com)"];
        expect([...select.options].map((o) => o.textContent.trim())).toEqual(labels);
        for (const label of labels) {
            expect(box(v, label)).not.toBeNull();
        }
    });
});

const erased = (id: string) => member(id, "MEMBER", { name: "Usuario eliminado", email: null, deleted: true });
const names = (v: View) =>
    [...v.el.querySelectorAll("[data-testid='split-row'] label > span[id]")].map((node) => node.textContent.trim());

describe("ExpenseFormDialogComponent: cuentas eliminadas", () => {
    it("un gasto nuevo no las ofrece como pagador ni participante, ni las marca", async () => {
        const v = await setup({ members: [member(ANA_ID, "GROUP_ADMIN"), erased(LUIS_ID), member(REA_ID, "MEMBER")] });
        const select = v.field("Quién pagó") as unknown as HTMLSelectElement;
        expect([...select.options].map((o) => o.textContent.trim())).toEqual(["Tú", "Rea"]);
        expect(names(v)).toEqual(["Tú", "Rea"]);
        fillValid(v);
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(sent(request).participants).toEqual([{ userId: ANA_ID }, { userId: REA_ID }]);
    });

    it("la edición conserva a quien ya figuraba y no añade a las que no", async () => {
        const id = "99999999-9999-4999-8999-999999999999";
        const v = mountDialog(ExpenseFormDialogComponent, { id }, "MEMBER", ANA_ID);
        await flushActive(v.http, [FAMILIA]);
        v.http.expectOne(`${EXPENSES_URL}/${id}`).flush(expense({ id }));
        await settle(v.fixture);
        const participants = new Set(expense({ id }).participations.map((part) => part.userId));
        const members = [
            member(ANA_ID, "GROUP_ADMIN"),
            erased(LUIS_ID),
            erased("ffffffff-ffff-4fff-8fff-ffffffff7a8b"),
        ];
        expect(participants.has(LUIS_ID)).toBe(true);
        v.http.expectOne(MEMBERS_URL).flush({ data: members });
        await settle(v.fixture);
        await flushCategories(v.http);
        await settle(v.fixture);
        expect(names(v)).toEqual(["Tú", "Usuario eliminado"]);
    });
});

const radio = (v: View, label: string) =>
    [...v.el.querySelectorAll("[role='radio']")].find((r) => r.textContent.trim() === label) as HTMLElement;

const box = (v: View, label: string): HTMLInputElement | null =>
    [...v.el.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find(
        (input) => v.el.querySelector(`#${input.getAttribute("aria-labelledby") ?? "-"}`)?.textContent.trim() === label,
    ) ?? null;

interface SentBody {
    groupId: string;
    paidBy?: string;
    participants: unknown[];
}
const sent = (request: { request: { body: unknown } }) => request.request.body as SentBody;

function fillValid(v: View, patch: { description?: string; amount?: string } = {}) {
    v.type("Descripción", patch.description ?? "Despensa");
    v.type("Monto total", patch.amount ?? "1860.00");
    v.choose("Categoría", ALIMENTOS_ID);
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("ExpenseFormDialogComponent", () => {
    it("muestra los campos en orden con el editor de división y los botones", async () => {
        const v = await setup();
        expect(query(v.el, "h2").textContent.trim()).toBe("Registrar gasto compartido");
        expect(v.el.textContent).toContain("Se registrará en Familia Gómez.");
        const labels = [...v.el.querySelectorAll("form label")]
            .map((l) => l.textContent.trim())
            .filter((t) => ["Descripción", "Monto total", "Categoría", "Fecha", "Quién pagó", "Notas"].includes(t));
        expect(labels).toEqual(["Descripción", "Monto total", "Categoría", "Fecha", "Quién pagó", "Notas"]);
        expect(v.field("Descripción").getAttribute("placeholder")).toBe("Ej. Súper de la quincena");
        expect(v.field("Descripción").getAttribute("maxlength")).toBe("200");
        expect(v.field("Notas").tagName).toBe("TEXTAREA");
        expect(v.field("Notas").getAttribute("placeholder")).toBe("Opcional, hasta 1000 caracteres.");
        expect(v.field("Notas").getAttribute("maxlength")).toBe("1000");
        expect(query(v.el, "zx-split-editor").textContent).toContain("División");
        expect(v.el.querySelector("button[type='submit']")?.textContent.trim()).toBe("Guardar gasto del grupo");
        expect(v.el.textContent).toContain("Cancelar");
        const select = v.field("Categoría") as unknown as HTMLSelectElement;
        expect([...select.options].map((o) => o.textContent.trim())).toEqual([
            "Elige una categoría",
            "Alimentos",
            "Renta",
            "Servicios",
            "Transporte",
            "Entretenimiento",
            "Salud",
            "Otros",
        ]);
        expect(select.value).toBe("");
    });

    it("la fecha es hoy por omisión y los miembros y categorías se piden una sola vez", async () => {
        const v = await setup();
        expect(v.field("Fecha").value).toBe("2026-12-15");
        v.http.expectNone(MEMBERS_URL);
        v.http.expectNone((r) => r.url === CATEGORIES_URL);
    });

    it("el administrador del grupo ve el selector «Quién pagó» con los miembros y se preselecciona a sí mismo", async () => {
        const v = await setup();
        const select = v.field("Quién pagó") as unknown as HTMLSelectElement;
        expect([...select.options].map((o) => o.textContent.trim())).toEqual(["Tú", "Luis", "Rea"]);
        expect(select.value).toBe(ANA_ID);
    });

    it("un miembro corriente no ve el selector: «Pagas tú este gasto.» y el cuerpo no lleva paidBy", async () => {
        const v = await setup({ me: LUIS_ID });
        expect(v.has("Quién pagó")).toBe(false);
        expect(query(v.el, "[data-testid='fixed-payer']").textContent.trim()).toBe("Pagas tú este gasto.");
        fillValid(v);
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(request.request.body).not.toHaveProperty("paidBy");
        request.flush(expense({ id: CREATED_ID }), { status: 201, statusText: "Created" });
    });

    it("las validaciones locales no llegan al servidor", async () => {
        const v = await setup();
        await v.submit();
        expect(v.errors("Descripción")).toEqual(["Escribe la descripción del gasto."]);
        expect(v.errors("Monto total")).toEqual(["Escribe un monto mayor que cero."]);
        expect(v.errors("Categoría")).toEqual(["Elige una categoría."]);
        v.http.expectNone(SPLIT_URL);
        v.type("Descripción", "   ");
        for (const bad of ["0", "abc", ""]) {
            v.type("Monto total", bad);
            await v.submit();
            expect(v.errors("Monto total")).toEqual(["Escribe un monto mayor que cero."]);
        }
        v.http.expectNone(SPLIT_URL);
    });

    it("envía el cuerpo equal exacto, sin notes, date ni paidBy, y con 201 avisa y completa con expense-saved", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({
            groupId: GROUP_ID,
            categoryId: ALIMENTOS_ID,
            description: "Despensa",
            amountInCents: 186_000,
            splitType: "equal",
            participants: [{ userId: ANA_ID }, { userId: LUIS_ID }, { userId: REA_ID }],
        });
        request.flush(expense({ id: CREATED_ID }), { status: 201, statusText: "Created" });
        await settle(v.fixture);
        expect(toasts()).toContain("Gasto registrado.");
        expect(v.complete).toHaveBeenCalledWith({ type: "expense-saved", id: CREATED_ID });
    });

    it("con nota, fecha anterior y otro pagador añade notes, date a mediodía civil y paidBy", async () => {
        const v = await setup();
        fillValid(v, { description: "  Renta " });
        v.type("Notas", " Quincena ");
        v.type("Fecha", "2026-12-01");
        v.choose("Quién pagó", LUIS_ID);
        await v.submit();
        const body = v.http.expectOne(SPLIT_URL).request.body as Record<string, unknown>;
        expect(body["description"]).toBe("Renta");
        expect(body["notes"]).toBe("Quincena");
        expect(body["date"]).toBe("2026-12-01T12:00:00-06:00");
        expect(body["paidBy"]).toBe(LUIS_ID);
    });

    it("desmarcar a la lectora envía solo a los marcados, en el orden de la lista y sin montos", async () => {
        const v = await setup();
        fillValid(v);
        box(v, "Rea")?.click();
        await settle(v.fixture);
        await v.submit();
        expect(sent(v.http.expectOne(SPLIT_URL)).participants).toEqual([{ userId: ANA_ID }, { userId: LUIS_ID }]);
    });

    it("personalizada con la suma correcta envía exact con los montos en centavos y en el orden de la lista", async () => {
        const v = await setup();
        fillValid(v, { amount: "100.00" });
        radio(v, "Personalizada").click();
        await settle(v.fixture);
        v.type("Monto de Luis", "33.34");
        v.type("Monto de Rea", "33.32");
        await v.submit();
        const body = v.http.expectOne(SPLIT_URL).request.body as { splitType: string; participants: unknown[] };
        expect(body.splitType).toBe("exact");
        expect(body.participants).toEqual([
            { userId: ANA_ID, amountInCents: 3334 },
            { userId: LUIS_ID, amountInCents: 3334 },
            { userId: REA_ID, amountInCents: 3332 },
        ]);
    });

    it("personalizada con la suma incorrecta no envía y lleva el foco al alerta", async () => {
        const v = await setup();
        fillValid(v, { amount: "100.00" });
        radio(v, "Personalizada").click();
        await settle(v.fixture);
        v.type("Monto de Luis", "40.00");
        await v.submit();
        v.http.expectNone(SPLIT_URL);
        const alert = query(v.el, "[data-testid='split-error']");
        expect(alert.textContent).toContain("La división debe sumar $100.00");
        expect(document.activeElement).toBe(alert);
    });

    it("personalizada con un monto vacío no envía y lo pide por su nombre", async () => {
        const v = await setup();
        fillValid(v, { amount: "100.00" });
        radio(v, "Personalizada").click();
        await settle(v.fixture);
        v.type("Monto de Luis", "");
        await v.submit();
        v.http.expectNone(SPLIT_URL);
        expect(v.el.textContent).toContain("Escribe lo que corresponde a Luis.");
    });

    it("sin nadie marcado no envía y muestra el mensaje", async () => {
        const v = await setup();
        fillValid(v);
        for (const name of ["Tú", "Luis", "Rea"]) {
            box(v, name)?.click();
        }
        await settle(v.fixture);
        await v.submit();
        v.http.expectNone(SPLIT_URL);
        expect(v.el.textContent).toContain("Elige al menos una persona para dividir el gasto.");
    });

    it("un doble clic envía un solo POST", async () => {
        const v = await setup();
        fillValid(v);
        const form = query(v.el, "form");
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(v.fixture);
        const requests = v.http.match(SPLIT_URL);
        expect(requests).toHaveLength(1);
        requests[0]?.flush(expense({ id: CREATED_ID }), { status: 201, statusText: "Created" });
    });

    it("un segundo disparo tras el 201 no envía otra petición", async () => {
        const v = await setup();
        fillValid(v);
        const page = v.fixture.componentInstance as unknown as { onSubmit(event: Event): Promise<void> };
        const first = page.onSubmit(new Event("submit", { cancelable: true }));
        await settle(v.fixture);
        v.http.expectOne(SPLIT_URL).flush(expense({ id: CREATED_ID }), { status: 201, statusText: "Created" });
        await first;
        await page.onSubmit(new Event("submit", { cancelable: true }));
        expect(v.http.match(SPLIT_URL)).toHaveLength(0);
    });

    it("un 400 por descripción se traduce y se muestra bajo el campo", async () => {
        const v = await setup();
        fillValid(v, { description: "x".repeat(201) });
        await v.submit();
        const { body, init } = failure(400, "invalid_request", [
            { field: "description", message: "Must be at most 200 characters." },
        ]);
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.errors("Descripción")).toEqual(["La descripción admite hasta 200 caracteres."]);
        expect(v.el.textContent).not.toContain("backend text");
    });

    it("un 400 por participants se muestra en el editor", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(400, "invalid_request", [
            { field: "participants", message: "Each user may appear only once." },
        ]);
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='split-blocking']").textContent).toContain(
            "Cada persona puede aparecer una sola vez.",
        );
    });

    it("un 403 con paidBy dice que solo quien administra puede registrar a otra persona como pagador", async () => {
        const v = await setup();
        fillValid(v);
        v.choose("Quién pagó", LUIS_ID);
        await v.submit();
        const { body, init } = failure(403, "forbidden");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain(
            "Solo quien administra el hogar puede registrar gastos pagados por otra persona.",
        );
        expect(v.complete).not.toHaveBeenCalled();
        expect(v.el.querySelector("form")).not.toBeNull();
    });

    it("un 403 sin paidBy explica dentro del marco que el rol no lo permite y ofrece «Cerrar»", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(403, "forbidden");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("No puedes registrar gastos");
        expect(state.textContent).toContain("Tu rol en este hogar no permite registrar gastos.");
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });

    it("un 422 explica las causas, recarga los miembros y conserva lo escrito", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No se pudo registrar el gasto: revisa que la categoría exista");
        v.http.expectOne(MEMBERS_URL).flush({ data: [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "MEMBER")] });
        await settle(v.fixture);
        expect(v.field("Descripción").value).toBe("Despensa");
        expect(v.field("Monto total").value).toBe("1860.00");
        expect(box(v, "Rea")).toBeNull();
    });

    it("un 404 saca el hogar de ActiveGroup y muestra que todavía no hay un hogar", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        expect(toasts()).toContain("No encontramos este hogar.");
        expect(TestBed.inject(ActiveGroup).groups()).toEqual([]);
        expect(query(v.el, "zx-empty-state").textContent).toContain("Todavía no tienes un hogar");
        expect(v.el.querySelector("form")).toBeNull();
    });

    it.each([
        ["500", () => failure(500, "internal_server_error")],
        ["503", () => failure(503, "service_unavailable")],
    ])("un %s es resultado desconocido: no reenvía solo y el botón queda disponible", async (_name, make) => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = make();
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain(
            "No pudimos confirmar si el gasto se guardó. Puedes volver a enviarlo: si ya estaba guardado, no se duplicará.",
        );
        expect(query(v.el, "[data-testid='unknown-panel'] a").getAttribute("href")).toBe("/gastos-grupo");
        expect(query(v.el, "button[type='submit']").getAttribute("aria-disabled")).toBeNull();
        v.http.expectNone(SPLIT_URL);
    });

    it("un error de red también es resultado desconocido, con una sola petición", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        v.http.expectOne(SPLIT_URL).error(new ProgressEvent("error"));
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='unknown-panel']").textContent).toContain(
            "No pudimos confirmar si el gasto se guardó.",
        );
        v.http.expectNone(SPLIT_URL);
    });

    it("un 429 usa el mensaje central", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(429, "too_many_requests");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='form-error-panel']").textContent).toContain("Demasiados intentos");
    });

    it("una lectora del grupo ve «No puedes registrar gastos» con el aviso de solo lectura, sin formulario", async () => {
        const v = mountDialog(ExpenseFormDialogComponent, {}, "MEMBER", REA_ID);
        await flushActive(v.http, [FAMILIA]);
        await flushCategories(v.http);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("No puedes registrar gastos");
        expect(state.textContent).toContain("Tu rol en este hogar es de solo lectura: no puedes registrar gastos.");
        expect(v.el.querySelector("form")).toBeNull();
        [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cerrar")?.click();
        expect(v.requestClose).toHaveBeenCalledTimes(1);
    });

    it.each(["MEMBER", "READER"] as const)(
        "el administrador del sistema que es %s del hogar no elige quién pagó",
        async (role) => {
            const v = await setup({
                role: "SYSTEM_ADMIN",
                members: [member(ANA_ID, role), member(LUIS_ID, "GROUP_ADMIN"), member(REA_ID, "MEMBER")],
            });
            expect(v.has("Quién pagó")).toBe(false);
            expect(v.el.querySelector("form") === null).toBe(role === "READER");
        },
    );

    it("el administrador del sistema sin rol en el hogar no puede registrar", async () => {
        const v = await setup({ role: "SYSTEM_ADMIN", members: [member(LUIS_ID, "GROUP_ADMIN")] });
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.el.textContent).toContain("No puedes registrar gastos");
    });

    it("el pagador puede no estar entre los participantes", async () => {
        const v = await setup();
        fillValid(v);
        box(v, "Tú")?.click();
        await settle(v.fixture);
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(sent(request).participants).toEqual([{ userId: LUIS_ID }, { userId: REA_ID }]);
        expect(request.request.body).not.toHaveProperty("paidBy");
        request.flush(expense({ id: CREATED_ID }), { status: 201, statusText: "Created" });
    });

    it("al cambiar de hogar recarga miembros, reinicia pagador y división, conserva lo escrito y avisa", async () => {
        const v = await setup({ groups: [FAMILIA, CASA] });
        const active = TestBed.inject(ActiveGroup);
        expect(active.activeId()).toBe(OTHER_GROUP_ID);
        fillValid(v);
        v.type("Notas", "Para la quincena");
        v.choose("Quién pagó", LUIS_ID);
        box(v, "Rea")?.click();
        active.select(GROUP_ID);
        await settle(v.fixture);
        await flushCategories(v.http);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: [member(ANA_ID, "GROUP_ADMIN"), member(REA_ID, "MEMBER")] });
        await settle(v.fixture);
        expect(toasts()).toContain("Cambiaste de hogar: revisa quién paga y cómo se divide.");
        expect(v.field("Descripción").value).toBe("Despensa");
        expect(v.field("Monto total").value).toBe("1860.00");
        expect(v.field("Categoría").value).toBe(ALIMENTOS_ID);
        expect(v.field("Notas").value).toBe("Para la quincena");
        expect(v.field("Quién pagó").value).toBe(ANA_ID);
        expect(box(v, "Tú")?.checked).toBe(true);
        expect(box(v, "Rea")?.checked).toBe(true);
        await v.submit();
        const body = sent(v.http.expectOne(SPLIT_URL));
        expect(body.groupId).toBe(GROUP_ID);
        expect(body.participants).toEqual([{ userId: ANA_ID }, { userId: REA_ID }]);
    });

    it("un envío en vuelo conserva el hogar original aunque cambie el hogar activo", async () => {
        const v = await setup({ groups: [FAMILIA, CASA] });
        fillValid(v);
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(sent(request).groupId).toBe(OTHER_GROUP_ID);
        TestBed.inject(ActiveGroup).select(GROUP_ID);
        request.flush(expense({ id: CREATED_ID, groupId: OTHER_GROUP_ID }), { status: 201, statusText: "Created" });
        await settle(v.fixture);
        expect(v.complete).toHaveBeenCalledWith({ type: "expense-saved", id: CREATED_ID });
    });

    it("hasUnsavedChanges es falso al abrir, verdadero con datos escritos y falso al restituirlos", async () => {
        const v = await setup();
        const dialog = v.fixture.componentInstance;
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.type("Descripción", "Despensa");
        expect(dialog.hasUnsavedChanges()).toBe(true);
        v.type("Descripción", "");
        expect(dialog.hasUnsavedChanges()).toBe(false);
        radio(v, "Personalizada").click();
        await settle(v.fixture);
        expect(dialog.hasUnsavedChanges()).toBe(true);
    });

    it("al abrir deja el foco en la descripción", async () => {
        const v = await setup();
        expect(document.activeElement).toBe(v.field("Descripción"));
    });

    it("el control de división se maneja con el teclado y marca aria-checked", async () => {
        const v = await setup();
        const equal = radio(v, "Partes iguales");
        equal.focus();
        equal.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        await settle(v.fixture);
        expect(radio(v, "Personalizada").getAttribute("aria-checked")).toBe("true");
        expect(document.activeElement).toBe(radio(v, "Personalizada"));
        radio(v, "Personalizada").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        await settle(v.fixture);
        expect(radio(v, "Partes iguales").getAttribute("aria-checked")).toBe("true");
    });

    it("«Cancelar» pide el cierre del modal", async () => {
        const v = await setup();
        [...v.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancelar")?.click();
        expect(v.requestClose).toHaveBeenCalledTimes(1);
    });

    it("sin hogar activo muestra el estado «Todavía no tienes un hogar» con el enlace a Grupo familiar", async () => {
        const v = mountDialog(ExpenseFormDialogComponent);
        await flushActive(v.http, []);
        await flushCategories(v.http);
        await settle(v.fixture);
        const state = query(v.el, "zx-empty-state");
        expect(state.textContent).toContain("Todavía no tienes un hogar");
        expect(state.querySelector("a")?.getAttribute("href")).toBe("/grupo");
        expect(v.el.querySelector("form")).toBeNull();
    });
});

const EDIT_ID = "11111111-1111-4111-8111-111111111111";
const EXPENSE_URL = `${EXPENSES_URL}/${EDIT_ID}`;

async function setupEdit(
    options: {
        role?: GlobalRole;
        me?: string;
        members?: Member[];
        data?: ReturnType<typeof expense>;
        id?: string;
    } = {},
) {
    const { role = "MEMBER", me = ANA_ID, members = trio(), data = expense(), id = EDIT_ID } = options;
    const v = mountDialog(ExpenseFormDialogComponent, { id }, role, me);
    await settle(v.fixture);
    if (id === EDIT_ID) {
        v.http.expectOne(EXPENSE_URL).flush(data);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: members });
        await settle(v.fixture);
        if (
            v.http
                .match((r) => r.url === CATEGORIES_URL)
                .map((request) => {
                    request.flush(categoryPage());
                    return request;
                }).length > 0
        ) {
            await settle(v.fixture);
        }
    }
    return v;
}

describe("ExpenseFormDialogComponent: edición", () => {
    it("precarga los campos, muestra al pagador como dato fijo y cambia título y botón", async () => {
        const v = await setupEdit();
        expect(query(v.el, "h2").textContent.trim()).toBe("Editar gasto compartido");
        expect(v.el.textContent).toContain("Corrige los datos del gasto GAS-000001.");
        expect(v.field("Descripción").value).toBe("Despensa");
        expect(v.field("Monto total").value).toBe("1860.00");
        expect(v.field("Categoría").value).toBe(ALIMENTOS_ID);
        expect(v.field("Fecha").value).toBe("2026-12-12");
        expect(v.has("Quién pagó")).toBe(false);
        expect(query(v.el, "[data-testid='fixed-payer']").textContent.trim()).toBe("Luis");
        expect(v.el.textContent).toContain("Quien pagó no se puede cambiar.");
        expect(v.el.querySelector("button[type='submit']")?.textContent.trim()).toBe("Guardar cambios");
        expect(v.el.textContent).not.toContain("Elige quién pagó");
    });

    it("la división actual se precarga personalizada y envía los montos en centavos sin pagador ni grupo", async () => {
        const v = await setupEdit();
        expect(v.field("Monto de Rea").value).toBe("930.00");
        v.type("Descripción", "Despensa semanal");
        await v.submit();
        const request = v.http.expectOne(EXPENSE_URL);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({
            description: "Despensa semanal",
            categoryId: ALIMENTOS_ID,
            amountInCents: 186_000,
            notes: null,
            date: "2026-12-12T18:00:00.000Z",
            split: [
                { userId: ANA_ID, amountInCents: 46_500 },
                { userId: LUIS_ID, amountInCents: 46_500 },
                { userId: REA_ID, amountInCents: 93_000 },
            ],
        });
        request.flush(expense({ description: "Despensa semanal" }));
        await settle(v.fixture);
        expect(toasts()).toContain("Gasto actualizado.");
        expect(v.complete).toHaveBeenCalledWith({ type: "expense-saved", id: EDIT_ID });
    });

    it("un reparto igualitario se precarga en «Partes iguales» y se reenvía recalculado al cambiar el monto", async () => {
        const v = await setupEdit({
            data: expense({
                amountInCents: 10_000,
                shares: [
                    [ANA_ID, 3_334],
                    [LUIS_ID, 3_333],
                    [REA_ID, 3_333],
                ],
            }),
        });
        expect(radio(v, "Partes iguales").getAttribute("aria-checked")).toBe("true");
        v.type("Monto total", "90.00");
        await v.submit();
        const body = v.http.expectOne(EXPENSE_URL).request.body as { amountInCents: number; split: unknown[] };
        expect(body.amountInCents).toBe(9_000);
        expect(body.split).toEqual([
            { userId: ANA_ID, amountInCents: 3_000 },
            { userId: LUIS_ID, amountInCents: 3_000 },
            { userId: REA_ID, amountInCents: 3_000 },
        ]);
    });

    it("cambiar el monto sin ajustar una división personalizada no envía y avisa la diferencia", async () => {
        const v = await setupEdit();
        v.type("Monto total", "2000.00");
        await v.submit();
        v.http.expectNone(EXPENSE_URL);
        expect(query(v.el, "[data-testid='split-error']").textContent).toContain("La división debe sumar $2,000.00");
    });

    it("un 409 explica que deja deudas del hogar sin respaldo y conserva lo capturado", async () => {
        const v = await setupEdit();
        v.type("Descripción", "Otra");
        await v.submit();
        const { body, init } = failure(409, "conflict");
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain(
            "No se puede guardar este cambio porque deja deudas del hogar sin respaldo.",
        );
        expect(v.field("Descripción").value).toBe("Otra");
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("un 422 refresca la plantilla de miembros y avisa sin perder datos", async () => {
        const v = await setupEdit();
        v.type("Descripción", "Otra");
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity");
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No se pudo guardar: revisa que la categoría exista");
        expect(v.field("Descripción").value).toBe("Otra");
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
    });

    it("un 403 muestra quién puede editar y un 404 avisa y cierra el modal con expense-saved", async () => {
        const denied = await setupEdit();
        await denied.submit();
        const forbidden = failure(403, "forbidden");
        denied.http.expectOne(EXPENSE_URL).flush(forbidden.body, forbidden.init);
        await settle(denied.fixture);
        expect(denied.el.textContent).toContain("Solo quien pagó o quien administra el hogar puede editar");
        resetBody();

        const gone = await setupEdit();
        await gone.submit();
        const missing = failure(404, "not_found");
        gone.http.expectOne(EXPENSE_URL).flush(missing.body, missing.init);
        await settle(gone.fixture);
        expect(gone.complete).toHaveBeenCalledWith({ type: "expense-saved", id: EDIT_ID });
        expect(toasts()).toContain("Este gasto ya no existe.");
    });

    it("un miembro que no pagó ve «No puedes editar este gasto» con el motivo, sin formulario", async () => {
        const members = [member(ANA_ID, "MEMBER"), member(LUIS_ID, "GROUP_ADMIN")];
        const v = await setupEdit({ members });
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("No puedes editar este gasto");
        expect(state.textContent).toContain("No puedes editar este gasto con tu rol en el hogar.");
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });

    it.each(["READER", null] as const)(
        "quien pagó no puede editar si su rol del hogar es %s: motivo y sin formulario",
        async (role) => {
            const others = [member(ANA_ID, "GROUP_ADMIN")];
            const members = role === null ? others : [...others, member(LUIS_ID, role)];
            const v = await setupEdit({ me: LUIS_ID, members });
            expect(query(v.el, "zx-error-state").textContent).toContain("No puedes editar este gasto");
            expect(v.el.querySelector("form")).toBeNull();
        },
    );

    it("un id mal formado muestra «No encontramos este gasto» sin pedir el gasto", async () => {
        const v = await setupEdit({ id: "no-es-un-id" });
        expect(v.el.textContent).toContain("No encontramos este gasto");
        expect(v.el.querySelector("form")).toBeNull();
        v.http.expectNone((r) => r.url.startsWith(EXPENSES_URL));
    });

    it("un gasto ajeno o inexistente (404 al cargar) muestra el estado de no encontrado", async () => {
        const v = mountDialog(ExpenseFormDialogComponent, { id: EDIT_ID });
        await settle(v.fixture);
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No encontramos este gasto");
        expect([...v.el.querySelectorAll("zx-error-state button")].map((b) => b.textContent.trim())).toContain(
            "Cerrar",
        );
    });
});

const CREATED = { status: 201, statusText: "Created" };
const KEY = /^[A-Za-z0-9_-]{8,64}$/;
const keyOf = (request: { request: { headers: { get(name: string): string | null } } }) =>
    request.request.headers.get("Idempotency-Key") ?? "";
const panel = (v: View, testId: string) => query(v.el, `[data-testid='${testId}']`);

async function reject(
    v: View,
    url: string,
    reason: string,
    field: string,
    status = 422,
    code = "unprocessable_entity",
) {
    const { body, init } = failure(status, code, [{ field, reason, message: "The user is not a member." }]);
    v.http.expectOne(url).flush(body, init);
    await settle(v.fixture);
}

describe("ExpenseFormDialogComponent: clave de idempotencia del alta", () => {
    it("el alta envía Idempotency-Key de 36 caracteres con el formato del servidor", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(keyOf(request)).toHaveLength(36);
        expect(keyOf(request)).toMatch(KEY);
        request.flush(expense({ id: CREATED_ID }), CREATED);
    });

    it("la edición envía PATCH sin Idempotency-Key", async () => {
        const v = await setupEdit();
        v.type("Descripción", "Otra");
        await v.submit();
        const patch = v.http.expectOne(EXPENSE_URL);
        expect(patch.request.headers.has("Idempotency-Key")).toBe(false);
        patch.flush(expense());
    });

    it("tras un error de red reenviar el mismo cuerpo usa la misma clave y un 200 de repetición cierra igual que un 201", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const first = v.http.expectOne(SPLIT_URL);
        const key = keyOf(first);
        first.error(new ProgressEvent("error"));
        await settle(v.fixture);
        expect(panel(v, "unknown-panel").textContent).toContain("No pudimos confirmar si el gasto se guardó.");
        await v.submit();
        expect(panel(v, "unknown-panel").textContent).toBe("");
        const second = v.http.expectOne(SPLIT_URL);
        expect(keyOf(second)).toBe(key);
        second.flush(expense({ id: CREATED_ID }), {
            status: 200,
            statusText: "OK",
            headers: { "Idempotent-Replayed": "true" },
        });
        await settle(v.fixture);
        expect(toasts()).toContain("Gasto registrado.");
        expect(v.complete).toHaveBeenCalledWith({ type: "expense-saved", id: CREATED_ID });
    });

    it("si cambia el monto entre intentos la clave cambia", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const first = v.http.expectOne(SPLIT_URL);
        const key = keyOf(first);
        first.error(new ProgressEvent("error"));
        await settle(v.fixture);
        v.type("Monto total", "1900.00");
        await v.submit();
        const second = v.http.expectOne(SPLIT_URL);
        expect(keyOf(second)).not.toBe(key);
        second.flush(expense({ id: CREATED_ID }), CREATED);
    });

    it("tras un 422 el siguiente envío lleva otra clave", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const first = v.http.expectOne(SPLIT_URL);
        const key = keyOf(first);
        const { body, init } = failure(422, "unprocessable_entity");
        first.flush(body, init);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
        await v.submit();
        const second = v.http.expectOne(SPLIT_URL);
        expect(keyOf(second)).not.toBe(key);
        second.flush(expense({ id: CREATED_ID }), CREATED);
    });

    it("un 409 muestra un texto único, deja el botón habilitado y el siguiente envío usa otra clave", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const first = v.http.expectOne(SPLIT_URL);
        const key = keyOf(first);
        const { body, init } = failure(409, "conflict");
        first.flush(body, init);
        await settle(v.fixture);
        expect(panel(v, "form-error-panel").textContent).toContain(
            "Este envío ya se había guardado y el gasto cambió o se eliminó. Revisa la lista antes de volver a enviarlo.",
        );
        expect(v.el.textContent).not.toContain("deudas del hogar sin respaldo");
        expect(query(v.el, "button[type='submit']").getAttribute("aria-disabled")).toBeNull();
        expect(v.complete).not.toHaveBeenCalled();
        await v.submit();
        const second = v.http.expectOne(SPLIT_URL);
        expect(keyOf(second)).not.toBe(key);
        second.flush(expense({ id: CREATED_ID }), CREATED);
    });

    it("un 400 por la clave cae en el aviso general sin enlazarse a un campo y descarta la clave", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const first = v.http.expectOne(SPLIT_URL);
        const key = keyOf(first);
        const { body, init } = failure(400, "invalid_request", [
            { field: "Idempotency-Key", message: "The value is invalid." },
        ]);
        first.flush(body, init);
        await settle(v.fixture);
        expect(panel(v, "form-error-panel").textContent).toContain("Revisa los datos e inténtalo de nuevo.");
        expect(v.el.textContent).not.toContain("The value is invalid.");
        expect(v.el.querySelectorAll("[aria-invalid='true']")).toHaveLength(0);
        await v.submit();
        const second = v.http.expectOne(SPLIT_URL);
        expect(keyOf(second)).not.toBe(key);
        second.flush(expense({ id: CREATED_ID }), CREATED);
    });

    it("al destruir el diálogo se olvida el ámbito de la clave", async () => {
        const v = await setup();
        const forget = vi.spyOn(TestBed.inject(ExpenseMutations), "forget");
        v.fixture.destroy();
        expect(forget).toHaveBeenCalledTimes(1);
        expect(forget.mock.calls[0][0]).toMatch(/^gasto\|/);
    });
});

describe("ExpenseFormDialogComponent: bloqueo del reparto con una parte de $0", () => {
    it("$0.02 entre tres personas no envía, muestra la frase en el bloque y le da el foco", async () => {
        const v = await setup();
        fillValid(v, { amount: "0.02" });
        await settle(v.fixture);
        const blocking = panel(v, "split-blocking");
        expect(blocking.textContent).toContain("Cada persona debe recibir al menos $0.01.");
        expect(v.el.querySelector("[data-testid='zero-note']")).toBeNull();
        await v.submit();
        v.http.expectNone(SPLIT_URL);
        expect(document.activeElement).toBe(blocking);
    });

    it("$0.03 entre tres envía y quitar a una persona desbloquea $0.02", async () => {
        const v = await setup();
        fillValid(v, { amount: "0.03" });
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(sent(request).participants).toHaveLength(3);
        request.flush(expense({ id: CREATED_ID }), CREATED);
        await settle(v.fixture);
        resetBody();
        const other = await setup();
        fillValid(other, { amount: "0.02" });
        box(other, "Rea")?.click();
        await settle(other.fixture);
        expect(other.el.querySelector("[data-testid='split-blocking']")).toBeNull();
        await other.submit();
        expect(sent(other.http.expectOne(SPLIT_URL)).participants).toHaveLength(2);
    });

    it("la edición también bloquea y no envía el PATCH", async () => {
        const v = await setupEdit({
            data: expense({
                amountInCents: 10_000,
                shares: [
                    [ANA_ID, 3_334],
                    [LUIS_ID, 3_333],
                    [REA_ID, 3_333],
                ],
            }),
        });
        v.type("Monto total", "0.02");
        await v.submit();
        v.http.expectNone(EXPENSE_URL);
        expect(panel(v, "split-blocking").textContent).toContain("Cada persona debe recibir al menos $0.01.");
        expect(document.activeElement).toBe(panel(v, "split-blocking"));
    });
});

describe("ExpenseFormDialogComponent: rechazos 422 del alta por reason", () => {
    const ENGLISH = /The user|The category|The shares|The household|English|not a member/;

    it("split_mismatch en participants: texto en el editor, foco y sin refrescar miembros", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        await reject(v, SPLIT_URL, "split_mismatch", "participants");
        const blocking = panel(v, "split-blocking");
        expect(blocking.textContent).toContain("La división debe sumar $1,860.00.");
        expect(document.activeElement).toBe(blocking);
        v.http.expectNone(MEMBERS_URL);
        expect(v.el.textContent).not.toMatch(ENGLISH);
        expect(v.el.textContent).not.toContain("No se pudo registrar el gasto: revisa que la categoría exista");
        expect(v.field("Descripción").value).toBe("Despensa");
    });

    it("share_below_minimum en participants usa la misma frase del bloqueo", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        await reject(v, SPLIT_URL, "share_below_minimum", "participants");
        expect(panel(v, "split-blocking").textContent).toContain("Cada persona debe recibir al menos $0.01.");
        expect(document.activeElement).toBe(panel(v, "split-blocking"));
    });

    it("split_required en split se muestra en el editor", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        await reject(v, SPLIT_URL, "split_required", "split");
        expect(panel(v, "split-blocking").textContent).toContain("Si cambias el monto, vuelve a dividir el gasto.");
    });

    it("unknown_category enlaza el select, recarga el catálogo, limpia la selección ausente y enfoca", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity", [
            { field: "categoryId", reason: "unknown_category", message: "The category does not exist." },
        ]);
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        const reload = v.http.expectOne((r) => r.url === CATEGORIES_URL);
        const remaining = categories().filter((item) => item.id !== ALIMENTOS_ID);
        reload.flush(categoryList(remaining));
        await settle(v.fixture);
        const select = v.field("Categoría");
        expect(v.errors("Categoría")).toContain("La categoría ya no existe. Elige otra.");
        expect(select.getAttribute("aria-invalid")).toBe("true");
        expect(select.value).toBe("");
        expect(document.activeElement).toBe(select);
        expect(v.el.textContent).not.toMatch(ENGLISH);
        expect(v.field("Descripción").value).toBe("Despensa");
    });

    it("not_a_member en paidBy marca «Quién pagó», refresca miembros y limpia al pagador ausente", async () => {
        const v = await setup();
        fillValid(v);
        v.choose("Quién pagó", LUIS_ID);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity", [
            { field: "paidBy", reason: "not_a_member", message: "The user is not a member." },
        ]);
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: [member(ANA_ID, "GROUP_ADMIN"), member(REA_ID, "MEMBER")] });
        await settle(v.fixture);
        const select = v.field("Quién pagó");
        expect(v.errors("Quién pagó")).toContain("Quien pagó ya no pertenece al hogar. Elige a otra persona.");
        expect(select.getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(select);
        expect(v.el.textContent).not.toMatch(ENGLISH);
    });

    it("not_a_member en participants.<i>.userId nombra a esa persona, la saca al refrescar y deja el aviso en el editor", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity", [
            { field: "participants.1.userId", reason: "not_a_member", message: "The user is not a member." },
        ]);
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: [member(ANA_ID, "GROUP_ADMIN"), member(REA_ID, "MEMBER")] });
        await settle(v.fixture);
        expect(box(v, "Luis")).toBeNull();
        const blocking = panel(v, "split-blocking");
        expect(blocking.textContent).toContain("Luis ya no pertenece al hogar.");
        expect(document.activeElement).toBe(blocking);
        expect(v.el.textContent).not.toMatch(ENGLISH);
    });

    it("not_a_member en participants.<i>.userId con la fila aún presente la marca y enfoca su casilla", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity", [
            { field: "participants.2.userId", reason: "not_a_member", message: "The user is not a member." },
        ]);
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
        const issue = panel(v, "split-row-issue");
        expect(issue.textContent).toContain("Rea ya no pertenece al hogar.");
        expect(box(v, "Rea")?.getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(box(v, "Rea"));
        expect(box(v, "Tú")?.hasAttribute("aria-invalid")).toBe(false);
    });

    it("un índice fuera de rango cae en el editor con el texto genérico de participantes", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity", [
            { field: "participants.9.userId", reason: "not_a_member", message: "The user is not a member." },
        ]);
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
        expect(panel(v, "split-blocking").textContent).toContain("Revisa quién participa en la división.");
        expect(v.el.querySelector("[data-testid='split-row-issue']")).toBeNull();
    });

    it("group_deleted avisa con un aviso de error, saca el hogar y muestra que no hay hogar", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        await reject(v, SPLIT_URL, "group_deleted", "groupId");
        expect(toasts()).toContain("Este hogar ya no existe.");
        expect(TestBed.inject(ActiveGroup).groups()).toEqual([]);
        expect(query(v.el, "zx-empty-state").textContent).toContain("Todavía no tienes un hogar");
    });

    it("unknown_shopping_list va al aviso general del formulario", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        await reject(v, SPLIT_URL, "unknown_shopping_list", "shoppingListId");
        expect(panel(v, "form-error-panel").textContent).toContain("La lista de compras ya no existe en este hogar.");
        expect(v.el.textContent).not.toMatch(ENGLISH);
    });

    it("un 422 con una reason desconocida conserva el texto genérico y refresca miembros", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        await reject(v, SPLIT_URL, "nueva_causa", "split");
        expect(v.el.textContent).toContain("No se pudo registrar el gasto: revisa que la categoría exista");
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
    });

    it("al reenviar se limpian los avisos del servidor del intento anterior", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        await reject(v, SPLIT_URL, "split_mismatch", "participants");
        expect(v.el.querySelector("[data-testid='split-blocking']")).not.toBeNull();
        await v.submit();
        expect(v.el.querySelector("[data-testid='split-blocking']")).toBeNull();
        v.http.expectOne(SPLIT_URL).flush(expense({ id: CREATED_ID }), CREATED);
    });
});

describe("ExpenseFormDialogComponent: rechazos 422 de la edición por reason", () => {
    async function submitEdit(reason: string, field: string) {
        const v = await setupEdit();
        v.type("Descripción", "Otra");
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity", [
            { field, reason, message: "The user is not a member." },
        ]);
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.fixture);
        return v;
    }

    it("split_mismatch en split se muestra en el editor y enfoca el bloque", async () => {
        const v = await submitEdit("split_mismatch", "split");
        expect(panel(v, "split-blocking").textContent).toContain("La división debe sumar $1,860.00.");
        expect(document.activeElement).toBe(panel(v, "split-blocking"));
        expect(v.el.textContent).not.toContain("No se pudo guardar: revisa que la categoría exista");
    });

    it("split_required en split se muestra en el editor", async () => {
        const v = await submitEdit("split_required", "split");
        expect(panel(v, "split-blocking").textContent).toContain("Si cambias el monto, vuelve a dividir el gasto.");
    });

    it("unknown_category enlaza el select de categoría", async () => {
        const v = await setupEdit();
        v.type("Descripción", "Otra");
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity", [
            { field: "categoryId", reason: "unknown_category", message: "The category does not exist." },
        ]);
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.fixture);
        v.http.expectOne((r) => r.url === CATEGORIES_URL).flush(categoryPage());
        await settle(v.fixture);
        expect(v.errors("Categoría")).toContain("La categoría ya no existe. Elige otra.");
        expect(v.field("Categoría").getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(v.field("Categoría"));
    });

    it("unknown_shopping_list va al aviso general", async () => {
        const v = await submitEdit("unknown_shopping_list", "shoppingListId");
        expect(panel(v, "form-error-panel").textContent).toContain("La lista de compras ya no existe en este hogar.");
    });

    it("not_a_member en split.<i>.userId usa el orden enviado y nombra a esa persona", async () => {
        const v = await submitEdit("not_a_member", "split.1.userId");
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
        expect(panel(v, "split-row-issue").textContent).toContain("Luis ya no pertenece al hogar.");
        expect(document.activeElement).toBe(v.field("Monto de Luis"));
    });

    it("un 422 sin reason conserva el texto de edición y refresca miembros", async () => {
        const v = await setupEdit();
        v.type("Descripción", "Otra");
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity");
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No se pudo guardar: revisa que la categoría exista");
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
    });
});

describe("ExpenseFormDialogComponent: categorías del hogar (F69 R14-R16)", () => {
    const PETS = ownCategoryId(1);
    const withArchived = () => categoryList([...categories(), category(PETS, "Mascotas", { archived: true })]);
    const options = (v: View) =>
        [...(v.field("Categoría") as unknown as HTMLSelectElement).options].map((o) => o.textContent.trim());
    const rejected = (reason: string) =>
        failure(422, "unprocessable_entity", [{ field: "categoryId", reason, message: "English." }]);

    async function editWith(categoryId: string) {
        const v = mountDialog(ExpenseFormDialogComponent, { id: EDIT_ID });
        await settle(v.fixture);
        v.http.expectOne(EXPENSE_URL).flush(expense({ categoryId }));
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
        v.http.expectOne(CATEGORIES_URL).flush(withArchived());
        await settle(v.fixture);
        return v;
    }

    it("editar un gasto con categoría archivada la muestra marcada y guardarlo la conserva", async () => {
        const v = await editWith(PETS);
        expect(options(v)).toContain("Mascotas (archivada)");
        expect(v.field("Categoría").value).toBe(PETS);
        v.type("Descripción", "Otra");
        await v.submit();
        expect(v.http.expectOne(EXPENSE_URL).request.body).toMatchObject({ categoryId: PETS });
    });

    it("ni el alta ni la edición de otro gasto ofrecen archivadas", async () => {
        const v = await editWith(ALIMENTOS_ID);
        expect(options(v).join()).not.toContain("Mascotas");
    });

    it("un 422 category_archived marca el campo, lo vacía, recarga la lista y conserva lo demás", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = rejected("category_archived");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.fixture);
        v.http.expectOne(CATEGORIES_URL).flush(categoryList(categories().slice(1)));
        await settle(v.fixture);
        expect(v.errors("Categoría")).toContain("Esa categoría está archivada. Elige otra.");
        expect(v.field("Categoría").value).toBe("");
        expect(v.field("Descripción").value).toBe("Despensa");
        expect(v.field("Monto total").value).toBe("1860.00");
    });

    it("al cambiar de hogar pide las del nuevo y vacía una categoría propia del anterior", async () => {
        const own = category(ownCategoryId(2), "Jardín");
        const v = mountDialog(ExpenseFormDialogComponent);
        await flushActive(v.http, [FAMILIA, CASA]);
        await settle(v.fixture);
        v.http.expectOne(`${API}/grupos/${OTHER_GROUP_ID}/categorias`).flush(categoryList([...categories(), own]));
        await settle(v.fixture);
        v.http.expectOne(OTHER_MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
        v.choose("Categoría", own.id);
        TestBed.inject(ActiveGroup).select(GROUP_ID);
        await settle(v.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        v.http.expectOne(CATEGORIES_URL).flush(categoryList(categories()));
        await settle(v.fixture);
        expect(options(v)).not.toContain("Jardín");
        expect(v.field("Categoría").value).toBe("");
    });
});
