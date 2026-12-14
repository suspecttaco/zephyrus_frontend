import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ConfirmDialogService, ToastService } from "@app/shared";
import { query, queryButton, queryInput } from "@app/testing/dom";
import { AdvancePanelComponent } from "./advance-panel.component";
import { advancedPurchase, paymentResult, purchase, PURCHASE_ID } from "./installment-fixtures";
import type { InstallmentPurchase } from "./installment-model";

const URL = `/api/v1/compras-plazos/${PURCHASE_ID}/adelantar`;

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 8; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

function setup(
    current: InstallmentPurchase = purchase({ remainingInstallments: 4, totalInstallments: 6, paidInstallments: 2 }),
) {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ConfirmDialogService, useValue: { confirm: vi.fn() } },
        ],
    });
    const fixture = TestBed.createComponent(AdvancePanelComponent);
    fixture.componentRef.setInput("purchase", current);
    fixture.componentRef.setInput("cardName", "Oro");
    const done = vi.fn();
    const refreshed = vi.fn();
    const gone = vi.fn();
    const closed = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    fixture.componentInstance.refreshed.subscribe(refreshed);
    fixture.componentInstance.gone.subscribe(gone);
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const view = {
        fixture,
        el,
        http,
        done,
        refreshed,
        gone,
        closed,
        text: () => el.textContent.replace(/\s+/g, " "),
        stepper: () => queryInput(el, "zx-numeric-stepper input"),
        plus: () => queryButton(el, "zx-numeric-stepper button[aria-label='Sumar una mensualidad']"),
        radio: (name: string) =>
            [...el.querySelectorAll<HTMLButtonElement>("[role='radio']")].find((r) => r.textContent.trim() === name),
        submit: () => queryButton(el, "button[type='submit']"),
        mode: (name: string) => {
            view.radio(name)?.click();
            fixture.detectChanges();
        },
        amount: (value: string) => {
            const input = queryInput(el, "zx-money-field input");
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        send: async () => {
            view.submit().click();
            await settle(fixture);
        },
    };
    return view;
}

describe("AdvancePanelComponent: por mensualidades", () => {
    it("el tope del stepper son las que faltan, con su leyenda", () => {
        const { stepper, text } = setup();
        expect(stepper().getAttribute("aria-valuemin")).toBe("1");
        expect(stepper().getAttribute("aria-valuemax")).toBe("4");
        expect(text()).toContain("Máximo disponible: 4 de 6");
    });

    it("el botón «+» no pasa del tope", () => {
        const { fixture, stepper, plus } = setup();
        for (let i = 0; i < 8; i++) {
            plus().click();
            fixture.detectChanges();
        }
        expect(stepper().value).toBe("4");
        expect(plus().getAttribute("aria-disabled")).toBe("true");
    });

    it("vista previa: 2 de 4 de 50000 → $1,000.00 y con abono de 10000 → $900.00", () => {
        const first = setup();
        first.plus().click();
        first.fixture.detectChanges();
        expect(first.text()).toContain(
            "Se cargarán $1,000.00 a «Oro» y se quitan las últimas 2 mensualidades del plan.",
        );
        expect(first.text()).not.toContain("Esto liquida la compra.");
        TestBed.resetTestingModule();
        const withPartial = setup(
            purchase({
                remainingInstallments: 4,
                totalInstallments: 6,
                paidInstallments: 2,
                partialPaidInCents: 10_000,
            }),
        );
        withPartial.plus().click();
        withPartial.fixture.detectChanges();
        expect(withPartial.text()).toContain("Se cargarán $900.00");
    });

    it("al igualar las restantes avisa que liquida la compra", () => {
        const { fixture, plus, text } = setup();
        for (let i = 0; i < 3; i++) {
            plus().click();
            fixture.detectChanges();
        }
        expect(text()).toContain("Esto liquida la compra.");
    });

    it("«Adelantar» envía {count} una sola vez y emite done con la compra actualizada", async () => {
        const { fixture, plus, submit, http, done } = setup();
        plus().click();
        fixture.detectChanges();
        submit().click();
        submit().click();
        await settle(fixture);
        const req = http.expectOne(URL);
        expect(req.request.body).toEqual({ count: 2 });
        expect(submit().getAttribute("aria-busy")).toBe("true");
        const updated = advancedPurchase();
        req.flush(paymentResult(updated, 100_000));
        await settle(fixture);
        expect(done).toHaveBeenCalledWith(updated);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toContain("Se adelantaron 2 mensualidades: $1,000.00.");
    });

    it("409 con la compra activa muestra el aviso y recalcula el tope sin perder el panel", async () => {
        const { fixture, el, stepper, plus, http, refreshed, send } = setup();
        for (let i = 0; i < 3; i++) {
            plus().click();
            fixture.detectChanges();
        }
        const pending = send();
        http.expectOne(URL).flush({ error: { code: "conflict", message: "x" } }, { status: 409, statusText: "e" });
        await settle(fixture);
        http.expectOne({ method: "GET", url: `/api/v1/compras-plazos/${PURCHASE_ID}` }).flush(advancedPurchase());
        await pending;
        await settle(fixture);
        expect(refreshed).toHaveBeenCalledWith(advancedPurchase());
        expect(query(el, "[role='alert']").textContent).toContain(
            "Ya no puedes adelantar tanto: quedan 2 mensualidades por cargar.",
        );
        fixture.componentRef.setInput("purchase", advancedPurchase());
        fixture.detectChanges();
        await settle(fixture);
        expect(stepper().getAttribute("aria-valuemax")).toBe("2");
        expect(stepper().value).toBe("2");
    });

    it("400 con details muestra el mensaje traducido en el campo del panel y conserva lo escrito", async () => {
        const { fixture, el, stepper, plus, http, send } = setup();
        plus().click();
        fixture.detectChanges();
        const pending = send();
        http.expectOne(URL).flush(
            {
                error: {
                    code: "invalid_request",
                    message: "x",
                    details: [{ field: "count", message: "Must be at least 1 value." }],
                },
            },
            { status: 400, statusText: "e" },
        );
        await pending;
        await settle(fixture);
        expect(el.textContent).toContain("Elige un número entero de mensualidades, de 1 en adelante.");
        expect(stepper().getAttribute("aria-invalid")).toBe("true");
        expect(stepper().value).toBe("2");
    });

    it("404 emite gone", async () => {
        const { http, gone, send } = setup();
        const pending = send();
        http.expectOne(URL).flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        await pending;
        expect(gone).toHaveBeenCalled();
    });

    it("«Cancelar» cierra el panel sin enviar", () => {
        const { el, closed, http } = setup();
        const cancel = [...el.querySelectorAll<HTMLButtonElement>("form button")].find(
            (button) => button.textContent.trim() === "Cancelar",
        );
        cancel?.click();
        expect(closed).toHaveBeenCalled();
        http.expectNone(URL);
    });
});

describe("AdvancePanelComponent: por monto", () => {
    const ten = () =>
        purchase({
            monthlyPaymentInCents: 30_000,
            totalAmountInCents: 300_000,
            totalInstallments: 10,
            remainingInstallments: 10,
            remainingDebtInCents: 300_000,
            nextChargeAmountInCents: 30_000,
        });

    it("muestra el máximo adelantable (2700) y, con 2600, cubre 8 y deja un abono de 200", async () => {
        const view = setup(ten());
        view.mode("Por monto");
        await settle(view.fixture);
        expect(view.text()).toContain("Máximo adelantable: $2,700.00");
        view.amount("2,600");
        expect(view.text()).toContain("Cubre 8 mensualidades completas y deja un abono de $200.00 en la última.");
    });

    it("envía {amountInCents} sin la otra clave", async () => {
        const view = setup(ten());
        view.mode("Por monto");
        await settle(view.fixture);
        view.amount("2,600");
        const pending = view.send();
        const req = view.http.expectOne(URL);
        expect(req.request.body).toEqual({ amountInCents: 260_000 });
        req.flush(paymentResult(advancedPurchase(), 260_000));
        await pending;
        expect(view.done).toHaveBeenCalled();
    });

    it("sin monto o por encima del máximo no envía y explica el motivo", async () => {
        const view = setup(ten());
        view.mode("Por monto");
        await settle(view.fixture);
        await view.send();
        expect(view.text()).toContain("Escribe un monto mayor que cero, por ejemplo 1,250.50.");
        view.amount("3,000");
        await view.send();
        expect(view.text()).toContain("El monto máximo que se puede adelantar es $2,700.00.");
        view.http.expectNone(URL);
    });

    it("con una sola mensualidad restante el modo por monto queda deshabilitado con su nota", () => {
        const { radio, text } = setup(purchase({ remainingInstallments: 1, paidInstallments: 5 }));
        expect(radio("Por monto")?.disabled).toBe(true);
        expect(text()).toContain("Solo queda una mensualidad: usa «Pagar mensualidad» o adelanta por mensualidades.");
    });

    it("el cambio de modo usa el indicador del segmentado y panes con animación solo tras el primer cambio", async () => {
        const view = setup(ten());
        const first = view.el.querySelector(".zx-pane");
        expect(first?.classList.contains("zx-pane-in-forward")).toBe(false);
        expect(view.el.querySelector("[data-testid='segment-indicator']")).not.toBeNull();
        view.mode("Por monto");
        await settle(view.fixture);
        expect(view.el.querySelector(".zx-pane-in-forward")).not.toBeNull();
    });
});
