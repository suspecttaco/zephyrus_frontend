import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { MovementsOpeningComponent } from "./movements-opening.component";

@Component({
    imports: [MovementsOpeningComponent],
    template: `<zx-movements-opening
        [kicker]="kicker()"
        [tab]="tab()"
        [canWrite]="canWrite()"
        [registerParams]="{ origen: 'movimientos' }"
        [transferParams]="{ origen: 'movimientos', tipo: 'TRANSFERENCIA' }"
        ><span data-testid="projected">barra</span></zx-movements-opening
    >`,
})
class HostComponent {
    readonly kicker = input("19 movimientos · 2 compras a plazos activas");
    readonly tab = input<"movimientos" | "plazos">("movimientos");
    readonly canWrite = input(true);
}

function setup(inputs: Partial<Record<"kicker" | "tab" | "canWrite", unknown>> = {}) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    for (const [name, value] of Object.entries(inputs)) {
        fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe("MovementsOpeningComponent", () => {
    it("tarjeta con las medidas del mockup: p-lg sm:p-xl y gap-lg", () => {
        const { el } = setup();
        const card = query(el, "section");
        for (const name of ["rounded-lg", "border", "bg-surface", "p-gutter-lg", "sm:p-gutter-xl", "gap-gutter-lg"]) {
            expect(card.classList.contains(name), name).toBe(true);
        }
        expect(query(el, "[data-testid='projected']")).not.toBeNull();
    });

    it("kicker en label-md mayúsculas, h1 y subtítulo unificados con sus textos exactos", () => {
        const { el } = setup();
        const kicker = query(el, "[data-testid='movements-kicker']");
        expect(kicker.textContent.trim()).toBe("19 movimientos · 2 compras a plazos activas");
        for (const name of ["text-label-md", "uppercase", "tracking-wider", "tabular-nums"]) {
            expect(kicker.classList.contains(name), name).toBe(true);
        }
        expect(query(el, "h1").textContent.trim()).toBe("Movimientos y compras a plazos");
        expect(spacedText(query(el, "p"))).toBe(
            "Consulta tus ingresos, egresos y transferencias, o revisa todas tus compras a meses sin intereses en todas tus tarjetas.",
        );
    });

    it("en móvil el h1 queda solo para lectores y las acciones no se dibujan (max-md)", () => {
        const { el } = setup();
        expect(query(el, "h1").classList.contains("max-md:sr-only")).toBe(true);
        const actions = query(el, "[data-testid='register-movement']").closest("div") as HTMLElement;
        expect(actions.classList.contains("max-md:hidden")).toBe(true);
    });

    it("pestaña Movimientos: «Registrar movimiento» (primario) y «Transferir» (borde) con origen", () => {
        const { el } = setup();
        const register = query(el, "[data-testid='register-movement']");
        const transfer = query(el, "[data-testid='transfer-movement']");
        expect(register.textContent.replace(/\s+/g, " ").trim()).toBe("add Registrar movimiento");
        expect(register.getAttribute("href")).toBe("/movimientos/nuevo?origen=movimientos");
        expect(register.className).toContain("bg-primary");
        expect(register.className).toContain("min-h-11");
        expect(transfer.textContent.replace(/\s+/g, " ").trim()).toBe("swap_horiz Transferir");
        expect(transfer.getAttribute("href")).toBe("/movimientos/nuevo?origen=movimientos&tipo=TRANSFERENCIA");
        expect(transfer.className).toContain("border");
        expect(el.querySelector("[data-testid='new-purchase']")).toBeNull();
    });

    it("pestaña Compras a plazos: solo «Nueva compra a plazos», que abre el modal", () => {
        const { el } = setup({ tab: "plazos" });
        expect(el.querySelector("[data-testid='register-movement']")).toBeNull();
        expect(el.querySelector("[data-testid='transfer-movement']")).toBeNull();
        const link = query(el, "[data-testid='new-purchase']");
        expect(link.textContent.replace(/\s+/g, " ").trim()).toBe("add Nueva compra a plazos");
        expect(link.getAttribute("href")).toContain("modal:compras");
        const row = link.closest("div") as HTMLElement;
        expect(row.classList.contains("max-md:hidden")).toBe(false);
        expect(row.className).toContain("[&>a]:max-md:w-full");
    });

    it("un lector no ve acciones", () => {
        const { el } = setup({ canWrite: false });
        expect(el.querySelector("a")).toBeNull();
    });
});
