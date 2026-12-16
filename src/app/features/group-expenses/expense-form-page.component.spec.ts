import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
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
import { ALIMENTOS_ID, expense } from "./expense-fixtures";
import { ExpenseFormPageComponent } from "./expense-form-page.component";
import { unsavedExpenseChangesGuard } from "./expenses.guards";
import {
    baseProviders,
    CATEGORIES_URL,
    EXPENSES_URL,
    failure,
    flushActive,
    flushCategories,
    formView,
    GROUPS_URL,
    resetBody,
    settle,
    SPLIT_URL,
    testAuth,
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
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                {
                    path: "gastos-grupo/nuevo",
                    component: ExpenseFormPageComponent,
                    canDeactivate: [unsavedExpenseChangesGuard],
                },
                { path: "gastos-grupo/:id", children: [] },
                { path: "gastos-grupo", children: [] },
            ]),
            ...baseProviders(testAuth(role, me), confirm),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl("/gastos-grupo/nuevo");
    await flushActive(http, groups);
    await flushCategories(http);
    await settle(harness.fixture);
    const first = [...groups].sort((a, b) => a.name.localeCompare(b.name, "es-MX"))[0];
    http.expectOne(first.id === OTHER_GROUP_ID ? OTHER_MEMBERS_URL : MEMBERS_URL).flush({ data: members });
    await settle(harness.fixture);
    return { harness, http, confirm, router: TestBed.inject(Router), ...formView(harness.fixture) };
}

type View = Awaited<ReturnType<typeof setup>>;

const radio = (v: View, label: string) =>
    [...v.el.querySelectorAll("[role='radio']")].find((r) => r.textContent.trim() === label) as HTMLElement;

const box = (v: View, label: string): HTMLInputElement | null => {
    const found = [...v.el.querySelectorAll("label")].find((l) => l.textContent.replace("check", "").trim() === label);
    return found === undefined ? null : v.el.querySelector<HTMLInputElement>(`#${found.htmlFor}`);
};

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

describe("ExpenseFormPageComponent", () => {
    it("muestra los campos en orden con el editor de división y los botones", async () => {
        const v = await setup();
        expect(query(v.el, "h1").textContent.trim()).toBe("Registrar gasto compartido");
        expect(v.el.textContent).toContain("Se registrará en Familia Gómez.");
        const labels = [...v.el.querySelectorAll("form > div label, form > div > span.font-label")]
            .map((l) => l.textContent.trim())
            .filter((t) => ["Descripción", "Monto total", "Categoría", "Fecha", "Quién pagó", "Notas"].includes(t));
        expect(labels).toEqual(["Descripción", "Monto total", "Categoría", "Fecha", "Quién pagó", "Notas"]);
        expect(v.el.querySelector("zx-split-editor")).not.toBeNull();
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
        expect([...select.options].map((o) => o.textContent.trim())).toEqual(["Tú", "Miembro ·c3d4", "Miembro ·e5f6"]);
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

    it("envía el cuerpo equal exacto, sin notes, date ni paidBy, y con 201 avisa y va al detalle", async () => {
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
        await settle(v.harness.fixture);
        expect(toasts()).toContain("Gasto registrado.");
        expect(v.router.url).toBe(`/gastos-grupo/${CREATED_ID}`);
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
        box(v, "Miembro ·e5f6")?.click();
        await settle(v.harness.fixture);
        await v.submit();
        expect(sent(v.http.expectOne(SPLIT_URL)).participants).toEqual([{ userId: ANA_ID }, { userId: LUIS_ID }]);
    });

    it("personalizada con la suma correcta envía exact con los montos en centavos y en el orden de la lista", async () => {
        const v = await setup();
        fillValid(v, { amount: "100.00" });
        radio(v, "Personalizada").click();
        await settle(v.harness.fixture);
        v.type("Monto de Miembro ·c3d4", "33.34");
        v.type("Monto de Miembro ·e5f6", "33.32");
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
        await settle(v.harness.fixture);
        v.type("Monto de Miembro ·c3d4", "40.00");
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
        await settle(v.harness.fixture);
        v.type("Monto de Miembro ·c3d4", "");
        await v.submit();
        v.http.expectNone(SPLIT_URL);
        expect(v.el.textContent).toContain("Escribe lo que corresponde a Miembro ·c3d4.");
    });

    it("sin nadie marcado no envía y muestra el mensaje", async () => {
        const v = await setup();
        fillValid(v);
        for (const name of ["Tú", "Miembro ·c3d4", "Miembro ·e5f6"]) {
            box(v, name)?.click();
        }
        await settle(v.harness.fixture);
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
        await settle(v.harness.fixture);
        const requests = v.http.match(SPLIT_URL);
        expect(requests).toHaveLength(1);
        requests[0]?.flush(expense({ id: CREATED_ID }), { status: 201, statusText: "Created" });
    });

    it("un segundo disparo tras el 201 no envía otra petición", async () => {
        const v = await setup();
        fillValid(v);
        const page = v.harness.routeDebugElement?.componentInstance as { onSubmit(event: Event): Promise<void> };
        const first = page.onSubmit(new Event("submit", { cancelable: true }));
        await settle(v.harness.fixture);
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
        await settle(v.harness.fixture);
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
        await settle(v.harness.fixture);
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
        await settle(v.harness.fixture);
        expect(v.el.textContent).toContain(
            "Solo quien administra el hogar puede registrar gastos pagados por otra persona.",
        );
        expect(v.router.url).toBe("/gastos-grupo/nuevo");
    });

    it("un 403 sin paidBy avisa que el rol no lo permite y vuelve a la lista", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(403, "forbidden");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.harness.fixture);
        expect(toasts()).toContain("Tu rol en este hogar no permite registrar gastos.");
        expect(v.router.url).toBe("/gastos-grupo");
    });

    it("un 422 explica las causas, recarga los miembros y conserva lo escrito", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.harness.fixture);
        expect(v.el.textContent).toContain("No se pudo registrar el gasto: revisa que la categoría exista");
        v.http.expectOne(MEMBERS_URL).flush({ data: [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "MEMBER")] });
        await settle(v.harness.fixture);
        expect(v.field("Descripción").value).toBe("Despensa");
        expect(v.field("Monto total").value).toBe("1860.00");
        expect(box(v, "Miembro ·e5f6")).toBeNull();
    });

    it("un 404 saca el hogar de ActiveGroup y vuelve a la lista", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.harness.fixture);
        expect(toasts()).toContain("No encontramos este hogar.");
        expect(TestBed.inject(ActiveGroup).groups()).toEqual([]);
        expect(v.router.url).toBe("/gastos-grupo");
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
        await settle(v.harness.fixture);
        expect(v.el.textContent).toContain(
            "No sabemos si el gasto se guardó. Revisa la lista antes de volver a intentarlo.",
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
        await settle(v.harness.fixture);
        expect(query(v.el, "[data-testid='unknown-panel']").textContent).toContain("No sabemos si el gasto se guardó");
        v.http.expectNone(SPLIT_URL);
    });

    it("un 429 usa el mensaje central", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(429, "too_many_requests");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.harness.fixture);
        expect(query(v.el, "[data-testid='form-error-panel']").textContent).toContain("Demasiados intentos");
    });

    it("una lectora del grupo es redirigida a la lista con el aviso de solo lectura, sin formulario", async () => {
        const confirm = vi.fn();
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    { path: "gastos-grupo/nuevo", component: ExpenseFormPageComponent },
                    { path: "gastos-grupo", children: [] },
                ]),
                ...baseProviders(testAuth("MEMBER", REA_ID), confirm),
            ],
        });
        const harness = await RouterTestingHarness.create();
        const http = TestBed.inject(HttpTestingController);
        await harness.navigateByUrl("/gastos-grupo/nuevo");
        await flushActive(http, [FAMILIA]);
        await flushCategories(http);
        await settle(harness.fixture);
        http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(harness.fixture);
        expect(TestBed.inject(Router).url).toBe("/gastos-grupo");
        expect(toasts()).toEqual(["Tu rol en este hogar es de solo lectura: no puedes registrar gastos."]);
        expect((harness.fixture.nativeElement as HTMLElement).querySelector("form")).toBeNull();
    });

    it("el administrador global que no es miembro debe elegir quién pagó", async () => {
        const v = await setup({
            role: "HOUSEHOLD_ADMIN",
            members: [member(LUIS_ID, "GROUP_ADMIN"), member(REA_ID, "MEMBER")],
        });
        const select = v.field("Quién pagó") as unknown as HTMLSelectElement;
        expect([...select.options].map((o) => o.textContent.trim())).toEqual([
            "Elige quién pagó",
            "Miembro ·c3d4",
            "Miembro ·e5f6",
        ]);
        fillValid(v);
        await v.submit();
        expect(v.errors("Quién pagó")).toEqual(["Elige quién pagó."]);
        v.http.expectNone(SPLIT_URL);
        v.choose("Quién pagó", REA_ID);
        await v.submit();
        const request = v.http.expectOne(SPLIT_URL);
        expect(sent(request).paidBy).toBe(REA_ID);
        request.flush(expense({ id: CREATED_ID }), { status: 201, statusText: "Created" });
    });

    it("el pagador puede no estar entre los participantes", async () => {
        const v = await setup();
        fillValid(v);
        box(v, "Tú")?.click();
        await settle(v.harness.fixture);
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
        box(v, "Miembro ·e5f6")?.click();
        active.select(GROUP_ID);
        await settle(v.harness.fixture);
        v.http.expectOne(MEMBERS_URL).flush({ data: [member(ANA_ID, "GROUP_ADMIN"), member(REA_ID, "MEMBER")] });
        await settle(v.harness.fixture);
        expect(toasts()).toContain("Cambiaste de hogar: revisa quién paga y cómo se divide.");
        expect(v.field("Descripción").value).toBe("Despensa");
        expect(v.field("Monto total").value).toBe("1860.00");
        expect(v.field("Categoría").value).toBe(ALIMENTOS_ID);
        expect(v.field("Notas").value).toBe("Para la quincena");
        expect(v.field("Quién pagó").value).toBe(ANA_ID);
        expect(box(v, "Tú")?.checked).toBe(true);
        expect(box(v, "Miembro ·e5f6")?.checked).toBe(true);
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
        await settle(v.harness.fixture);
        expect(v.router.url).toBe(`/gastos-grupo/${CREATED_ID}`);
    });

    it("la guarda de salida pide confirmar cuando hay datos sin enviar", async () => {
        const v = await setup();
        v.type("Descripción", "Despensa");
        await v.router.navigateByUrl("/gastos-grupo");
        expect(v.confirm).toHaveBeenCalledTimes(1);
        expect(v.router.url).toBe("/gastos-grupo");
    });

    it("la guarda de salida no pregunta cuando no hay datos", async () => {
        const v = await setup();
        await v.router.navigateByUrl("/gastos-grupo");
        expect(v.confirm).not.toHaveBeenCalled();
        expect(v.router.url).toBe("/gastos-grupo");
    });

    it("sin hogar activo vuelve a la lista", async () => {
        const confirm = vi.fn();
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    { path: "gastos-grupo/nuevo", component: ExpenseFormPageComponent },
                    { path: "gastos-grupo", children: [] },
                ]),
                ...baseProviders(testAuth(), confirm),
            ],
        });
        const harness = await RouterTestingHarness.create();
        const http = TestBed.inject(HttpTestingController);
        await harness.navigateByUrl("/gastos-grupo/nuevo");
        await flushActive(http, []);
        await flushCategories(http);
        await settle(harness.fixture);
        expect(TestBed.inject(Router).url).toBe("/gastos-grupo");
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
        url?: string;
    } = {},
) {
    const { role = "MEMBER", me = ANA_ID, members = trio(), data = expense(), url } = options;
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                {
                    path: "gastos-grupo/:id/editar",
                    component: ExpenseFormPageComponent,
                    canDeactivate: [unsavedExpenseChangesGuard],
                },
                { path: "gastos-grupo/:id", children: [] },
                { path: "gastos-grupo", children: [] },
            ]),
            ...baseProviders(testAuth(role, me), confirm),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url ?? `/gastos-grupo/${EDIT_ID}/editar`);
    await flushCategories(http);
    await settle(harness.fixture);
    if (url === undefined) {
        http.expectOne(EXPENSE_URL).flush(data);
        await settle(harness.fixture);
        http.expectOne(MEMBERS_URL).flush({ data: members });
        await settle(harness.fixture);
    }
    return { harness, http, confirm, router: TestBed.inject(Router), ...formView(harness.fixture) };
}

describe("ExpenseFormPageComponent: edición", () => {
    it("precarga los campos, muestra al pagador como dato fijo y cambia título y botón", async () => {
        const v = await setupEdit();
        expect(query(v.el, "h1").textContent.trim()).toBe("Editar gasto compartido");
        expect(v.el.textContent).toContain("Corrige los datos del gasto GAS-000001.");
        expect(v.field("Descripción").value).toBe("Despensa");
        expect(v.field("Monto total").value).toBe("1860.00");
        expect(v.field("Categoría").value).toBe(ALIMENTOS_ID);
        expect(v.field("Fecha").value).toBe("2026-12-12");
        expect(v.has("Quién pagó")).toBe(false);
        expect(query(v.el, "[data-testid='fixed-payer']").textContent.trim()).toBe("Miembro ·c3d4");
        expect(v.el.textContent).toContain("Quien pagó no se puede cambiar.");
        expect(v.el.querySelector("button[type='submit']")?.textContent.trim()).toBe("Guardar cambios");
        expect(v.el.querySelector<HTMLAnchorElement>("a[href='/gastos-grupo/" + EDIT_ID + "']")).not.toBeNull();
    });

    it("la división actual se precarga personalizada y envía los montos en centavos sin pagador ni grupo", async () => {
        const v = await setupEdit();
        expect(v.field("Monto de Miembro ·e5f6").value).toBe("930.00");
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
        await settle(v.harness.fixture);
        expect(toasts()).toContain("Gasto actualizado.");
        expect(v.router.url).toBe(`/gastos-grupo/${EDIT_ID}`);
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
        await settle(v.harness.fixture);
        expect(v.el.textContent).toContain(
            "No se puede guardar este cambio porque deja deudas del hogar sin respaldo.",
        );
        expect(v.field("Descripción").value).toBe("Otra");
        expect(v.router.url).toContain("/editar");
    });

    it("un 422 refresca la plantilla de miembros y avisa sin perder datos", async () => {
        const v = await setupEdit();
        v.type("Descripción", "Otra");
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity");
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.harness.fixture);
        expect(v.el.textContent).toContain("No se pudo guardar: revisa que la categoría exista");
        expect(v.field("Descripción").value).toBe("Otra");
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
    });

    it("un 403 muestra quién puede editar y un 404 avisa y vuelve a la lista", async () => {
        const denied = await setupEdit();
        await denied.submit();
        const forbidden = failure(403, "forbidden");
        denied.http.expectOne(EXPENSE_URL).flush(forbidden.body, forbidden.init);
        await settle(denied.harness.fixture);
        expect(denied.el.textContent).toContain("Solo quien pagó o quien administra el hogar puede editar");
        resetBody();

        const gone = await setupEdit();
        await gone.submit();
        const missing = failure(404, "not_found");
        gone.http.expectOne(EXPENSE_URL).flush(missing.body, missing.init);
        await settle(gone.harness.fixture);
        expect(gone.router.url).toBe("/gastos-grupo");
        expect(toasts()).toContain("Este gasto ya no existe.");
    });

    it("un miembro que no pagó vuelve al detalle con el aviso de que no puede editar", async () => {
        const members = [member(ANA_ID, "MEMBER"), member(LUIS_ID, "GROUP_ADMIN")];
        const v = await setupEdit({ members });
        expect(v.router.url).toBe(`/gastos-grupo/${EDIT_ID}`);
        expect(toasts()).toContain("No puedes editar este gasto con tu rol en el hogar.");
        expect(v.el.querySelector("form")).toBeNull();
    });

    it("un id mal formado muestra «No encontramos este gasto» sin pedir el gasto", async () => {
        const v = await setupEdit({ url: "/gastos-grupo/no-es-un-id/editar" });
        expect(v.el.textContent).toContain("No encontramos este gasto");
        expect(v.el.querySelector("form")).toBeNull();
        v.http.expectNone((r) => r.url.startsWith(EXPENSES_URL));
    });

    it("un gasto ajeno o inexistente (404 al cargar) muestra el estado de no encontrado", async () => {
        const v = await setupEdit({ url: `/gastos-grupo/${EDIT_ID}/editar` });
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(EXPENSE_URL).flush(body, init);
        await settle(v.harness.fixture);
        expect(v.el.textContent).toContain("No encontramos este gasto");
        expect(v.el.textContent).toContain("Volver a gastos");
    });

    it("el alta sigue igual: el 409 de un registro nuevo no se trata como deudas del hogar", async () => {
        const v = await setup();
        fillValid(v);
        await v.submit();
        const { body, init } = failure(409, "conflict");
        v.http.expectOne(SPLIT_URL).flush(body, init);
        await settle(v.harness.fixture);
        expect(v.el.textContent).not.toContain("deudas del hogar sin respaldo");
        expect(v.el.textContent).toContain("No sabemos si el gasto se guardó");
    });
});
