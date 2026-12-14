import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal, type WritableSignal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService, ToastService } from "@app/shared";
import { query, queryButton, queryInput } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { InstallmentFormPageComponent } from "./installment-form-page.component";
import { purchase, PURCHASE_ID } from "./installment-fixtures";
import { unsavedInstallmentChangesGuard } from "./installments.guards";

const ORO = creditAccount({ id: "a3", name: "Oro", availableCreditInCents: 250_000 });
const AZUL = creditAccount({ id: "a5", name: "Azul", availableCreditInCents: 900_000 });
const NOMINA = account({ id: "a1", name: "Nómina" });

const ACCOUNTS_URL = "/api/v1/accounts";
const POST_URL = "/api/v1/compras-plazos";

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

async function open(url = "/tarjetas/nueva", accounts: Account[] | "pending" | "error" = [NOMINA, ORO, AZUL]) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                {
                    path: "tarjetas/nueva",
                    component: InstallmentFormPageComponent,
                    canDeactivate: [unsavedInstallmentChangesGuard],
                },
                { path: "tarjetas/:id", children: [] },
                { path: "tarjetas", children: [] },
                { path: "cuentas/nueva", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal("MEMBER") } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const navigation = harness.navigateByUrl(url);
    await settle(harness.fixture);
    await navigation;
    if (accounts === "error") {
        const err = failure(500, "internal_server_error");
        http.expectOne(ACCOUNTS_URL).flush(err.body, err.init);
    } else if (accounts !== "pending") {
        http.expectOne(ACCOUNTS_URL).flush(accounts);
    }
    await settle(harness.fixture);
    const { fixture } = harness;
    const el = fixture.nativeElement as HTMLElement;
    const labelOf = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return found;
    };
    const view = {
        harness,
        fixture,
        http,
        confirm,
        el,
        router: TestBed.inject(Router),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        control: (label: string) => queryInput(el, `#${labelOf(label).htmlFor}`),
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        cards: () => [...el.querySelectorAll<HTMLButtonElement>("zx-account-picker [role='radio']")],
        checked: () =>
            view
                .cards()
                .find((r) => r.getAttribute("aria-checked") === "true")
                ?.textContent.replace(/\s+/g, " ")
                .trim(),
        submit: () => queryButton(el, "button[type='submit']"),
        chip: (name: string) => {
            const found = [...el.querySelectorAll<HTMLButtonElement>("zx-chip-group button")].find(
                (b) => b.textContent.trim() === name,
            );
            if (!found) {
                throw new Error(`Sin atajo ${name}`);
            }
            return found;
        },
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
        pickCard(name: string) {
            view.cards()
                .find((card) => card.textContent.includes(name))
                ?.click();
            fixture.detectChanges();
        },
        async send() {
            view.submit().click();
            await settle(fixture);
        },
        fill(total = "3,000.00", description = "Refrigerador") {
            view.pickCard("Oro");
            view.type("Descripción", description);
            view.type("Monto total", total);
        },
    };
    return view;
}

describe("InstallmentFormPageComponent: campos y resumen", () => {
    it("muestra los campos en orden con 6 mensualidades y solo las tarjetas de crédito", async () => {
        const view = await open();
        expect(
            view.cards().map((card) => card.textContent.includes("Oro") || card.textContent.includes("Azul")),
        ).toEqual([true, true]);
        expect(view.cards()).toHaveLength(2);
        expect(view.control("Mensualidades").value).toBe("6");
        expect(view.control("Mensualidades").getAttribute("role")).toBe("spinbutton");
        expect(view.text()).toContain("Reserva tu crédito y se cobra mes a mes en cada corte.");
        expect(view.text()).toContain("Escribe el monto para ver la mensualidad.");
        expect(view.submit().textContent.trim()).toBe("Registrar compra a plazos");
        expect(query(view.el, "a[href^='/tarjetas']").textContent.trim()).toBe("Cancelar");
    });

    it("preselecciona la tarjeta de `cuenta` y la única tarjeta", async () => {
        const preset = await open("/tarjetas/nueva?cuenta=a5");
        expect(preset.checked()).toContain("Azul");
        TestBed.resetTestingModule();
        const single = await open("/tarjetas/nueva", [NOMINA, ORO]);
        expect(single.checked()).toContain("Oro");
        TestBed.resetTestingModule();
        const several = await open();
        expect(several.checked()).toBeUndefined();
    });

    it.each([
        ["3,000.00", 6, "6 mensualidades de $500.00", "Deuda a reservar: $3,000.00"],
        ["1,000.00", 3, "3 mensualidades de $333.34", "Deuda a reservar: $1,000.02"],
        ["0.01", 3, "3 mensualidades de $0.01", "Deuda a reservar: $0.03"],
    ])("el monto %s a %d meses calcula la mensualidad con redondeo hacia arriba", async (total, count, line, debt) => {
        const view = await open();
        view.type("Monto total", total);
        view.type("Mensualidades", String(count));
        expect(view.summary()).toContain(line);
        expect(view.summary()).toContain(debt);
    });

    it("avisa cuántos centavos incluye el redondeo, solo cuando lo hay", async () => {
        const view = await open();
        view.type("Monto total", "1,000.00");
        view.type("Mensualidades", "3");
        expect(view.summary()).toContain("Incluye $0.02 por el redondeo hacia arriba");
        view.type("Mensualidades", "4");
        expect(view.summary()).not.toContain("redondeo");
    });

    it("el resumen compara con el crédito disponible de la tarjeta y avisa del exceso sin bloquear", async () => {
        const view = await open();
        view.pickCard("Oro");
        view.type("Monto total", "1,200.00");
        expect(view.summary()).toContain("Crédito disponible de «Oro»: $2,500.00 → después de reservar: $1,300.00");
        expect(view.summary()).not.toContain("excede");
        view.type("Monto total", "3,000.00");
        expect(view.summary()).toContain("después de reservar: -$500.00");
        expect(view.summary()).toContain("Esta compra excede tu crédito disponible actual.");
        expect(view.submit().getAttribute("aria-disabled")).toBeNull();
    });

    it("los atajos fijan el stepper y el stepper apaga el chip", async () => {
        const view = await open();
        expect(view.chip("6 meses").getAttribute("aria-pressed")).toBe("true");
        view.chip("12 meses").click();
        view.fixture.detectChanges();
        expect(view.control("Mensualidades").value).toBe("12");
        expect(view.chip("12 meses").getAttribute("aria-pressed")).toBe("true");
        expect(view.chip("6 meses").getAttribute("aria-pressed")).toBe("false");
        view.type("Mensualidades", "9");
        expect(
            [...view.el.querySelectorAll("zx-chip-group button")].every(
                (b) => b.getAttribute("aria-pressed") === "false",
            ),
        ).toBe(true);
        expect(view.chip("3 meses")).toBeDefined();
    });

    it("el stepper respeta el tope de 1 a 120", async () => {
        const view = await open();
        const input = view.control("Mensualidades");
        view.type("Mensualidades", "500");
        input.dispatchEvent(new Event("blur"));
        view.fixture.detectChanges();
        expect(input.value).toBe("120");
        expect(input.getAttribute("aria-valuemax")).toBe("120");
        view.type("Mensualidades", "0");
        input.dispatchEvent(new Event("blur"));
        view.fixture.detectChanges();
        expect(input.value).toBe("1");
    });

    it("sin tarjetas de crédito muestra el vacío con enlace a /cuentas/nueva", async () => {
        const view = await open("/tarjetas/nueva", [NOMINA]);
        expect(view.text()).toContain("Primero crea una tarjeta de crédito");
        expect(query(view.el, "zx-empty-state a").getAttribute("href")).toBe("/cuentas/nueva");
        expect(view.el.querySelector("form")).toBeNull();
    });

    it("mientras carga muestra el esqueleto y ante un error ofrece reintento", async () => {
        const pending = await open("/tarjetas/nueva", "pending");
        expect(pending.el.querySelector("zx-skeleton")).not.toBeNull();
        pending.http.expectOne(ACCOUNTS_URL);
        TestBed.resetTestingModule();
        const broken = await open("/tarjetas/nueva", "error");
        expect(broken.el.querySelector("zx-error-state")).not.toBeNull();
        queryButton(broken.el, "zx-error-state button").click();
        await settle(broken.fixture);
        broken.http.expectOne(ACCOUNTS_URL).flush([ORO]);
        await settle(broken.fixture);
        expect(broken.el.querySelector("form")).not.toBeNull();
    });
});

describe("InstallmentFormPageComponent: validación", () => {
    it("sin datos muestra cada mensaje, no llama a la API y enfoca el primer inválido", async () => {
        const view = await open();
        await view.send();
        view.http.expectNone(POST_URL);
        expect(view.text()).toContain("Elige la tarjeta de crédito.");
        expect(view.text()).toContain("Escribe qué compraste.");
        expect(view.text()).toContain("Escribe un monto mayor que cero, por ejemplo 1,250.50.");
        expect(document.activeElement?.closest("zx-account-picker")).not.toBeNull();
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

    it("unas mensualidades no enteras no se envían", async () => {
        const view = await open();
        view.fill();
        const form = view.harness.routeDebugElement?.componentInstance as unknown as {
            model: WritableSignal<{ installments: number }>;
        };
        form.model.update((current) => ({ ...current, installments: 1.5 }));
        await view.send();
        expect(view.text()).toContain("Escribe un número entero de mensualidades entre 1 y 120.");
        view.http.expectNone(POST_URL);
    });
});

describe("InstallmentFormPageComponent: envío", () => {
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
        view.submit().click();
        view.submit().click();
        await settle(view.fixture);
        const req = view.http.expectOne(POST_URL);
        expect(view.submit().getAttribute("aria-busy")).toBe("true");
        req.flush(purchase(), { status: 201, statusText: "Created" });
        await settle(view.fixture);
    });

    it("el 201 avisa, navega al detalle y la guarda de salida ya no pregunta", async () => {
        const view = await open();
        view.fill();
        const pending = view.send();
        view.http.expectOne(POST_URL).flush(purchase({ id: PURCHASE_ID }), { status: 201, statusText: "Created" });
        await pending;
        await settle(view.fixture);
        expect(view.router.url).toBe(`/tarjetas/${PURCHASE_ID}`);
        expect(view.toasts()).toContain("Compra a plazos registrada.");
        expect(view.confirm).not.toHaveBeenCalled();
    });

    it("la guarda pregunta si hay cambios, y la tarjeta preseleccionada y los 6 meses no cuentan", async () => {
        const clean = await open("/tarjetas/nueva?cuenta=a3");
        const form = clean.harness.routeDebugElement?.componentInstance as InstallmentFormPageComponent;
        expect(form.hasUnsavedChanges()).toBe(false);
        clean.type("Descripción", "Algo");
        expect(form.hasUnsavedChanges()).toBe(true);
        await clean.router.navigateByUrl("/tarjetas");
        expect(clean.confirm).toHaveBeenCalled();
    });
});

describe("InstallmentFormPageComponent: errores del servidor", () => {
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
        view.http.expectOne(ACCOUNTS_URL).flush([ORO, AZUL]);
    });

    it("409 con availableInCents 0 muestra «Disponible: $0.00» y sin details omite el disponible", async () => {
        const zero = await rejected(409, "credit_limit_exceeded", [
            { field: "amountInCents", message: "x", availableInCents: 0 },
        ]);
        expect(zero.formError()).toContain("Disponible: $0.00.");
        zero.http.expectOne(ACCOUNTS_URL).flush([ORO]);
        TestBed.resetTestingModule();
        const none = await rejected(409, "credit_limit_exceeded");
        expect(none.formError()).toBe("No hay crédito suficiente en «Oro» para reservar $3,000.00.");
        none.http.expectOne(ACCOUNTS_URL).flush([ORO]);
    });

    it("un 409 conflict es genérico y deja «Monto total» sin error; igual vuelve a pedir las tarjetas", async () => {
        const view = await rejected(409, "conflict");
        expect(view.formError()).toBe("La acción choca con el estado actual. Actualiza e inténtalo de nuevo.");
        expect(view.control("Monto total").getAttribute("aria-invalid")).toBeNull();
        const refresh = view.http.expectOne(ACCOUNTS_URL);
        refresh.flush([ORO, AZUL]);
    });

    it("el refresco tras un 409 resalta el crédito disponible que cambió", async () => {
        const view = await rejected(409, "credit_limit_exceeded", [
            { field: "amountInCents", message: "x", availableInCents: 10 },
        ]);
        view.http.expectOne(ACCOUNTS_URL).flush([{ ...ORO, availableCreditInCents: 100_000 }, AZUL]);
        await settle(view.fixture);
        expect(view.cards().find((c) => c.textContent.includes("Oro"))?.textContent).toContain("$1,000.00");
        expect(view.el.querySelector(".zx-value-flash")).not.toBeNull();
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
        expect(count.control("Mensualidades").getAttribute("aria-invalid")).toBe("true");
        TestBed.resetTestingModule();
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
