import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal, type WritableSignal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { realCategories } from "@app/testing/categories-stub";
import { AuthService } from "@app/core/auth";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, queryInput } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { InstallmentFormDialogComponent } from "./installment-form-dialog.component";
import { purchase, PURCHASE_ID } from "./installment-fixtures";

const ORO = creditAccount({ id: "a3", name: "Oro", availableCreditInCents: 250_000 });
const AZUL = creditAccount({ id: "a5", name: "Azul", availableCreditInCents: 900_000 });
const NOMINA = account({ id: "a1", name: "Nómina" });

const ACCOUNTS_URL = "/api/v1/cuentas";
const POST_URL = "/api/v1/compras-plazos";
const CATEGORIES_URL = "/api/v1/categorias";
const ARCHIVED = category(ownCategoryId(1), "Vieja", { archived: true });
const PERSONAL = categoryList([...personalCategories(), ARCHIVED]);

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

const failure = (status: number, code: string, details?: unknown[]) => ({
    body: { error: { code, message: "x", ...(details ? { details } : {}) } },
    init: { status, statusText: "e" },
});

async function open(
    params: Record<string, string> = {},
    accounts: Account[] | "pending" | "error" = [NOMINA, ORO, AZUL],
    categories: "ready" | "error" = "ready",
) {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap(params), "2xl", "t", "d", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role: signal("MEMBER"), user: signal({ id: "u1" }) },
            },
            { provide: DIALOG_DATA, useValue: { session } },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    realCategories();
    const fixture = TestBed.createComponent(InstallmentFormDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    if (accounts === "error") {
        const err = failure(500, "internal_server_error");
        http.expectOne(ACCOUNTS_URL).flush(err.body, err.init);
    } else if (accounts !== "pending") {
        http.expectOne(ACCOUNTS_URL).flush(accounts);
    }
    const listed = http.expectOne(CATEGORIES_URL);
    if (categories === "error") {
        const err = failure(500, "internal_server_error");
        listed.flush(err.body, err.init);
    } else {
        listed.flush(PERSONAL);
    }
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const labelOf = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return found;
    };
    const view = {
        fixture,
        http,
        el,
        session,
        requestClose,
        complete,
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        control: (label: string) => queryInput(el, `#${labelOf(label).htmlFor}`),
        months: () => queryInput(el, "input[aria-label='Número de mensualidades']"),
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        cards: () => [...el.querySelectorAll<HTMLButtonElement>("zx-installment-card-choice [role='radio']")],
        checked: () =>
            view
                .cards()
                .find((r) => r.getAttribute("aria-checked") === "true")
                ?.textContent.replace(/\s+/g, " ")
                .trim(),
        submit: () => queryButton(el, "button[type='submit']"),
        pill: (name: string) => {
            const found = [...el.querySelectorAll<HTMLButtonElement>("[aria-label='Plazos comunes'] button")].find(
                (b) => b.textContent.trim() === name,
            );
            if (!found) {
                throw new Error(`Sin atajo ${name}`);
            }
            return found;
        },
        step: (label: string) => queryButton(el, `button[aria-label='${label}']`),
        summary: () => query(el, "[data-testid='live-summary']").textContent.replace(/\s+/g, " ").trim(),
        formError: () =>
            el
                .querySelector("[data-testid='form-error-panel'] zx-alert span:last-child")
                ?.textContent.replace(/\s+/g, " ")
                .trim() ?? null,
        type(label: string, value: string) {
            const input = view.control(label);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        typeMonths(value: string) {
            const input = view.months();
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        pickCard(name: string) {
            view.cards()
                .find((card) => card.textContent.includes(name))
                ?.click();
            fixture.detectChanges();
        },
        async send() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        fill(total = "3,000.00", description = "Refrigerador") {
            if (view.cards().length > 0) {
                view.pickCard("Oro");
            }
            view.type("Descripción", description);
            view.type("Monto total", total);
        },
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("InstallmentFormDialogComponent: textos y campos del diseño", () => {
    const CYCLE = "La primera mensualidad se carga hoy y las demás al inicio de cada ciclo.";
    const NO_CYCLE = "Reserva tu crédito y se cobra mes a mes.";

    it("el subtítulo cambia según la tarjeta elegida tenga o no día de corte", async () => {
        const view = await open({}, [
            creditAccount({ id: "con", name: "Oro", cutOffDay: 18 }),
            creditAccount({ id: "sin", name: "Azul", cutOffDay: null }),
        ]);
        expect(view.text()).toContain(NO_CYCLE);
        view.pickCard("Oro");
        expect(view.text()).toContain(CYCLE);
        expect(view.text()).not.toContain(NO_CYCLE);
        view.pickCard("Azul");
        expect(view.text()).toContain(NO_CYCLE);
        expect(view.text()).not.toContain(CYCLE);
    });

    it("muestra título, subtítulo, campos con sus textos de ayuda, 6 mensualidades y solo las tarjetas de crédito", async () => {
        const view = await open();
        expect(query(view.el, "h2").textContent.trim()).toBe("Nueva compra a plazos");
        expect(view.text()).toContain("Reserva tu crédito y se cobra mes a mes.");
        expect(view.cards()).toHaveLength(2);
        expect(view.cards().map((card) => card.textContent.includes("Nómina"))).toEqual([false, false]);
        const first = view.cards()[0];
        expect(first.querySelector(".truncate")?.textContent).toBe("Azul");
        expect(first.textContent).toContain("Crédito · Disponible");
        expect(first.textContent).toContain("$9,000.00");
        expect(view.control("Descripción").getAttribute("placeholder")).toBe("Ej. Refrigerador");
        expect(view.text()).toContain("Por ejemplo, Refrigerador.");
        expect(view.control("Monto total").getAttribute("placeholder")).toBe("0.00");
        expect(view.months().value).toBe("6");
        expect(view.step("Disminuir mensualidades").textContent.trim()).toBe("−");
        expect(view.step("Aumentar mensualidades").textContent.trim()).toBe("+");
        const pills = [...view.el.querySelectorAll("[aria-label='Plazos comunes'] button")];
        expect(pills.map((pill) => pill.textContent.trim())).toEqual([
            "3 meses",
            "6 meses",
            "12 meses",
            "18 meses",
            "24 meses",
        ]);
        expect(view.text()).toContain("Escribe el monto para ver la mensualidad.");
        expect(view.submit().textContent.trim()).toBe("Registrar compra a plazos");
        const cancel = [...view.el.querySelectorAll("footer button")].find((b) => b.textContent.trim() === "Cancelar");
        expect(cancel).toBeDefined();
    });

    it("«Cancelar» pide cerrar el modal", async () => {
        const view = await open();
        const cancel = [...view.el.querySelectorAll<HTMLButtonElement>("footer button")].find(
            (b) => b.textContent.trim() === "Cancelar",
        );
        cancel?.click();
        expect(view.requestClose).toHaveBeenCalledTimes(1);
    });

    it("abierto desde una tarjeta la trae fija: solo esa tarjeta, en lectura y sin opciones", async () => {
        const view = await open({ id: "a5" });
        expect(view.cards()).toHaveLength(0);
        const locked = query(view.el, "[data-testid='locked-card']");
        expect(locked.getAttribute("role")).toBe("group");
        expect(locked.children).toHaveLength(1);
        expect(locked.textContent).toContain("Azul");
        expect(locked.querySelector("button, [role='radio']")).toBeNull();
        view.type("Descripción", "Laptop");
        view.type("Monto total", "6,000");
        await view.send();
        const req = view.http.expectOne(POST_URL);
        expect(req.request.body).toMatchObject({ accountId: "a5" });
        req.flush(purchase(), { status: 201, statusText: "Created" });
        await settle(view.fixture);
    });

    it("un id que no es una tarjeta de crédito muestra la lista, sin tarjeta elegida", async () => {
        const view = await open({ id: "a1" });
        expect(view.cards()).toHaveLength(2);
        expect(view.checked()).toBeUndefined();
    });

    it("con una sola tarjeta de crédito la deja elegida", async () => {
        const single = await open({}, [NOMINA, ORO]);
        expect(single.checked()).toContain("Oro");
    });

    it("elige la tarjeta con las flechas del teclado", async () => {
        const view = await open();
        view.pickCard("Oro");
        view.cards()[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        view.fixture.detectChanges();
        expect(view.checked()).toContain("Azul");
    });

    it("el foco inicial va a la descripción con la tarjeta ya elegida y a la lista si no hay tarjeta", async () => {
        const preset = await open({ id: "a3" });
        expect(document.activeElement).toBe(preset.control("Descripción"));
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        await open();
        expect(document.activeElement?.closest("zx-installment-card-choice")).not.toBeNull();
    });

    it.each([
        ["3,000.00", 6, "6 mensualidades de $500.00", "Deuda a reservar: $3,000.00"],
        ["1,000.00", 3, "3 mensualidades de $333.34", "Deuda a reservar: $1,000.02"],
        ["0.01", 3, "3 mensualidades de $0.01", "Deuda a reservar: $0.03"],
    ])("el monto %s a %d meses calcula la mensualidad con redondeo hacia arriba", async (total, count, line, debt) => {
        const view = await open();
        view.type("Monto total", total);
        view.typeMonths(String(count));
        expect(view.summary()).toContain(line);
        expect(view.summary()).toContain(debt);
    });

    it("la vista previa muestra la mensualidad y la reserva sin redondeo ni crédito disponible", async () => {
        const view = await open();
        view.pickCard("Oro");
        view.type("Monto total", "3,000.00");
        expect(view.summary()).not.toContain("redondeo");
        expect(view.summary()).not.toContain("Crédito disponible");
    });

    it("avisa del exceso del crédito disponible de la tarjeta elegida sin bloquear el envío, y lo quita al bajar el monto", async () => {
        const view = await open();
        view.pickCard("Oro");
        view.type("Monto total", "2,400.00");
        expect(view.el.querySelector("[role='status']")).toBeNull();
        view.type("Monto total", "3,000.00");
        expect(query(view.el, "[role='status']").textContent).toContain(
            "Esta compra excede tu crédito disponible actual.",
        );
        expect(view.submit().getAttribute("aria-disabled")).toBeNull();
        view.type("Monto total", "1,000.00");
        expect(view.summary()).not.toContain("excede");
    });
});

describe("InstallmentFormDialogComponent: mensualidades", () => {
    it("los atajos fijan el valor y el atajo activo se marca con aria-pressed", async () => {
        const view = await open();
        expect(view.pill("6 meses").getAttribute("aria-pressed")).toBe("true");
        expect(view.pill("6 meses").className).toContain("bg-primary");
        view.pill("12 meses").click();
        view.fixture.detectChanges();
        expect(view.months().value).toBe("12");
        expect(view.pill("12 meses").getAttribute("aria-pressed")).toBe("true");
        expect(view.pill("6 meses").getAttribute("aria-pressed")).toBe("false");
        view.typeMonths("9");
        expect(
            [...view.el.querySelectorAll("[aria-label='Plazos comunes'] button")].every(
                (b) => b.getAttribute("aria-pressed") === "false",
            ),
        ).toBe(true);
    });

    it("− y + suman y restan de uno en uno y se detienen en 1 y 120", async () => {
        const view = await open();
        view.step("Aumentar mensualidades").click();
        view.fixture.detectChanges();
        expect(view.months().value).toBe("7");
        view.step("Disminuir mensualidades").click();
        view.step("Disminuir mensualidades").click();
        view.fixture.detectChanges();
        expect(view.months().value).toBe("5");
        view.typeMonths("1");
        view.step("Disminuir mensualidades").click();
        view.fixture.detectChanges();
        expect(view.months().value).toBe("1");
        view.typeMonths("120");
        view.step("Aumentar mensualidades").click();
        view.fixture.detectChanges();
        expect(view.months().value).toBe("120");
    });

    it("las flechas del teclado en el campo suman y restan", async () => {
        const view = await open();
        view.months().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
        view.fixture.detectChanges();
        expect(view.months().value).toBe("7");
        view.months().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
        view.fixture.detectChanges();
        expect(view.months().value).toBe("6");
    });

    it("solo acepta dígitos y al salir corrige un valor fuera de 1 a 120 al último válido", async () => {
        const view = await open();
        view.typeMonths("12abc");
        expect(view.months().value).toBe("12");
        view.typeMonths("500");
        view.months().dispatchEvent(new Event("blur"));
        view.fixture.detectChanges();
        expect(view.months().value).toBe("12");
        view.typeMonths("");
        view.months().dispatchEvent(new Event("blur"));
        view.fixture.detectChanges();
        expect(view.months().value).toBe("12");
    });
});

describe("InstallmentFormDialogComponent: carga, vacío y error", () => {
    it("sin tarjetas de crédito muestra el vacío con enlace a /cuentas/nueva y sin pie", async () => {
        const view = await open({}, [NOMINA]);
        expect(view.text()).toContain("Primero crea una tarjeta de crédito");
        expect(query(view.el, "zx-empty-state a").getAttribute("href")).toBe("/cuentas/nueva");
        expect(view.el.querySelector("form")).toBeNull();
        expect(view.el.querySelector("button[type='submit']")).toBeNull();
    });

    it("mientras carga muestra el esqueleto con la lista de tarjetas solo si el modal la va a mostrar", async () => {
        const pending = await open({}, "pending");
        const skeleton = query(pending.el, "zx-installment-form-skeleton");
        expect(skeleton.getAttribute("role")).toBe("status");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        expect(skeleton.querySelector(".zx-skeleton-block")).not.toBeNull();
        expect(skeleton.querySelectorAll(".sm\\:grid-cols-3")).toHaveLength(1);
        expect(pending.el.querySelector("button[type='submit']")).toBeNull();
        pending.http.expectOne(ACCOUNTS_URL);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const fixed = await open({ id: "a3" }, "pending");
        expect(query(fixed.el, "zx-installment-form-skeleton").querySelectorAll(".sm\\:grid-cols-3")).toHaveLength(0);
        fixed.http.expectOne(ACCOUNTS_URL);
    });

    it("ante un error ofrece «Reintentar», que vuelve a pedir las cuentas", async () => {
        const broken = await open({}, "error");
        expect(broken.el.querySelector("zx-error-state")).not.toBeNull();
        queryButton(broken.el, "zx-error-state button").click();
        await settle(broken.fixture);
        broken.http.expectOne(ACCOUNTS_URL).flush([ORO]);
        await settle(broken.fixture);
        expect(broken.el.querySelector("form")).not.toBeNull();
    });
});

describe("InstallmentFormDialogComponent: validación", () => {
    it("sin datos muestra cada mensaje, no llama a la API y enfoca la lista de tarjetas", async () => {
        const view = await open();
        await view.send();
        view.http.expectNone(POST_URL);
        expect(view.text()).toContain("Elige la tarjeta de crédito.");
        expect(view.text()).toContain("Escribe qué compraste.");
        expect(view.text()).toContain("Escribe un monto mayor que cero, por ejemplo 1,250.50.");
        expect(document.activeElement?.closest("zx-installment-card-choice")).not.toBeNull();
        expect(query(view.el, "[role='radiogroup']").getAttribute("aria-invalid")).toBe("true");
        expect(view.control("Descripción").getAttribute("aria-invalid")).toBe("true");
        expect(view.control("Descripción").className).toContain("border-error");
    });

    it("la descripción de 1001 caracteres se rechaza y la de espacios cuenta como vacía", async () => {
        const view = await open();
        view.fill("3,000.00", "a".repeat(1001));
        await view.send();
        expect(view.text()).toContain("La descripción admite hasta 1000 caracteres.");
        view.type("Descripción", "   ");
        await view.send();
        expect(view.text()).toContain("Escribe qué compraste.");
        view.http.expectNone(POST_URL);
    });

    it.each(["", "0", "abc", "1,234.567"])("el monto «%s» no es válido", async (value) => {
        const view = await open();
        view.fill(value);
        await view.send();
        expect(view.text()).toContain("Escribe un monto mayor que cero, por ejemplo 1,250.50.");
        expect(view.control("Monto total").getAttribute("aria-invalid")).toBe("true");
        view.http.expectNone(POST_URL);
    });

    it("unas mensualidades no enteras no se envían y se explican bajo el campo", async () => {
        const view = await open();
        view.fill();
        const dialog = view.fixture.componentInstance as unknown as {
            model: WritableSignal<{ installments: number }>;
        };
        dialog.model.update((current) => ({ ...current, installments: 1.5 }));
        await view.send();
        expect(view.text()).toContain("Escribe un número entero de mensualidades entre 1 y 120.");
        expect(view.months().getAttribute("aria-invalid")).toBe("true");
        view.http.expectNone(POST_URL);
    });
});

describe("InstallmentFormDialogComponent: envío", () => {
    it("envía el cuerpo exacto en centavos con la descripción recortada", async () => {
        const view = await open();
        view.fill("3,000.00", "  Refrigerador  ");
        const pending = view.send();
        const req = view.http.expectOne(POST_URL);
        expect(req.request.body).toEqual({
            accountId: "a3",
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
            monthlyPaymentInCents: 50_000,
        });
        req.flush(purchase(), { status: 201, statusText: "Created" });
        await pending;
    });

    it("una doble pulsación produce un solo POST y el botón queda en estado de carga", async () => {
        const view = await open();
        view.fill();
        void view.send();
        void view.send();
        await settle(view.fixture);
        const req = view.http.expectOne(POST_URL);
        expect(view.submit().getAttribute("aria-busy")).toBe("true");
        req.flush(purchase(), { status: 201, statusText: "Created" });
        await settle(view.fixture);
    });

    it("el 201 avisa y completa el modal con el evento de compra creada, sin navegar", async () => {
        const view = await open();
        view.fill();
        const pending = view.send();
        view.http.expectOne(POST_URL).flush(purchase({ id: PURCHASE_ID }), { status: 201, statusText: "Created" });
        await pending;
        await settle(view.fixture);
        expect(view.toasts()).toContain("Compra a plazos registrada.");
        expect(view.complete).toHaveBeenCalledWith({ type: "purchase-created", id: PURCHASE_ID });
        expect(view.requestClose).not.toHaveBeenCalled();
    });

    it("hasUnsavedChanges: la tarjeta elegida desde la ruta y los 6 meses no cuentan, lo escrito sí", async () => {
        const clean = await open({ id: "a3" });
        const dialog = clean.fixture.componentInstance;
        expect(dialog.hasUnsavedChanges()).toBe(false);
        clean.type("Descripción", "Algo");
        expect(dialog.hasUnsavedChanges()).toBe(true);
        clean.type("Descripción", "");
        expect(dialog.hasUnsavedChanges()).toBe(false);
        clean.step("Aumentar mensualidades").click();
        expect(dialog.hasUnsavedChanges()).toBe(true);
    });
});

describe("InstallmentFormDialogComponent: errores del servidor", () => {
    async function rejected(status: number, code: string, details?: unknown[]) {
        const view = await open();
        view.fill("3,000.00");
        const pending = view.send();
        const err = failure(status, code, details);
        view.http.expectOne(POST_URL).flush(err.body, err.init);
        await pending;
        await settle(view.fixture);
        return view;
    }

    it("409 credit_limit_exceeded usa el disponible de la respuesta, no el de la lista, y marca «Monto total»", async () => {
        const view = await rejected(409, "credit_limit_exceeded", [
            { field: "amountInCents", message: "x", availableInCents: 123_400 },
        ]);
        expect(view.formError()).toBe(
            "No hay crédito suficiente en «Oro» para reservar $3,000.00. Disponible: $1,234.00.",
        );
        expect(view.control("Monto total").getAttribute("aria-invalid")).toBe("true");
        expect(view.text()).toContain("La deuda de la compra es mayor que el crédito disponible.");
        expect(view.control("Descripción").value).toBe("Refrigerador");
        expect(view.submit().getAttribute("aria-busy")).toBeNull();
        expect(view.complete).not.toHaveBeenCalled();
        view.http.expectOne(ACCOUNTS_URL).flush([ORO, AZUL]);
    });

    it("409 con availableInCents 0 muestra «Disponible: $0.00» y sin details omite el disponible", async () => {
        const zero = await rejected(409, "credit_limit_exceeded", [
            { field: "amountInCents", message: "x", availableInCents: 0 },
        ]);
        expect(zero.formError()).toContain("Disponible: $0.00.");
        zero.http.expectOne(ACCOUNTS_URL).flush([ORO]);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const none = await rejected(409, "credit_limit_exceeded");
        expect(none.formError()).toBe("No hay crédito suficiente en «Oro» para reservar $3,000.00.");
        none.http.expectOne(ACCOUNTS_URL).flush([ORO]);
    });

    it("un 409 limit_reached explica el tope sin volver a pedir las tarjetas ni marcar el monto", async () => {
        const view = await rejected(409, "limit_reached", [
            { field: "limit", message: "x", resource: "installment_purchases", limit: 100 },
        ] as never);
        expect(view.formError()).toContain("Llegaste al máximo de 100 compras a plazos activas.");
        expect(view.control("Monto total").getAttribute("aria-invalid")).toBeNull();
        expect(view.control("Descripción").value).toBe("Refrigerador");
        view.http.expectNone(ACCOUNTS_URL);
    });

    it("un 409 conflict es genérico y deja «Monto total» sin error; igual vuelve a pedir las tarjetas", async () => {
        const view = await rejected(409, "conflict");
        expect(view.formError()).toBe("La acción choca con el estado actual. Actualiza e inténtalo de nuevo.");
        expect(view.control("Monto total").getAttribute("aria-invalid")).toBeNull();
        view.http.expectOne(ACCOUNTS_URL).flush([ORO, AZUL]);
    });

    it("el refresco tras un 409 actualiza el crédito disponible de la lista", async () => {
        const view = await rejected(409, "credit_limit_exceeded", [
            { field: "amountInCents", message: "x", availableInCents: 10 },
        ]);
        view.http.expectOne(ACCOUNTS_URL).flush([{ ...ORO, availableCreditInCents: 100_000 }, AZUL]);
        await settle(view.fixture);
        expect(view.cards().find((c) => c.textContent.includes("Oro"))?.textContent).toContain("$1,000.00");
    });

    it("422 pide elegir una tarjeta válida y vuelve a pedir las cuentas", async () => {
        const view = await rejected(422, "unprocessable_entity");
        expect(view.formError()).toBe("Elige una tarjeta de crédito válida.");
        view.http.expectOne(ACCOUNTS_URL).flush([ORO]);
    });

    it("400 de totalInstallments y de monthlyPaymentInCents se enlazan a su campo traducidos", async () => {
        const count = await rejected(400, "invalid_request", [
            { field: "totalInstallments", message: "Must be at most 120 value." },
        ]);
        expect(count.text()).toContain("Escribe un número entero de mensualidades entre 1 y 120.");
        expect(count.months().getAttribute("aria-invalid")).toBe("true");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const monthly = await rejected(400, "invalid_request", [
            {
                field: "monthlyPaymentInCents",
                message: "Must equal the total amount divided by the installments, rounded up.",
            },
        ]);
        expect(monthly.text()).toContain("La mensualidad no coincide con el monto entre las mensualidades.");
    });

    it("un 400 sin campo muestra «Revisa los datos e inténtalo de nuevo.»", async () => {
        const view = await rejected(400, "invalid_request");
        expect(view.formError()).toBe("Revisa los datos e inténtalo de nuevo.");
    });

    it("403 y 500 muestran el texto central y conservan lo escrito", async () => {
        const denied = await rejected(403, "forbidden");
        expect(denied.formError()).toBe("No tienes permiso para hacer esto.");
        expect(denied.control("Monto total").value).toBe("3,000.00");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const broken = await rejected(500, "internal_server_error");
        expect(broken.formError()).toBe("Algo salió mal de nuestro lado. Inténtalo más tarde.");
    });

    it("un error de red conserva los valores", async () => {
        const view = await open();
        view.fill();
        const pending = view.send();
        view.http.expectOne(POST_URL).error(new ProgressEvent("error"));
        await pending;
        await settle(view.fixture);
        expect(view.formError()).toBe("No hay conexión con el servidor. Revisa tu red.");
        expect(view.control("Descripción").value).toBe("Refrigerador");
    });
});

describe("InstallmentFormDialogComponent: fecha de asiento", () => {
    const PREVIEW_URL = `${POST_URL}/simular`;
    const CUT = creditAccount({ id: "a3", name: "Oro", cutOffDay: 15, availableCreditInCents: 900_000 });
    const NO_CUT = creditAccount({ id: "a5", name: "Azul", cutOffDay: null });
    const preview = (patch: object = {}) => ({
        paidInstallments: 1,
        status: "ACTIVE",
        nextChargeDate: "2027-01-15",
        changes: { moved: [], removed: [], created: [] },
        warnings: [],
        balanceInFavorInCents: 0,
        ...patch,
    });
    const CLOSED = "Esto cambia los cargos de un estado de cuenta ya cerrado.";
    const PAID = "Ese estado ya estaba pagado: puede quedar saldo a favor o un importe pendiente nuevo.";

    async function ready(posted = "2026-12-01") {
        const view = await open({}, [CUT, NO_CUT]);
        view.fill();
        view.type("Fecha de asiento", posted);
        return view;
    }
    type View = Awaited<ReturnType<typeof ready>>;
    const warning = (view: View) => view.el.querySelector<HTMLElement>("zx-posting-warning");
    const date = (view: View) => view.control("Fecha de asiento");
    async function answer(view: View, body: object, status?: number) {
        view.http.expectOne(PREVIEW_URL).flush(body, status ? { status, statusText: "e" } : undefined);
        await settle(view.fixture);
    }
    const hasDateField = (view: View) =>
        [...view.el.querySelectorAll("label")].some((label) => label.textContent.trim() === "Fecha de asiento");

    it("solo con tarjeta de corte muestra el campo, vacío, con sus límites y ayuda", async () => {
        const view = await open({}, [CUT, NO_CUT]);
        expect(hasDateField(view)).toBe(false);
        view.pickCard("Azul");
        expect(hasDateField(view)).toBe(false);
        view.pickCard("Oro");
        expect(date(view).value).toBe("");
        expect(date(view).getAttribute("min")).toBe("2026-11-15");
        expect(date(view).getAttribute("max")).toBe("2027-01-14");
        expect(view.text()).toContain("Opcional. Llénala si el banco la asentó otro día.");
    });

    it("sin día de corte no envía la fecha escrita antes en otra tarjeta", async () => {
        const view = await ready();
        view.pickCard("Azul");
        void view.send();
        await settle(view.fixture);
        expect(view.http.expectOne(POST_URL).request.body).not.toHaveProperty("postedDate");
    });

    it.each(["", "2026-12-15"])("vacía u hoy (%s) registra sin simular ni enviar postedDate", async (posted) => {
        const view = await ready(posted);
        void view.send();
        await settle(view.fixture);
        expect(view.http.expectOne(POST_URL).request.body).not.toHaveProperty("postedDate");
    });

    it("una fecha futura se envía sin simular y describe el primer cargo", async () => {
        const view = await ready("2026-12-20");
        expect(view.text()).toContain(
            "La primera mensualidad se carga el 20 dic 2026 y las demás al inicio de cada ciclo.",
        );
        void view.send();
        await settle(view.fixture);
        expect(view.http.expectOne(POST_URL).request.body).toHaveProperty("postedDate", "2026-12-20");
    });

    it("fuera de rango muestra el error en el campo y no envía nada", async () => {
        const view = await ready("2026-11-14");
        await view.send();
        expect(view.text()).toContain("La fecha de asiento debe estar entre 15 nov 2026 y 14 ene 2027.");
        expect(date(view).getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(date(view));
        view.http.verify();
    });

    it("una fecha a medio escribir no se registra como hoy", async () => {
        const view = await ready("");
        Object.defineProperty(date(view), "validity", { value: { badInput: true } });
        await view.send();
        expect(view.text()).toContain("Escribe una fecha válida.");
        view.http.verify();
    });

    it("con fecha pasada simula primero y sin avisos registra sin paso extra", async () => {
        const view = await ready();
        expect(view.text()).toContain("Las mensualidades ya vencidas se cargan al registrar, cada una en su ciclo.");
        void view.send();
        await settle(view.fixture);
        expect(view.submit().textContent).toContain("Registrando…");
        const request = view.http.expectOne(PREVIEW_URL);
        expect(request.request.body).toHaveProperty("postedDate", "2026-12-01");
        view.http.expectNone(POST_URL);
        request.flush(preview());
        await settle(view.fixture);
        view.http.expectOne(POST_URL).flush(purchase());
        await settle(view.fixture);
        expect(view.complete).toHaveBeenCalledWith({ type: "purchase-created", id: PURCHASE_ID });
    });

    it.each([
        [["CLOSED_STATEMENT_CHANGED"], 0, [CLOSED], [PAID, "saldo a favor."]],
        [
            ["CLOSED_STATEMENT_CHANGED", "PAID_STATEMENT_CHANGED"],
            12_300,
            [CLOSED, PAID, "La tarjeta quedaría con $123.00 de saldo a favor."],
            [],
        ],
    ])("con %j avisa y no registra hasta confirmar", async (warnings, balanceInFavorInCents, shown, hidden) => {
        const view = await ready();
        void view.send();
        await settle(view.fixture);
        await answer(view, preview({ warnings, balanceInFavorInCents }));
        view.http.expectNone(POST_URL);
        const box = warning(view);
        for (const line of shown) expect(box?.textContent).toContain(line);
        for (const line of hidden) expect(box?.textContent).not.toContain(line);
        expect(box?.querySelector("zx-alert")?.getAttribute("role")).toBe("status");
        expect(document.activeElement).toBe(box);
        expect(view.submit().textContent.trim()).toBe("Registrar de todos modos");
        void view.send();
        await settle(view.fixture);
        view.http.expectNone(PREVIEW_URL);
        view.http.expectOne(POST_URL).flush(purchase());
    });

    it("cambiar el formulario retira el aviso y obliga a simular de nuevo", async () => {
        const view = await ready();
        void view.send();
        await settle(view.fixture);
        await answer(view, preview({ warnings: ["CLOSED_STATEMENT_CHANGED"] }));
        view.type("Monto total", "1,200.00");
        await settle(view.fixture);
        expect(view.submit().textContent.trim()).toBe("Registrar compra a plazos");
        void view.send();
        await settle(view.fixture);
        view.http.expectOne(PREVIEW_URL);
        view.http.expectNone(POST_URL);
    });

    it("si el formulario cambia mientras simula no registra", async () => {
        const view = await ready();
        void view.send();
        await settle(view.fixture);
        view.type("Descripción", "Otra");
        await answer(view, preview());
        view.http.expectNone(POST_URL);
    });

    it.each([
        [409, "credit_limit_exceeded", undefined, "No hay crédito suficiente en «Oro»"],
        [422, "unprocessable_entity", undefined, "Elige una tarjeta de crédito válida."],
        [500, "internal_server_error", undefined, "Algo salió mal de nuestro lado."],
    ])("si la simulación responde %s no registra", async (status, code, details, text) => {
        const view = await ready();
        void view.send();
        await settle(view.fixture);
        await answer(view, failure(status, code, details).body, status);
        expect(view.formError()).toContain(text);
        view.http.expectNone(POST_URL);
        if (status !== 500) {
            view.http.expectOne(ACCOUNTS_URL).flush([CUT]);
        }
    });

    it("un 400 de postedDate se muestra en el campo y la red conserva lo escrito", async () => {
        const view = await ready();
        void view.send();
        await settle(view.fixture);
        await answer(
            view,
            failure(400, "invalid_request", [
                { field: "postedDate", message: "postedDate cannot be more than 30 days before the purchase date" },
            ]).body,
            400,
        );
        expect(view.text()).toContain("La fecha de asiento debe estar entre 15 nov 2026 y 14 ene 2027.");
        view.http.expectNone(POST_URL);
        view.type("Fecha de asiento", "2026-12-02");
        void view.send();
        await settle(view.fixture);
        view.http.expectOne(PREVIEW_URL).error(new ProgressEvent("error"));
        await settle(view.fixture);
        expect(view.formError()).toBe("No hay conexión con el servidor. Revisa tu red.");
        expect(date(view).value).toBe("2026-12-02");
        view.http.expectNone(POST_URL);
    });
});

describe("InstallmentFormDialogComponent: crédito disponible negativo", () => {
    it("muestra el importe negativo y avisa que la compra excede", async () => {
        const view = await open({}, [creditAccount({ id: "a3", name: "Oro", availableCreditInCents: -50_000 })]);
        expect(view.cards()[0]?.textContent).toContain("-$500.00");
        view.fill("10", "X");
        expect(view.summary()).toContain("Esta compra excede tu crédito disponible actual.");
    });
});

describe("InstallmentFormDialogComponent: categoría", () => {
    const PREVIEW_URL = `${POST_URL}/simular`;
    const select = (view: Awaited<ReturnType<typeof open>>) =>
        query(view.el, "[data-testid='category-row'] select") as HTMLSelectElement;
    const pick = (view: Awaited<ReturnType<typeof open>>, value: string) => {
        const control = select(view);
        control.value = value;
        control.dispatchEvent(new Event("change"));
        view.fixture.detectChanges();
    };

    it("ofrece «Sin categoría» y las personales activas, sin la archivada", async () => {
        const view = await open();
        const options = [...select(view).options].map((option) => option.textContent.trim());
        expect(options).toEqual([
            "Sin categoría",
            "Supermercado",
            "Renta",
            "Transporte",
            "Servicios",
            "Entretenimiento",
            "Otro",
        ]);
        expect(select(view).value).toBe("");
    });

    it("envía `category` solo si se eligió una", async () => {
        const view = await open({ id: "a3" });
        view.fill();
        pick(view, "GROCERIES");
        const pending = view.send();
        const request = view.http.expectOne(POST_URL);
        expect(request.request.body).toMatchObject({ category: "GROCERIES" });
        request.flush(purchase(), { status: 201, statusText: "Created" });
        await pending;
    });

    it("la elección cuenta como cambio sin guardar", async () => {
        const view = await open({ id: "a3" });
        expect(view.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        pick(view, "RENT");
        expect(view.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it("si la lista no carga avisa, permite reintentar y registra sin categoría", async () => {
        const view = await open({ id: "a3" }, [NOMINA, ORO], "error");
        const notice = query(view.el, "[data-testid='categories-error']");
        expect(notice.textContent).toContain("No pudimos cargar las categorías.");
        view.fill();
        const pending = view.send();
        const request = view.http.expectOne(POST_URL);
        expect("category" in (request.request.body as object)).toBe(false);
        request.flush(purchase(), { status: 201, statusText: "Created" });
        await pending;
        queryButton(view.el, "[data-testid='categories-error'] button").click();
        view.http.expectOne(CATEGORIES_URL).flush(PERSONAL);
        await settle(view.fixture);
        expect(select(view)).toBeTruthy();
    });

    it.each([
        ["unknown_category", "La categoría ya no existe. Elige otra."],
        ["category_archived", "Esa categoría está archivada. Elige otra."],
    ])("422 %s en el alta vacía el campo, lo explica y conserva lo escrito", async (reason, text) => {
        const view = await open({ id: "a3" });
        view.fill();
        pick(view, "RENT");
        void view.send();
        await settle(view.fixture);
        const err = failure(422, "unprocessable_entity", [{ field: "category", reason, message: "x" }]);
        view.http.expectOne(POST_URL).flush(err.body, err.init);
        await settle(view.fixture);
        view.http.expectOne(CATEGORIES_URL).flush(PERSONAL);
        await settle(view.fixture);
        expect(select(view).value).toBe("");
        expect(view.text()).toContain(text);
        expect(view.formError()).toBeNull();
        expect(view.control("Descripción").value).toBe("Refrigerador");
        view.http.expectNone(ACCOUNTS_URL);
    });

    it("la simulación envía la categoría y su 422 marca el campo sin registrar", async () => {
        const view = await open({}, [creditAccount({ id: "a3", name: "Oro", cutOffDay: 15 })]);
        view.fill();
        pick(view, "RENT");
        view.type("Fecha de asiento", "2026-12-01");
        void view.send();
        await settle(view.fixture);
        const request = view.http.expectOne(PREVIEW_URL);
        expect(request.request.body).toMatchObject({ category: "RENT" });
        const err = failure(422, "unprocessable_entity", [
            { field: "category", reason: "category_archived", message: "x" },
        ]);
        request.flush(err.body, err.init);
        await settle(view.fixture);
        view.http.expectOne(CATEGORIES_URL).flush(PERSONAL);
        await settle(view.fixture);
        expect(select(view).value).toBe("");
        expect(view.text()).toContain("Esa categoría está archivada. Elige otra.");
        view.http.expectNone(POST_URL);
    });
});
