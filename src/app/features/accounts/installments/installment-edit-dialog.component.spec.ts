import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { realCategories } from "@app/testing/categories-stub";
import { AuthService } from "@app/core/auth";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { RealtimeClient, type RealtimeMessage } from "@app/core/realtime";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { ModalSession, ToastService } from "@app/shared";
import { query, queryButton, queryInput } from "@app/testing/dom";
import { Subject } from "rxjs";
import { InstallmentEditDialogComponent } from "./installment-edit-dialog.component";
import { cancelledPurchase, purchase, PURCHASE_ID, settledPurchase } from "./installment-fixtures";
import type { EditPurchaseResult, InstallmentPurchase } from "./installment-model";

const URL = `/api/v1/compras-plazos/${PURCHASE_ID}`;
const CATEGORIES_URL = "/api/v1/categorias";
const ARCHIVED_ID = ownCategoryId(1);
const PERSONAL = categoryList([...personalCategories(), category(ARCHIVED_ID, "Vieja", { archived: true })]);

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

const failure = (status: number, code: string, details?: unknown[]) =>
    [{ error: { code, message: "x", ...(details ? { details } : {}) } }, { status, statusText: "e" }] as const;

async function open(current: InstallmentPurchase | "pending" = purchase(), categories: "ready" | "error" = "ready") {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap({ id: PURCHASE_ID }), "2xl", "t", "d", {
        requestClose,
        complete,
    });
    const messages$ = new Subject<RealtimeMessage>();
    const resynced$ = new Subject<void>();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "movimientos", children: [] }]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role: signal("MEMBER"), user: signal({ id: "u1" }) },
            },
            { provide: RealtimeClient, useValue: { messages$, resynced$ } },
            { provide: DIALOG_DATA, useValue: { session } },
        ],
    });
    realCategories();
    const fixture = TestBed.createComponent(InstallmentEditDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const listed = http.expectOne(CATEGORIES_URL);
    if (categories === "error") {
        listed.flush(...failure(500, "internal_server_error"));
    } else {
        listed.flush(PERSONAL);
    }
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const view = {
        fixture,
        http,
        el,
        complete,
        requestClose,
        messages$,
        router: TestBed.inject(Router),
        component: fixture.componentInstance,
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        input: () => queryInput(el, "zx-text-field input"),
        total: () => queryInput(el, "zx-money-field input"),
        months: () => queryInput(el, "zx-installment-months-field input"),
        region: () => query(el, "zx-installment-edit-review"),
        debtFields: () => [...el.querySelectorAll<HTMLInputElement>("zx-installment-edit-debts zx-money-field input")],
        setTotal(value: string) {
            const input = view.total();
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        shortcut(label: string) {
            [...el.querySelectorAll<HTMLButtonElement>("zx-installment-months-field button")]
                .find((button) => button.textContent.trim() === label)
                ?.click();
            fixture.detectChanges();
        },
        setDebt(index: number, value: string) {
            const input = view.debtFields()[index];
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        simulate: () => http.expectOne({ method: "POST", url: `${URL}/simular` }),
        async answer(data: EditPurchaseResult) {
            view.simulate().flush(data);
            await settle(fixture);
        },
        select: () => query(el, "zx-select-field select") as HTMLSelectElement,
        button: () => queryButton(el, "button[type='submit']"),
        async load(data: InstallmentPurchase) {
            http.expectOne({ method: "GET", url: URL }).flush(data);
            await settle(fixture);
        },
        type(value: string) {
            const input = view.input();
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        pick(value: string) {
            const select = view.select();
            select.value = value;
            select.dispatchEvent(new Event("change"));
            fixture.detectChanges();
        },
        async send() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        patch: () => http.expectOne({ method: "PATCH", url: URL }),
    };
    if (current !== "pending") {
        await view.load(current);
    }
    return view;
}

const saved = (data: InstallmentPurchase = purchase()) => ({
    purchase: data,
    changes: { adjusted: [], removed: [], created: [] },
    debts: [],
    debtExcessInCents: 0,
    cardDebtChangeInCents: 0,
    availableCreditInCents: 0,
    balanceInFavorInCents: 0,
    warnings: [],
});

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("InstallmentEditDialogComponent: carga", () => {
    it("muestra el esqueleto sin pie y luego los valores actuales con el foco en la descripción", async () => {
        const view = await open("pending");
        expect(view.el.querySelector("zx-installment-form-skeleton")).not.toBeNull();
        expect(view.el.querySelector("footer button")).toBeNull();
        await view.load(purchase({ category: "RENT" }));
        expect(view.el.querySelector("zx-installment-form-skeleton")).toBeNull();
        expect(query(view.el, "h2").textContent.trim()).toBe("Editar compra a plazos");
        expect(view.text()).toContain("Si cambias el monto o las mensualidades, lo revisas antes de guardar.");
        expect(view.input().value).toBe("Refrigerador");
        expect(view.select().value).toBe("RENT");
        expect(view.total().value).toBe("3000.00");
        expect(view.months().value).toBe("6");
        expect(view.el.querySelector("[data-testid='cancelled-note']")).toBeNull();
        await view.fixture.whenStable();
        expect(document.activeElement).toBe(view.input());
    });

    it("un error ofrece reintentar", async () => {
        const view = await open("pending");
        view.http.expectOne(URL).flush(...failure(500, "internal_server_error"));
        await settle(view.fixture);
        queryButton(view.el, "zx-error-state button").click();
        await settle(view.fixture);
        await view.load(purchase());
        expect(view.input().value).toBe("Refrigerador");
    });

    it("un 404 avisa, cierra y vuelve a la lista", async () => {
        const view = await open("pending");
        view.http.expectOne(URL).flush(...failure(404, "not_found"));
        await settle(view.fixture);
        await view.fixture.whenStable();
        expect(view.toasts()).toContain("Esta compra ya no existe.");
        expect(view.complete).toHaveBeenCalledWith(undefined);
        expect(view.router.url).toBe("/movimientos?vista=plazos");
    });

    it("una cancelada dice que solo cambian descripción y categoría", async () => {
        const view = await open(cancelledPurchase());
        expect(query(view.el, "[data-testid='cancelled-note']").textContent.trim()).toBe(
            "La compra está cancelada: solo puedes cambiar la descripción y la categoría.",
        );
        expect(view.total().disabled).toBe(true);
        expect(view.months().disabled).toBe(true);
        const buttons = [...view.el.querySelectorAll<HTMLButtonElement>("zx-installment-months-field button")];
        expect(buttons.every((button) => button.disabled)).toBe(true);
    });

    it("una categoría archivada se ve elegida y guardar sin tocarla funciona", async () => {
        const view = await open(settledPurchase({ category: ARCHIVED_ID }));
        expect(view.select().value).toBe(ARCHIVED_ID);
        expect([...view.select().selectedOptions][0]?.textContent.trim()).toBe("Vieja (archivada)");
        view.type("Lavadora");
        await view.send();
        const request = view.patch();
        expect(request.request.body).toEqual({ description: "Lavadora" });
        request.flush(saved());
        await settle(view.fixture);
        expect(view.complete).toHaveBeenCalled();
    });

    it("si las categorías no cargan permite guardar la descripción sin tocarlas", async () => {
        const view = await open(purchase({ category: "RENT" }), "error");
        expect(query(view.el, "[data-testid='categories-error']").textContent).toContain(
            "No pudimos cargar las categorías.",
        );
        view.type("Lavadora");
        await view.send();
        expect(view.patch().request.body).toEqual({ description: "Lavadora" });
    });
});

describe("InstallmentEditDialogComponent: guardar", () => {
    it("sin cambios el botón queda bloqueado y no llama a la API", async () => {
        const view = await open();
        expect(view.button().getAttribute("aria-disabled")).toBe("true");
        expect(view.component.hasUnsavedChanges()).toBe(false);
        await view.send();
        view.http.expectNone(URL);
    });

    it("avisa junto a cada campo cambiado y envía solo lo que difiere", async () => {
        const view = await open(purchase({ category: "RENT" }));
        const NAME = "El nombre cambia también en sus movimientos.";
        const CATEGORY = "La categoría cambia también en los cargos ya hechos.";
        expect(view.text()).not.toContain(NAME);
        view.type("  Lavadora  ");
        expect(view.text()).toContain(NAME);
        expect(view.text()).not.toContain(CATEGORY);
        view.pick("");
        expect(view.text()).toContain(CATEGORY);
        expect(view.component.hasUnsavedChanges()).toBe(true);
        await view.send();
        const request = view.patch();
        expect(request.request.body).toEqual({ description: "Lavadora", category: null });
        request.flush(saved(purchase({ description: "Lavadora" })));
        await settle(view.fixture);
        expect(view.toasts()).toContain("Compra actualizada.");
        expect(view.complete).toHaveBeenCalledWith({ type: "purchase-updated", id: PURCHASE_ID });
    });

    it("un doble toque manda una sola petición y el botón queda en carga", async () => {
        const view = await open();
        view.type("Lavadora");
        await view.send();
        await view.send();
        expect(view.button().textContent).toContain("Guardando…");
        view.patch().flush(saved());
        await settle(view.fixture);
    });

    it("una descripción vacía o demasiado larga se explica y no se envía", async () => {
        const view = await open();
        view.type("   ");
        await view.send();
        expect(view.text()).toContain("Escribe qué compraste.");
        view.type("a".repeat(1001));
        await view.send();
        expect(view.text()).toContain("La descripción admite hasta 1000 caracteres.");
        view.http.expectNone(URL);
        expect(view.input().getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(view.input());
    });

    it.each([
        [failure(403, "forbidden"), "No tienes permiso para editar esta compra."],
        [failure(429, "too_many_requests"), "Demasiados intentos."],
        [failure(500, "internal_server_error"), "Algo salió mal de nuestro lado."],
        [failure(400, "invalid_request"), "Revisa los datos e inténtalo de nuevo."],
    ])("el rechazo %o se explica sin perder lo escrito", async (reply, text) => {
        const view = await open();
        view.type("Lavadora");
        await view.send();
        view.patch().flush(...reply);
        await settle(view.fixture);
        expect(query(view.el, "[data-testid='form-error-panel']").textContent).toContain(text);
        expect(view.input().value).toBe("Lavadora");
        expect(view.button().getAttribute("aria-disabled")).toBeNull();
        expect(view.complete).not.toHaveBeenCalled();
    });

    it("un 400 por campo se muestra en su campo", async () => {
        const view = await open();
        view.type("Lavadora");
        await view.send();
        view.patch().flush(
            ...failure(400, "invalid_request", [{ field: "description", message: "Must be at most 1000 characters." }]),
        );
        await settle(view.fixture);
        expect(query(view.el, "zx-text-field").textContent).toContain("La descripción admite hasta 1000 caracteres.");
    });

    it("un 404 al guardar avisa que ya no existe y vuelve a la lista", async () => {
        const view = await open();
        view.type("Lavadora");
        await view.send();
        view.patch().flush(...failure(404, "not_found"));
        await settle(view.fixture);
        await view.fixture.whenStable();
        expect(view.toasts()).toContain("Esta compra ya no existe.");
        expect(view.router.url).toBe("/movimientos?vista=plazos");
    });

    it.each([
        ["unknown_category", "La categoría ya no existe. Elige otra."],
        ["category_archived", "Esa categoría está archivada. Elige otra."],
    ])("422 %s en una compra sin categoría vacía el campo y refresca la lista", async (reason, text) => {
        const view = await open();
        view.type("Lavadora");
        view.pick("RENT");
        await view.send();
        view.patch().flush(...failure(422, "unprocessable_entity", [{ field: "category", reason, message: "x" }]));
        await settle(view.fixture);
        view.http.expectOne(CATEGORIES_URL).flush(PERSONAL);
        await settle(view.fixture);
        expect(view.select().value).toBe("");
        expect(view.text()).toContain(text);
        expect(view.input().value).toBe("Lavadora");
    });

    it("si se rechaza la categoría nueva vuelve la anterior y un segundo guardado no la quita", async () => {
        const view = await open(purchase({ category: "RENT" }));
        view.type("Lavadora");
        view.pick("GROCERIES");
        await view.send();
        view.patch().flush(
            ...failure(422, "unprocessable_entity", [{ field: "category", reason: "unknown_category", message: "x" }]),
        );
        await settle(view.fixture);
        view.http.expectOne(CATEGORIES_URL).flush(PERSONAL);
        await settle(view.fixture);
        expect(view.select().value).toBe("RENT");
        await view.send();
        expect(view.patch().request.body).toEqual({ description: "Lavadora" });
    });

    it("422 category_archived sin haber cambiado la categoría explica la reactivación y la conserva", async () => {
        const view = await open(settledPurchase({ category: ARCHIVED_ID }));
        view.type("Lavadora");
        await view.send();
        view.patch().flush(
            ...failure(422, "unprocessable_entity", [{ field: "category", reason: "category_archived", message: "x" }]),
        );
        await settle(view.fixture);
        expect(view.text()).toContain(
            "Esta compra volvería a estar activa y su categoría está archivada. Elige otra o quítala.",
        );
        expect(view.select().value).toBe(ARCHIVED_ID);
        expect(view.input().value).toBe("Lavadora");
        view.http.expectNone(CATEGORIES_URL);
    });
});

describe("InstallmentEditDialogComponent: cambio remoto", () => {
    const event = (purchaseId: string): RealtimeMessage => ({
        ...REAL_MESSAGES.installmentUpdated,
        data: { ...REAL_MESSAGES.installmentUpdated.data, purchaseId },
    });

    it("relee, conserva lo escrito, actualiza lo no tocado y avisa", async () => {
        const view = await open(purchase({ category: "RENT" }));
        view.type("Mi texto");
        view.messages$.next(event(PURCHASE_ID));
        await view.load(purchase({ description: "Otro nombre", category: "OTHER" }));
        expect(view.input().value).toBe("Mi texto");
        expect(view.select().value).toBe("OTHER");
        expect(view.text()).toContain("La compra cambió. Revisa de nuevo.");
    });

    it("si nada cambió no avisa, y un evento de otra compra no relee", async () => {
        const view = await open();
        view.messages$.next(event("otra"));
        view.http.expectNone(URL);
        view.messages$.next(event(PURCHASE_ID));
        await view.load(purchase());
        expect(view.text()).not.toContain("La compra cambió.");
    });

    it("durante el envío no relee hasta que termina", async () => {
        const view = await open();
        view.type("Lavadora");
        await view.send();
        view.messages$.next(event(PURCHASE_ID));
        view.http.expectNone({ method: "GET", url: URL });
        view.patch().flush(...failure(500, "internal_server_error"));
        await settle(view.fixture);
        await view.load(purchase({ category: "RENT" }));
        expect(view.select().value).toBe("RENT");
        expect(view.input().value).toBe("Lavadora");
    });
});

const DEBT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_DEBT_ID = "22222222-2222-4222-8222-222222222222";
const CONTACT_ID = "33333333-3333-4333-8333-333333333333";
const CONTACT_URL = `/api/v1/contactos/${CONTACT_ID}`;

const result = (patch: Partial<EditPurchaseResult> = {}): EditPurchaseResult => ({
    ...saved(purchase({ totalAmountInCents: 360_000, monthlyPaymentInCents: 60_000 })),
    changes: {
        adjusted: [{ installmentNumber: 1, date: "2026-12-06", fromInCents: 50_000, toInCents: 60_000 }],
        removed: [],
        created: [],
    },
    cardDebtChangeInCents: 60_000,
    availableCreditInCents: 640_000,
    ...patch,
});

const debtOf = (patch: Partial<EditPurchaseResult["debts"][number]> = {}) => ({
    debtId: DEBT_ID,
    contactId: CONTACT_ID,
    concept: "Mitad",
    status: "ACTIVE",
    collectedInCents: 0,
    fromInCents: 200_000,
    toInCents: 200_000,
    ...patch,
});

const amounts = (debts = [debtOf()], patch: Partial<EditPurchaseResult> = {}) =>
    result({
        purchase: purchase({ totalAmountInCents: 150_000, monthlyPaymentInCents: 25_000 }),
        cardDebtChangeInCents: -150_000,
        debts,
        ...patch,
    });

async function review(data: EditPurchaseResult, current = purchase(), total = "3,600") {
    const view = await open(current);
    view.setTotal(total);
    await view.send();
    await view.answer(data);
    return view;
}

async function reviewDebts(data: EditPurchaseResult, total = "1,500") {
    const view = await review(data, purchase(), total);
    view.http.expectOne(CONTACT_URL).flush({ id: CONTACT_ID, name: "Ana Torres" });
    await settle(view.fixture);
    return view;
}

const lines = (el: HTMLElement, id: string) =>
    [...el.querySelectorAll(`[data-testid='${id}'] li`)].map((item) => item.textContent.replace(/\s+/g, " ").trim());

describe("InstallmentEditDialogComponent: importes", () => {
    it("muestra la mensualidad resultante y pide revisar antes de guardar", async () => {
        const view = await open();
        expect(query(view.el, "[data-testid='edit-monthly']").textContent.trim()).toBe("");
        view.shortcut("12 meses");
        expect(query(view.el, "[data-testid='edit-monthly']").textContent.trim()).toBe("12 mensualidades de $250.00");
        expect(view.button().textContent.trim()).toBe("Revisar cambios");
        await view.send();
        expect(view.button().textContent).toContain("Revisando…");
        const request = view.simulate();
        expect(request.request.body).toEqual({ totalInstallments: 12 });
        view.http.expectNone({ method: "PATCH", url: URL });
        request.flush(result());
        await settle(view.fixture);
    });

    it("valida el monto sin llamar a la API", async () => {
        const view = await open();
        view.setTotal("0");
        await view.send();
        expect(view.text()).toContain("Escribe un monto mayor que cero");
        expect(document.activeElement).toBe(view.total());
        view.setTotal("90,071,992,547,409.91");
        await view.send();
        expect(view.text()).toContain("El monto es demasiado grande para ese número de mensualidades.");
        view.http.expectNone(`${URL}/simular`);
        view.http.expectNone(URL);
    });

    it("una respuesta que llega con el formulario ya cambiado se descarta", async () => {
        const view = await open();
        view.setTotal("3,600");
        await view.send();
        view.setTotal("3,700");
        await view.answer(result());
        expect(view.el.querySelector("zx-installment-edit-review")).toBeNull();
        expect(view.total().value).toBe("3,700");
    });

    it("la revisión muestra antes y después, deuda, crédito y cargos, con el foco en ella", async () => {
        const view = await review(result());
        await view.fixture.whenStable();
        expect(document.activeElement).toBe(view.region());
        expect(lines(view.el, "edit-figures")).toEqual([
            "Mensualidades: de 6 mensualidades de $500.00 a 6 mensualidades de $600.00.",
            "Monto total: de $3,000.00 a $3,600.00.",
            "La deuda de la tarjeta sube $600.00.",
            "Crédito disponible resultante: $6,400.00.",
        ]);
        expect(lines(view.el, "edit-charges")).toEqual(["Mensualidad 1: de $500.00 a $600.00 (cargo del 6 dic 2026)."]);
        expect(view.el.querySelector("zx-posting-warning")).toBeNull();
        expect(view.button().textContent.trim()).toBe("Guardar cambios");
        expect(view.el.querySelector("zx-installment-edit-debts")).toBeNull();
        await view.send();
        const request = view.patch();
        expect(request.request.body).toEqual({ totalAmountInCents: 360_000 });
        await view.send();
        request.flush(saved());
        await settle(view.fixture);
        view.http.expectNone(URL);
        expect(view.toasts()).toContain("Compra actualizada.");
        expect(view.complete).toHaveBeenCalledWith({ type: "purchase-updated", id: PURCHASE_ID });
    });

    it("lista lo eliminado y lo creado, la liquidación y los adelantos, y dice que la deuda baja", async () => {
        const data = result({
            purchase: settledPurchase({
                totalInstallments: 3,
                paidInstallments: 1,
                advancedInstallments: 2,
                partialPaidInCents: 10_000,
            }),
            changes: {
                adjusted: [],
                removed: [{ installmentNumber: 4, amountInCents: 50_000, date: "2026-12-06" }],
                created: [{ installmentNumber: 2, amountInCents: 40_000, date: "2026-12-07" }],
            },
            cardDebtChangeInCents: -5_000,
            availableCreditInCents: null,
        });
        const view = await review(data);
        expect(lines(view.el, "edit-figures")).toEqual([
            "Mensualidades: de 6 mensualidades de $500.00 a 3 mensualidades de $500.00.",
            "La deuda de la tarjeta baja $50.00.",
            "La compra queda liquidada.",
            "Cubiertas 3 de 3: Cargadas 1 · Adelantadas 2.",
            "Abono de $100.00 en la última mensualidad.",
        ]);
        expect(lines(view.el, "edit-charges")).toEqual([
            "Mensualidad 4 ($500.00): se elimina el cargo del 6 dic 2026.",
            "Mensualidad 2 ($400.00): se carga con fecha 7 dic 2026.",
        ]);
    });

    it("una liquidada que vuelve a tener meses lo dice, y sin cargos ni variación también", async () => {
        const data = result({
            purchase: purchase({ totalInstallments: 12, monthlyPaymentInCents: 25_000 }),
            changes: { adjusted: [], removed: [], created: [] },
            cardDebtChangeInCents: 0,
        });
        const view = await open(settledPurchase());
        view.shortcut("12 meses");
        await view.send();
        await view.answer(data);
        expect(lines(view.el, "edit-figures")).toContain("La compra vuelve a estar activa.");
        expect(lines(view.el, "edit-figures")).toContain("La deuda de la tarjeta no cambia.");
        expect(lines(view.el, "edit-charges")).toEqual(["No cambia ningún cargo ya hecho."]);
    });

    it.each([
        [
            { warnings: ["CLOSED_STATEMENT_CHANGED" as const] },
            "Esto cambia los cargos de un estado de cuenta ya cerrado.",
        ],
        [{ warnings: ["PAID_STATEMENT_CHANGED" as const] }, "Ese estado ya estaba pagado"],
        [{ balanceInFavorInCents: 25_000 }, "La tarjeta quedaría con $250.00 de saldo a favor."],
    ])("con %o avisa y el botón pide guardar de todos modos", async (patch, text) => {
        const view = await review(result(patch));
        expect(query(view.el, "zx-posting-warning").textContent).toContain(text);
        expect(view.button().textContent.trim()).toBe("Guardar de todos modos");
    });

    it.each([
        [25_000, true],
        [0, false],
    ])("crédito negativo con saldo a favor %o", async (balance, mentions) => {
        const view = await review(result({ availableCreditInCents: -24_500, balanceInFavorInCents: balance }));
        const text = view.region().textContent.replace(/\s+/g, " ");
        expect(text).toContain(
            "Tu crédito disponible quedará en -$245.00: la tarjeta no admitirá gastos nuevos hasta que los cargos consuman lo reservado.",
        );
        expect(text.includes("El saldo a favor no amplía el límite.")).toBe(mentions);
        expect(view.button().textContent.trim()).toBe("Guardar de todos modos");
    });

    it("«Volver a editar» conserva lo escrito, deja el foco en el monto y obliga a revisar de nuevo", async () => {
        const view = await review(result());
        queryButton(view.el, "[data-testid='back-to-edit']").click();
        await settle(view.fixture);
        await view.fixture.whenStable();
        expect(view.total().value).toBe("3,600");
        expect(document.activeElement).toBe(view.total());
        expect(view.component.hasUnsavedChanges()).toBe(true);
        expect(view.button().textContent.trim()).toBe("Revisar cambios");
        await view.send();
        view.simulate().flush(result());
        view.http.expectNone({ method: "PATCH", url: URL });
    });

    it("un cambio remoto descarta la revisión, avisa y conserva lo escrito", async () => {
        const view = await review(result());
        view.messages$.next({
            ...REAL_MESSAGES.installmentUpdated,
            data: { ...REAL_MESSAGES.installmentUpdated.data, purchaseId: PURCHASE_ID },
        });
        await view.load(purchase({ totalInstallments: 12, monthlyPaymentInCents: 25_000 }));
        expect(view.el.querySelector("zx-installment-edit-review")).toBeNull();
        expect(view.text()).toContain("La compra cambió. Revisa de nuevo.");
        expect(view.total().value).toBe("3,600");
        expect(view.months().value).toBe("12");
    });
});

describe("InstallmentEditDialogComponent: deudas", () => {
    it("sin exceso lista la deuda con contacto, cobrado y estado, y los campos quedan plegados", async () => {
        const view = await reviewDebts(amounts([debtOf({ fromInCents: 100_000, collectedInCents: 30_000 })]));
        expect(query(view.el, "[data-testid='edit-debt']").textContent.replace(/\s+/g, " ").trim()).toBe(
            "Ana Torres · MitadImporte actual: $1,000.00 · Cobrado: $300.00 · Activa",
        );
        expect(view.debtFields()).toHaveLength(0);
        const toggle = queryButton(view.el, "[data-testid='adjust-debts']");
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        toggle.click();
        view.fixture.detectChanges();
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        expect(view.debtFields()[0]?.value).toBe("1000.00");
    });

    it("un contacto que no se resuelve queda como «Contacto» y una liquidada no se ajusta", async () => {
        const view = await review(amounts([debtOf({ status: "SETTLED" })]), purchase(), "2,500");
        view.http.expectOne(CONTACT_URL).flush(...failure(500, "internal_server_error"));
        await settle(view.fixture);
        expect(view.text()).toContain("Contacto · Mitad");
        expect(view.text()).toContain("Cobrada");
        expect(view.el.querySelector("[data-testid='adjust-debts']")).toBeNull();
    });

    it("con exceso abre los campos y bloquea hasta una revisión sin exceso", async () => {
        const view = await reviewDebts(amounts([debtOf()], { debtExcessInCents: 50_000 }));
        expect(view.text()).toContain(
            "Las deudas de esta compra suman $500.00 más que el nuevo total. Ajústalas para guardar.",
        );
        expect(view.debtFields()).toHaveLength(1);
        expect(view.button().getAttribute("aria-disabled")).toBe("true");
        view.setDebt(0, "1,500");
        expect(view.button().textContent.trim()).toBe("Revisar cambios");
        expect(view.button().getAttribute("aria-disabled")).toBeNull();
        await view.send();
        const request = view.simulate();
        expect(request.request.body).toEqual({
            totalAmountInCents: 150_000,
            debtAmounts: [{ debtId: DEBT_ID, amountInCents: 150_000 }],
        });
        request.flush(amounts([debtOf({ toInCents: 150_000 })]));
        await settle(view.fixture);
        expect(view.debtFields()[0]?.value).toBe("1,500");
        expect(view.button().textContent.trim()).toBe("Guardar cambios");
        await view.send();
        expect(view.patch().request.body).toEqual(request.request.body);
    });

    it("igual a lo cobrado queda liquidada y menos que lo cobrado no se envía", async () => {
        const view = await reviewDebts(amounts([debtOf({ collectedInCents: 30_000 })], { debtExcessInCents: 50_000 }));
        view.setDebt(0, "300");
        expect(view.text()).toContain("Quedará liquidada.");
        view.setDebt(0, "299.99");
        expect(view.text()).toContain("No puede ser menor que lo que ya te pagaron: $300.00.");
        await view.send();
        view.http.expectNone(`${URL}/simular`);
        expect(document.activeElement).toBe(view.debtFields()[0]);
        view.setDebt(0, "");
        expect(view.text()).toContain("Escribe un monto mayor que cero");
    });

    it("bajo el mínimo posible lo explica con nombres, sin campos y sin dejar guardar", async () => {
        const debts = [
            debtOf({ status: "SETTLED", fromInCents: 120_000, collectedInCents: 120_000 }),
            debtOf({ debtId: OTHER_DEBT_ID, concept: "Resto", collectedInCents: 40_000 }),
            debtOf({ debtId: "d3", concept: "Libre" }),
        ];
        const view = await reviewDebts(amounts(debts, { debtExcessInCents: 370_000 }));
        expect(view.text()).toContain(
            "El total no puede bajar de $1,600.01: ya cobraste o liquidaste deudas de esta compra.",
        );
        const blocking = [...view.el.querySelectorAll("[data-testid='blocking-debt']")];
        expect(blocking.map((item) => item.textContent.trim())).toEqual([
            "Ana Torres · Mitad: liquidada por $1,200.00.",
            "Ana Torres · Resto: ya cobraste $400.00.",
        ]);
        expect(view.text()).toContain("Las deudas activas sin cobros también pueden anularse desde Contactos.");
        expect(view.el.querySelector("[data-testid='adjust-debts']")).toBeNull();
        expect(view.debtFields()).toHaveLength(0);
        expect(view.button().getAttribute("aria-disabled")).toBe("true");
        await view.send();
        view.http.expectNone(URL);
    });
});

describe("InstallmentEditDialogComponent: errores de importes", () => {
    const conflict = (details: unknown[]) => failure(409, "conflict", details);

    async function rejectedSave(reply: ReturnType<typeof failure>) {
        const view = await review(result());
        await view.send();
        view.patch().flush(...reply);
        await settle(view.fixture);
        return view;
    }

    const panel = (view: Awaited<ReturnType<typeof open>>) =>
        query(view.el, "[data-testid='form-error-panel']").textContent.trim();

    it("advances_exceed_total va al monto con el mínimo, también al simular", async () => {
        const view = await open();
        view.setTotal("100");
        await view.send();
        view.simulate().flush(
            ...conflict([
                {
                    field: "totalAmountInCents",
                    message: "x",
                    reason: "advances_exceed_total",
                    minimumTotalInCents: 200_001,
                },
            ]),
        );
        await settle(view.fixture);
        expect(query(view.el, "zx-money-field").textContent).toContain(
            "Con lo que ya adelantaste, el total no puede bajar de $2,000.01.",
        );
        expect(view.total().value).toBe("100");
    });

    it.each([
        [
            [{ field: "amountInCents", message: "x", availableInCents: 12_300 }],
            "La tarjeta no tiene crédito para este aumento. Disponible: $123.00.",
        ],
        [undefined, "La tarjeta no tiene crédito para este aumento."],
    ])("credit_limit_exceeded %o vuelve al formulario con el aviso y el error en el monto", async (details, text) => {
        const view = await rejectedSave(failure(409, "credit_limit_exceeded", details));
        expect(panel(view).endsWith(text)).toBe(true);
        expect(query(view.el, "zx-money-field").textContent).toContain(
            "El aumento es mayor que el crédito disponible.",
        );
        expect(view.total().value).toBe("3,600");
    });

    it("el tope de compras activas se explica con su texto", async () => {
        const detail = {
            field: "limit",
            message: "x",
            reason: "limit_reached",
            resource: "installment_purchases",
            limit: 100,
        };
        const view = await rejectedSave(failure(409, "limit_reached", [detail]));
        expect(panel(view)).toContain("100");
        expect(view.button().textContent.trim()).toBe("Guardar cambios");
    });

    it("no identificables bloquea los importes y conserva el resto", async () => {
        const view = await open();
        view.type("Lavadora");
        view.setTotal("3,600");
        await view.send();
        view.simulate().flush(
            ...conflict([{ field: "installmentPurchase", message: "the charged installments cannot be identified" }]),
        );
        await settle(view.fixture);
        expect(panel(view)).toContain(
            "No pudimos identificar las mensualidades cargadas; solo puedes cambiar la descripción y la categoría.",
        );
        expect(view.total().disabled).toBe(true);
        expect(view.total().value).toBe("3000.00");
        expect(view.input().value).toBe("Lavadora");
        await view.send();
        expect(view.patch().request.body).toEqual({ description: "Lavadora" });
    });

    it("cancelada en otro lado se relee y quedan solo los textos", async () => {
        const view = await open();
        view.type("Lavadora");
        view.setTotal("3,600");
        await view.send();
        view.simulate().flush(...conflict([{ field: "installmentPurchase", message: "the purchase is cancelled" }]));
        await settle(view.fixture);
        await view.load(cancelledPurchase());
        expect(view.el.querySelector("[data-testid='cancelled-note']")).not.toBeNull();
        expect(view.total().disabled).toBe(true);
        expect(view.total().value).toBe("3000.00");
        expect(view.input().value).toBe("Lavadora");
    });

    it.each([
        ["debts_exceed_total", conflict([{ field: "debtAmounts", message: "x", reason: "debts_exceed_total" }])],
        ["422 de deudas", failure(422, "unprocessable_entity", [{ field: "debtAmounts", message: "x" }])],
    ])("%s al guardar simula de nuevo sin ajustes y avisa", async (_, reply) => {
        const view = await reviewDebts(amounts([debtOf({ fromInCents: 100_000 })]));
        queryButton(view.el, "[data-testid='adjust-debts']").click();
        view.fixture.detectChanges();
        view.setDebt(0, "900");
        await view.send();
        await view.answer(amounts([debtOf({ fromInCents: 100_000, toInCents: 90_000 })]));
        await view.send();
        view.patch().flush(...reply);
        await settle(view.fixture);
        const again = view.simulate();
        expect(again.request.body).toEqual({ totalAmountInCents: 150_000 });
        again.flush(amounts([debtOf({ fromInCents: 100_000 })]));
        await settle(view.fixture);
        await view.fixture.whenStable();
        expect(panel(view)).toContain("Las deudas de la compra cambiaron. Revisa de nuevo.");
        expect(document.activeElement).toBe(query(view.el, "[data-testid='form-error-panel']"));
        expect(view.debtFields()[0]?.value).toBe("900");
        expect(view.button().textContent.trim()).toBe("Revisar cambios");
    });

    it("amount_below_collected señala la deuda con lo cobrado actual", async () => {
        const view = await reviewDebts(amounts([debtOf({ fromInCents: 100_000 })]));
        queryButton(view.el, "[data-testid='adjust-debts']").click();
        view.fixture.detectChanges();
        view.setDebt(0, "200");
        await view.send();
        view.simulate().flush(
            ...conflict([{ field: "debtAmounts", message: "x", reason: "amount_below_collected", debtId: DEBT_ID }]),
        );
        await settle(view.fixture);
        await view.answer(amounts([debtOf({ fromInCents: 100_000, collectedInCents: 25_000 })]));
        expect(query(view.el, `[data-debt='${DEBT_ID}']`).textContent).toContain(
            "No puede ser menor que lo que ya te pagaron: $250.00.",
        );
        expect(view.debtFields()[0]?.value).toBe("200");
    });

    it.each([
        ["debtAmounts.0.amountInCents", true],
        ["debtAmounts", false],
    ])("un 400 en %s va a su deuda o pide revisar los datos", async (field, linked) => {
        const view = await reviewDebts(amounts([debtOf({ fromInCents: 100_000 })]));
        queryButton(view.el, "[data-testid='adjust-debts']").click();
        view.fixture.detectChanges();
        view.setDebt(0, "900");
        await view.send();
        view.simulate().flush(...failure(400, "invalid_request", [{ field, message: "x" }]));
        await settle(view.fixture);
        expect(query(view.el, `[data-debt='${DEBT_ID}']`).textContent.includes("Escribe un monto mayor")).toBe(linked);
        expect(panel(view).includes("Revisa los datos e inténtalo de nuevo.")).toBe(!linked);
    });

    it("un 400 del monto vuelve al formulario y lo marca", async () => {
        const view = await rejectedSave(
            failure(400, "invalid_request", [{ field: "totalAmountInCents", message: "x" }]),
        );
        expect(query(view.el, "zx-money-field").textContent).toContain("Escribe un monto mayor que cero");
    });

    it("un 5xx al guardar deja la revisión y permite reintentar", async () => {
        const view = await rejectedSave(failure(500, "internal_server_error"));
        expect(panel(view)).toContain("Algo salió mal de nuestro lado.");
        expect(view.el.querySelector("zx-installment-edit-review")).not.toBeNull();
        await view.send();
        expect(view.patch().request.body).toEqual({ totalAmountInCents: 360_000 });
    });
});
