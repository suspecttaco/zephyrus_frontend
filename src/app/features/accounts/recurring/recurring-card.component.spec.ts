import { BreakpointObserver } from "@angular/cdk/layout";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { ConfirmDialogService, NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { of } from "rxjs";
import { agua, INTERNET_ID, payment } from "./recurring-fixtures";
import type { RecurringPayment } from "./recurring-model";
import { RecurringCardComponent } from "./recurring-card.component";
import { found, MX, TODAY_NOW } from "./recurring-testing";

@Component({
    imports: [RecurringCardComponent],
    template: `<zx-recurring-card [payment]="item()" accountName="Visa Oro" [canWrite]="canWrite()" />`,
})
class HostComponent {
    readonly item = signal<RecurringPayment>(payment());
    readonly canWrite = signal(true);
}

function setup(options: { phone?: boolean; confirm?: boolean } = {}) {
    const confirm = vi.fn().mockResolvedValue(options.confirm ?? true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(),
            provideHttpClientTesting(),
            {
                provide: BreakpointObserver,
                useValue: { observe: () => of({ matches: options.phone ?? false, breakpoints: {} }) },
            },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, confirm };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RecurringCardComponent: escritorio", () => {
    it("calca la tarjeta: icono de frecuencia, nombre, esquema, cuenta · categoría, importe, próximo pago y demora", () => {
        const v = setup();
        const article = query(v.el, "article");
        for (const name of ["rounded-lg", "border", "bg-surface", "p-gutter-lg", "sm:p-gutter-xl", "gap-gutter-md"]) {
            expect(article.classList.contains(name), name).toBe(true);
        }
        expect(query(article, "h3").className).toContain("truncate");
        expect(query(article, "h3").textContent.trim()).toBe("Internet");
        expect(query(article, "span.material-symbols-outlined").textContent.trim()).toBe("autorenew");
        expect(query(article, "span[aria-hidden='true']").className).toContain("h-11");
        expect(query(article, ".font-mono").className).toContain("text-headline-md");
        const text = spacedText(article);
        expect(text).toContain("El día 12 de cada mes");
        expect(text).toContain("Visa Oro · Servicios");
        expect(text).toContain("$599.00");
        expect(text).toContain("Próximo pago: 12 ene 2027");
        expect(text).toContain("En 29 días");
        expect(text).toContain("Se asienta 4 días después");
    });

    it("sin categoría solo muestra la cuenta y sin demora no pinta la insignia de asiento", () => {
        const v = setup();
        v.host.item.set(agua());
        v.fixture.detectChanges();
        const text = spacedText(v.el);
        expect(text).toContain("Visa Oro");
        expect(text).not.toContain("Visa Oro ·");
        expect(text).not.toContain("Se asienta");
    });

    it("la fila de acciones lleva borde superior, «Dar de baja» a la derecha y «Confirmar» y «Editar» abren su modal", () => {
        const v = setup();
        const detail = query(v.el, "[data-testid='card-detail']");
        const row = found(detail.parentElement?.parentElement);
        expect(row.classList.contains("border-t")).toBe(true);
        expect(row.classList.contains("justify-between")).toBe(true);
        expect(detail.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
        expect(query(v.el, "[data-testid='card-confirm']").getAttribute("href")).toBe(
            `/(modal:pago-recurrente/${INTERNET_ID}/confirmar;ocurrencia=2027-01-12)`,
        );
        expect(query(v.el, "[data-testid='card-edit']").getAttribute("href")).toBe(
            `/(modal:pago-recurrente/${INTERNET_ID}/editar)`,
        );
        expect(query(v.el, "[data-testid='card-remove']").className).toContain("text-error");
    });

    it("un lector solo ve «Ver detalle»", () => {
        const v = setup();
        v.host.canWrite.set(false);
        v.fixture.detectChanges();
        expect(v.el.querySelector("[data-testid='card-confirm']")).toBeNull();
        expect(v.el.querySelector("[data-testid='card-edit']")).toBeNull();
        expect(v.el.querySelector("[data-testid='card-remove']")).toBeNull();
        expect(v.el.querySelector("[data-testid='card-detail']")).not.toBeNull();
    });

    it("«Dar de baja» pide confirmación una sola vez", async () => {
        const v = setup();
        query(v.el, "[data-testid='card-remove']").click();
        await v.fixture.whenStable();
        expect(v.confirm).toHaveBeenCalledTimes(1);
    });
});

describe("RecurringCardComponent: móvil", () => {
    it("calca la tarjeta rounded-lg p-4 con título, insignia, importe y recuadro de tres filas", () => {
        const v = setup({ phone: true });
        const article = query(v.el, "article");
        for (const name of ["rounded-lg", "p-4", "shadow-sm", "gap-3.5"]) {
            expect(article.classList.contains(name), name).toBe(true);
        }
        expect(query(article, "h3").className).toContain("font-headline");
        expect(query(article, ".font-mono").className).toContain("text-title-lg");
        const box = query(article, ".bg-surface-container-low");
        expect(spacedText(box)).toBe(
            "Cuenta · Categoría Visa Oro · Servicios Próximo pago 12 ene 2027 Asiento Se asienta 4 días después",
        );
        expect(box.classList.contains("rounded-md")).toBe(true);
    });

    it("«Confirmar» y «Ver detalle» van en dos columnas y «Editar» con «Dar de baja» bajo el borde", () => {
        const v = setup({ phone: true });
        const grid = query(v.el, ".grid-cols-2");
        expect(grid.children).toHaveLength(2);
        expect(query(grid, "[data-testid='card-confirm']").textContent).toContain("check_circle");
        expect(query(grid, "[data-testid='card-detail']").textContent).toContain("chevron_right");
        const footer = found(query(v.el, "[data-testid='card-edit']").parentElement);
        expect(footer.classList.contains("border-t")).toBe(true);
        expect(footer.textContent).toContain("Dar de baja");
    });

    it("un lector ve «Ver detalle» a ancho completo y sin pie de acciones", () => {
        const v = setup({ phone: true });
        v.host.canWrite.set(false);
        v.fixture.detectChanges();
        expect(query(v.el, "[data-testid='card-detail']").classList.contains("col-span-2")).toBe(true);
        expect(v.el.querySelector("[data-testid='card-edit']")).toBeNull();
    });
});
