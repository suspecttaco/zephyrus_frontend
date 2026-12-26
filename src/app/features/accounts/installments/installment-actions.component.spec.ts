import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { Component } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ConfirmDialogService, NOW, TIME_ZONE } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { InstallmentActionsComponent } from "./installment-actions.component";
import { advancedPurchase, cancelledPurchase, paymentResult, purchase, PURCHASE_ID } from "./installment-fixtures";
import type { InstallmentPurchase } from "./installment-model";

const URL = `/api/v1/compras-plazos/${PURCHASE_ID}`;

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 8; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

function setup(
    options: {
        canWrite?: boolean;
        purchase?: InstallmentPurchase;
        accepts?: boolean;
    } = {},
) {
    const confirm = vi.fn().mockResolvedValue(options.accepts ?? true);
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(InstallmentActionsComponent);
    fixture.componentRef.setInput("purchase", options.purchase ?? purchase());
    fixture.componentRef.setInput("cardName", "Oro");
    fixture.componentRef.setInput("canWrite", options.canWrite ?? true);
    const changed = vi.fn();
    const gone = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentInstance.gone.subscribe(gone);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        confirm,
        changed,
        gone,
        http: TestBed.inject(HttpTestingController),
        advance: () => queryButton(el, "[data-testid='advance']"),
        cancel: () => queryButton(el, "[data-testid='cancel-plan']"),
    };
}

@Component({
    selector: "zx-actions-host",
    imports: [InstallmentActionsComponent],
    template: `
        <zx-installment-actions [detail]="true" [purchase]="purchase" cardName="Oro" [canWrite]="canWrite">
            <p data-testid="projected">Próximo cargo</p>
        </zx-installment-actions>
    `,
})
class DetailHostComponent {
    purchase = purchase({ paidInstallments: 1, nextChargeDate: "2027-01-15" });
    canWrite = true;
}

describe("InstallmentActionsComponent: variante del detalle de la compra", () => {
    function mount(patch: Partial<DetailHostComponent> = {}) {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([errorInterceptor])),
                provideHttpClientTesting(),
                { provide: ConfirmDialogService, useValue: { confirm: vi.fn() } },
                { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
                { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            ],
        });
        const fixture = TestBed.createComponent(DetailHostComponent);
        Object.assign(fixture.componentInstance, patch);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it("proyecta el próximo cargo a la izquierda de los botones y los dibuja como píldoras con iconos de 18 px", () => {
        const el = mount();
        const row = query(el, "zx-installment-actions > div > div");
        expect(row.className).toContain("lg:flex-row");
        expect(row.firstElementChild?.querySelector("[data-testid='projected']")).not.toBeNull();
        const buttons = [...el.querySelectorAll("button")];
        expect(buttons).toHaveLength(2);
        for (const button of buttons) {
            expect(button.className).toContain("rounded-full!");
            expect(button.querySelector(".material-symbols-outlined")?.className).toContain("text-[18px]");
            expect(button.className).not.toContain("w-full");
        }
        expect(buttons[1]?.className).toContain("hover:bg-error-container!");
    });

    it("un lector ve lo proyectado y ningún botón", () => {
        const el = mount({ canWrite: false });
        expect(el.querySelector("[data-testid='projected']")).not.toBeNull();
        expect(el.querySelectorAll("button")).toHaveLength(0);
    });
});

describe("InstallmentActionsComponent", () => {
    it("muestra solo adelantar y cancelar, sin botón de pago ni leyenda de ciclo", () => {
        const { el, advance, cancel } = setup({
            purchase: purchase({ paidInstallments: 1, nextChargeDate: "2027-01-15" }),
        });
        expect([...el.querySelectorAll("button")].map((button) => button.getAttribute("data-testid"))).toEqual([
            "advance",
            "cancel-plan",
        ]);
        expect(el.textContent).not.toContain("Pagar mensualidad");
        expect(el.querySelector("[data-testid='cycle-legend']")).toBeNull();
        expect(advance().textContent).toContain("Adelantar");
        expect(advance().getAttribute("aria-disabled")).toBeNull();
        expect(advance().querySelector(".sr-only")?.textContent).toBe(" de Refrigerador");
        expect(cancel().textContent).toContain("Cancelar plan");
        expect(cancel().querySelector("span:not(.material-symbols-outlined).text-error")?.textContent).toBe(
            "Cancelar plan",
        );
    });

    it("sin permiso de escritura o con la compra no activa no hay botones", () => {
        const reader = setup({ canWrite: false });
        expect(reader.el.querySelectorAll("button")).toHaveLength(0);
        TestBed.resetTestingModule();
        const closed = setup({ purchase: cancelledPurchase() });
        expect(closed.el.querySelectorAll("button")).toHaveLength(0);
    });

    it("mientras se cancela los dos botones quedan inertes y no se envía dos veces", async () => {
        const { fixture, advance, cancel, http, confirm } = setup();
        cancel().click();
        cancel().click();
        await settle(fixture);
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(advance().getAttribute("aria-disabled")).toBe("true");
        expect(cancel().getAttribute("aria-busy")).toBe("true");
        http.expectOne(`${URL}/cancelar`).flush(cancelledPurchase());
        await settle(fixture);
        expect(advance().getAttribute("aria-disabled")).toBeNull();
    });

    it("rechazar la confirmación no envía nada", async () => {
        const { fixture, cancel, http, changed } = setup({ accepts: false });
        cancel().click();
        await settle(fixture);
        http.expectNone(`${URL}/cancelar`);
        expect(changed).not.toHaveBeenCalled();
    });

    it("«Cancelar plan» confirma y emite changed con la compra cancelada", async () => {
        const { fixture, cancel, http, changed } = setup();
        cancel().click();
        await settle(fixture);
        http.expectOne(`${URL}/cancelar`).flush(cancelledPurchase());
        await settle(fixture);
        expect(changed).toHaveBeenCalledWith(cancelledPurchase());
    });

    it("404 al cancelar emite gone", async () => {
        const { fixture, cancel, http, gone } = setup();
        cancel().click();
        await settle(fixture);
        http.expectOne(`${URL}/cancelar`).flush(
            { error: { code: "not_found", message: "x" } },
            { status: 404, statusText: "e" },
        );
        await settle(fixture);
        expect(gone).toHaveBeenCalled();
    });

    it("«Adelantar» alterna el panel con aria-expanded y aria-controls y lo anima al abrir", () => {
        const { fixture, el, advance } = setup();
        expect(advance().getAttribute("aria-expanded")).toBe("false");
        expect(el.querySelector("zx-advance-panel")).toBeNull();
        advance().click();
        fixture.detectChanges();
        expect(advance().getAttribute("aria-expanded")).toBe("true");
        const panel = query(el, `#${advance().getAttribute("aria-controls") ?? ""}`);
        expect(panel.classList.contains("zx-pane")).toBe(true);
        expect(panel.classList.contains("zx-pane-in-forward")).toBe(true);
        expect(panel.querySelector("zx-advance-panel")).not.toBeNull();
    });

    it("un adelanto exitoso cierra el panel y emite changed", async () => {
        const { fixture, el, advance, http, changed } = setup();
        advance().click();
        fixture.detectChanges();
        queryButton(el, "zx-advance-panel button[type='submit']").click();
        await settle(fixture);
        http.expectOne(`${URL}/adelantar`).flush(paymentResult(advancedPurchase(), 50_000));
        await settle(fixture);
        expect(changed).toHaveBeenCalledWith(advancedPurchase());
        expect(advance().getAttribute("aria-expanded")).toBe("false");
    });
});

describe("InstallmentActionsComponent: variante en línea", () => {
    it("sin contenedor propio: el panel es hermano de los botones y ocupa el ancho completo", () => {
        const { fixture, el, advance } = setup();
        fixture.componentRef.setInput("inline", true);
        fixture.detectChanges();
        expect(el.classList.contains("contents")).toBe(true);
        expect(el.classList.contains("block")).toBe(false);
        advance().click();
        fixture.detectChanges();
        const grid = query(el, `#${advance().getAttribute("aria-controls") ?? ""}`).parentElement;
        expect(grid?.classList.contains("w-full")).toBe(true);
        expect(grid?.parentElement?.classList.contains("contents")).toBe(true);
    });

    it("fuera de la lista el contenedor sigue siendo un bloque", () => {
        const { el } = setup();
        expect(el.classList.contains("block")).toBe(true);
        expect(el.classList.contains("contents")).toBe(false);
    });
});
