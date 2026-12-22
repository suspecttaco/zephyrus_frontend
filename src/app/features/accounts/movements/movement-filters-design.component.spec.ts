import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query, queryInput } from "@app/testing/dom";
import type { AccountOption } from "./account-multi-filter.component";
import { EMPTY_FILTERS } from "./movement-filters";
import { MovementFiltersComponent } from "./movement-filters.component";

@Component({
    imports: [MovementFiltersComponent],
    template: `<zx-movement-filters
        design="global"
        [filters]="filters"
        [accounts]="accounts"
        [selectedIds]="[]"
        [query]="''"
        (changed)="changes.push($event)"
    />`,
})
class HostComponent {
    readonly filters = EMPTY_FILTERS;
    readonly accounts: AccountOption[] = [{ id: "a1", name: "Nómina" }];
    readonly changes: object[] = [];
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("MovementFiltersComponent: diseño global", () => {
    it("buscador sin etiqueta visible: aria-label «Buscar en la descripción» y placeholder de escritorio", () => {
        const { el } = setup();
        expect(el.querySelector("label")).toBeNull();
        const input = queryInput(el, "input[type='search']");
        expect(input.getAttribute("aria-label")).toBe("Buscar en la descripción");
        expect(input.getAttribute("placeholder")).toBe("Buscar en la descripción (ej. súper, renta, quincena)");
        for (const name of ["min-h-11", "pl-10", "rounded", "bg-surface-container-low", "placeholder:text-outline"]) {
            expect(input.classList.contains(name), name).toBe(true);
        }
    });

    it("grupo «Filtrar movimientos» con cuatro chips de 44 px en móvil y 40 px desde md, aria-pressed", () => {
        const { el } = setup();
        const group = query(el, "[role='group']");
        expect(group.getAttribute("aria-label")).toBe("Filtrar movimientos");
        const chips = [...group.querySelectorAll("button")];
        expect(chips.map((chip) => chip.textContent.trim())).toEqual([
            "Todos",
            "Ingresos",
            "Egresos",
            "Transferencias",
        ]);
        expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
        expect(
            chips.every((chip) => chip.classList.contains("min-h-11") && chip.classList.contains("md:min-h-10")),
        ).toBe(true);
        expect(group.classList.contains("overflow-x-auto")).toBe(true);
    });

    it("«Más filtros» solo desde md, con tune de 16 px, y abre el panel de cuentas; el panel no existe en móvil", () => {
        const { fixture, el } = setup();
        const more = [...el.querySelectorAll("button")].find((button) => button.textContent.includes("Más filtros"));
        expect(more?.classList.contains("hidden")).toBe(true);
        expect(more?.classList.contains("md:inline-flex")).toBe(true);
        expect(more?.querySelector(".material-symbols-outlined")?.classList.contains("text-[16px]")).toBe(true);
        more?.click();
        fixture.detectChanges();
        const panel = query(el, "div.grid.empty\\:hidden");
        expect(panel.classList.contains("max-md:hidden")).toBe(true);
        expect(el.querySelector("zx-account-multi-filter")).not.toBeNull();
    });

    it("elegir «Egresos» emite el tipo", () => {
        const { fixture, el } = setup();
        const chip = [...el.querySelectorAll("[role='group'] button")].find(
            (button) => button.textContent.trim() === "Egresos",
        );
        (chip as HTMLElement).click();
        fixture.detectChanges();
        expect(fixture.componentInstance.changes).toEqual([{ type: "EXPENSE" }]);
    });
});
