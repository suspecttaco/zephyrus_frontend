import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, queryButton } from "@app/testing/dom";
import { EMPTY_FILTERS, type MovementFilters } from "./movement-filters";
import { MovementFiltersComponent } from "./movement-filters.component";

@Component({
    imports: [MovementFiltersComponent],
    template: `<zx-movement-filters
        [filters]="filters()"
        (changed)="onChange($event)"
        (cleared)="cleared = cleared + 1"
    />`,
})
class HostComponent {
    readonly filters = signal<MovementFilters>(EMPTY_FILTERS);
    readonly changes: Partial<MovementFilters>[] = [];
    cleared = 0;

    onChange(change: Partial<MovementFilters>) {
        this.changes.push(change);
        this.filters.update((current) => ({ ...current, ...change }));
    }
}

function setup(filters: MovementFilters = EMPTY_FILTERS) {
    const fixture: ComponentFixture<HostComponent> = TestBed.createComponent(HostComponent);
    fixture.componentInstance.filters.set(filters);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        chip: (label: string) =>
            [...el.querySelectorAll("button[aria-pressed]")].find(
                (b) => b.textContent.trim() === label,
            ) as HTMLButtonElement,
        toggle: () => [...el.querySelectorAll("button[aria-expanded]")][0] as HTMLButtonElement,
        panel: () => el.querySelector(".zx-pane"),
        clearButton: () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Limpiar filtros"),
        select: () => query(el, "select") as HTMLSelectElement,
        dates: () => [...el.querySelectorAll<HTMLInputElement>("input[type='date']")],
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("MovementFiltersComponent", () => {
    it("muestra los cuatro chips de tipo, «Todos» activo con aria-pressed", () => {
        const { el, chip } = setup();
        expect([...el.querySelectorAll("button[aria-pressed]")].map((b) => b.textContent.trim())).toEqual([
            "Todos",
            "Ingresos",
            "Egresos",
            "Transferencias",
        ]);
        expect(chip("Todos").getAttribute("aria-pressed")).toBe("true");
        expect(chip("Egresos").getAttribute("aria-pressed")).toBe("false");
    });

    it("elegir un chip emite el tipo y lo marca", () => {
        const { fixture, host, chip } = setup();
        chip("Egresos").click();
        fixture.detectChanges();
        expect(host.changes).toEqual([{ type: "EXPENSE" }]);
        expect(chip("Egresos").getAttribute("aria-pressed")).toBe("true");
    });

    it("«Más filtros» cierra por defecto, abre con aria-expanded y la clase de entrada zx-pane-in-forward", () => {
        const { fixture, toggle, panel } = setup();
        expect(toggle().getAttribute("aria-expanded")).toBe("false");
        expect(panel()).toBeNull();
        toggle().click();
        fixture.detectChanges();
        expect(toggle().getAttribute("aria-expanded")).toBe("true");
        expect(panel()?.className).toContain("zx-pane-in-forward");
        expect(toggle().getAttribute("aria-controls")).toBe(query(fixture.nativeElement as HTMLElement, ".grid").id);
    });

    it("al cerrar, el panel se retira y el botón vuelve a aria-expanded false", () => {
        const { fixture, toggle, panel } = setup();
        toggle().click();
        fixture.detectChanges();
        toggle().click();
        fixture.detectChanges();
        expect(toggle().getAttribute("aria-expanded")).toBe("false");
        expect(panel()).toBeNull();
    });

    it("con filtros ocultos en la URL arranca abierto y sin animar la primera pintura", () => {
        const { toggle, panel } = setup({ ...EMPTY_FILTERS, category: "RENT" });
        expect(toggle().getAttribute("aria-expanded")).toBe("true");
        expect(panel()?.className).toBe("zx-pane");
    });

    it("el botón cuenta los filtros ocultos activos", () => {
        const { toggle } = setup({ ...EMPTY_FILTERS, category: "RENT", from: "2026-12-01" });
        expect(toggle().textContent.replace(/\s+/g, " ")).toContain("Más filtros (2)");
    });

    it("la categoría emite su valor y la fecha desde/hasta emiten cadenas civiles", () => {
        const { fixture, host, select, dates } = setup({ ...EMPTY_FILTERS, from: "2026-12-01" });
        select().value = "RENT";
        select().dispatchEvent(new Event("change"));
        const [from, to] = dates() as [HTMLInputElement, HTMLInputElement];
        from.value = "2026-12-02";
        from.dispatchEvent(new Event("input"));
        to.value = "2026-12-06";
        to.dispatchEvent(new Event("input"));
        fixture.detectChanges();
        expect(host.changes).toEqual([{ category: "RENT" }, { from: "2026-12-02" }, { to: "2026-12-06" }]);
    });

    it("con «Transferencias» la categoría queda desactivada", () => {
        const { fixture, host, chip, toggle, select } = setup();
        toggle().click();
        fixture.detectChanges();
        expect(select().disabled).toBe(false);
        chip("Transferencias").click();
        fixture.detectChanges();
        expect(host.filters().type).toBe("TRANSFER");
        expect(select().disabled).toBe(true);
    });

    it("rango invertido: muestra el error junto a «Hasta» con aria-invalid", () => {
        const { el, dates } = setup({ ...EMPTY_FILTERS, from: "2026-12-06", to: "2026-12-01" });
        const to = dates()[1];
        expect(to.getAttribute("aria-invalid")).toBe("true");
        expect(query(el, "ul").textContent.replace("error", "").trim()).toBe(
            "La fecha inicial no puede ser posterior a la final.",
        );
        expect(dates()[0]?.hasAttribute("aria-invalid")).toBe(false);
    });

    it("rango válido: sin error", () => {
        const { el } = setup({ ...EMPTY_FILTERS, from: "2026-12-01", to: "2026-12-06" });
        expect(el.querySelector("ul")).toBeNull();
    });

    it("«Limpiar filtros» solo aparece con algún filtro activo y emite cleared", () => {
        const none = setup();
        expect(none.clearButton()).toBeUndefined();
        document.body.replaceChildren();
        const withFilter = setup({ ...EMPTY_FILTERS, type: "INCOME" });
        queryButton(withFilter.el, "button.text-primary").click();
        expect(withFilter.host.cleared).toBe(1);
    });

    it("la página sola no activa «Limpiar filtros»", () => {
        expect(setup({ ...EMPTY_FILTERS, page: 3 }).clearButton()).toBeUndefined();
    });

    it("chips y botones transicionan color y fondo con el token de cambio de estado", () => {
        const { chip, toggle } = setup();
        for (const button of [chip("Todos"), toggle()]) {
            expect(button.className).toMatch(/transition-(colors|\[color,background-color,border-color,opacity\])/);
            expect(button.className).toContain("duration-state-change");
        }
    });
});

@Component({
    imports: [MovementFiltersComponent],
    template: `<zx-movement-filters
        design="account"
        [filters]="filters()"
        (changed)="onChange($event)"
        (cleared)="cleared = cleared + 1"
    />`,
})
class AccountDesignHostComponent {
    readonly filters = signal<MovementFilters>(EMPTY_FILTERS);
    readonly changes: Partial<MovementFilters>[] = [];
    cleared = 0;

    onChange(change: Partial<MovementFilters>) {
        this.changes.push(change);
        this.filters.update((current) => ({ ...current, ...change }));
    }
}

describe("MovementFiltersComponent: diseño de detalle de cuenta", () => {
    function setupAccount(filters: MovementFilters = EMPTY_FILTERS) {
        const fixture = TestBed.createComponent(AccountDesignHostComponent);
        fixture.componentInstance.filters.set(filters);
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        return {
            fixture,
            host: fixture.componentInstance,
            el,
            chips: () => [...el.querySelectorAll<HTMLButtonElement>("[role='group'] button")],
            more: () => [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Más filtros")),
        };
    }

    it("el grupo «Filtrar movimientos» trae los cuatro tipos como botones redondeados con aria-pressed", () => {
        const { el, chips } = setupAccount();
        expect(query(el, "[role='group']").getAttribute("aria-label")).toBe("Filtrar movimientos");
        expect(chips().map((b) => b.textContent.trim())).toEqual(["Todos", "Ingresos", "Egresos", "Transferencias"]);
        expect(chips().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
    });

    it("el chip activo es primario y los demás llevan borde; 44 px en móvil y 40 desde 768 px", () => {
        const { chips } = setupAccount();
        for (const name of [
            "bg-primary",
            "text-on-primary",
            "rounded-full",
            "min-h-11",
            "md:min-h-10",
            "px-gutter-md",
            "text-label-md",
        ]) {
            expect(chips()[0].classList.contains(name), name).toBe(true);
        }
        for (const name of ["border", "border-outline-variant", "bg-surface", "text-on-surface-variant"]) {
            expect(chips()[1].classList.contains(name), name).toBe(true);
        }
    });

    it("en móvil el grupo se desplaza horizontalmente y no se parte", () => {
        const { el, chips } = setupAccount();
        for (const name of ["overflow-x-auto", "gap-gutter-xs", "pb-gutter-xs"]) {
            expect(query(el, "[role='group']").classList.contains(name), name).toBe(true);
        }
        expect(chips()[3].classList.contains("whitespace-nowrap")).toBe(true);
    });

    it("elegir un chip emite el tipo y lo marca", () => {
        const { fixture, host, chips } = setupAccount();
        chips()[2].click();
        fixture.detectChanges();
        expect(host.changes).toEqual([{ type: "EXPENSE" }]);
        expect(chips()[2].getAttribute("aria-pressed")).toBe("true");
    });

    it("«Más filtros» solo existe desde 768 px, con icono tune, y abre el panel de categoría y fechas", () => {
        const { fixture, el, more } = setupAccount();
        const toggle = more();
        if (toggle === undefined) {
            throw new Error("Falta «Más filtros»");
        }
        for (const name of ["hidden", "md:inline-flex", "min-h-10", "rounded-full", "border"]) {
            expect(toggle.classList.contains(name), name).toBe(true);
        }
        expect(toggle.querySelector(".material-symbols-outlined")?.textContent).toBe("tune");
        expect(el.querySelector("select")).toBeNull();
        toggle.click();
        fixture.detectChanges();
        expect(el.querySelector("select")).not.toBeNull();
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
    });

    it("el panel no ocupa lugar en móvil aunque haya filtros ocultos activos, y «Más filtros» no lleva recuento ni hay «Limpiar filtros» en la fila", () => {
        const { el, more } = setupAccount({ ...EMPTY_FILTERS, category: "RENT", type: "EXPENSE" });
        expect(query(el, "[id^='movement-filters-']").classList.contains("max-md:hidden")).toBe(true);
        expect(more()?.textContent.replace(/\s+/g, " ").trim()).toBe("tune Más filtros");
        expect([...el.querySelectorAll("button")].some((b) => b.textContent.includes("Limpiar filtros"))).toBe(false);
    });

    it("no ofrece la búsqueda por texto ni el filtro de cuentas", () => {
        const { el } = setupAccount();
        expect(el.querySelector("input[type='search']")).toBeNull();
    });
});

@Component({
    imports: [MovementFiltersComponent],
    template: `<zx-movement-filters
        design="account"
        [filters]="filters"
        [moreLink]="{ commands: ['/movimientos'], query: { cuentas: 'acc-1' } }"
    />`,
})
class MoreLinkHostComponent {
    readonly filters = EMPTY_FILTERS;
}

describe("MovementFiltersComponent: enlace «Más filtros»", () => {
    it("con moreLink «Más filtros» es un enlace a /movimientos filtrado por la cuenta y no un botón", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const fixture = TestBed.createComponent(MoreLinkHostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const link = query(el, "[data-testid='more-filters-link']");
        expect(link.tagName).toBe("A");
        expect(link.getAttribute("href")).toBe("/movimientos?cuentas=acc-1");
        expect(link.textContent).toContain("Más filtros");
        expect([...el.querySelectorAll("button")].some((b) => b.textContent.includes("Más filtros"))).toBe(false);
    });
});
