import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { query, queryInput, spacedText } from "@app/testing/dom";
import type { AccountOption } from "./account-multi-filter.component";
import { EMPTY_FILTERS, type MovementFilters } from "./movement-filters";
import { MovementFiltersComponent } from "./movement-filters.component";

@Component({
    imports: [MovementFiltersComponent],
    template: `<zx-movement-filters
        [filters]="filters()"
        [accounts]="accounts()"
        [selectedIds]="selected()"
        [query]="search()"
        [searchError]="searchError()"
        (changed)="changes.push($event)"
        (accountsChanged)="accountEvents.push($event)"
        (searchChanged)="searches.push($event)"
        (cleared)="cleared = cleared + 1"
    />`,
})
class HostComponent {
    readonly filters = signal<MovementFilters>(EMPTY_FILTERS);
    readonly accounts = signal<AccountOption[] | null>(null);
    readonly selected = signal<readonly string[]>([]);
    readonly search = signal("");
    readonly searchError = signal<string | null>(null);
    readonly changes: Partial<MovementFilters>[] = [];
    readonly accountEvents: (readonly string[])[] = [];
    readonly searches: string[] = [];
    cleared = 0;
}

const ACCOUNTS: AccountOption[] = [
    { id: "a1", name: "Nómina" },
    { id: "a2", name: "Ahorro" },
    { id: "a3", name: "Visa" },
];

function setup(options: { accounts?: AccountOption[] | null; selected?: string[]; q?: string } = {}) {
    const fixture: ComponentFixture<HostComponent> = TestBed.createComponent(HostComponent);
    const host = fixture.componentInstance;
    host.accounts.set(options.accounts === undefined ? ACCOUNTS : options.accounts);
    host.selected.set(options.selected ?? []);
    host.search.set(options.q ?? "");
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host,
        el,
        search: () => el.querySelector<HTMLInputElement>("input[type='search']"),
        toggle: () => [...el.querySelectorAll("button[aria-expanded]")][0] as HTMLButtonElement,
        clearButton: () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Limpiar filtros"),
        type(text: string) {
            const input = queryInput(el, "input[type='search']");
            input.value = text;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
    };
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

describe("MovementFiltersComponent: filtros globales", () => {
    it("sin `accounts` no muestra búsqueda ni cuentas (F5 intacto)", () => {
        const v = setup({ accounts: null });
        expect(v.search()).toBeNull();
        v.toggle().click();
        v.fixture.detectChanges();
        expect(v.el.querySelector("zx-account-multi-filter")).toBeNull();
        expect(v.el.textContent).not.toContain("Buscar en la descripción");
    });

    it("con `accounts` muestra el campo «Buscar en la descripción» siempre visible y con tope de 100", () => {
        const v = setup();
        expect(v.el.querySelector("label[for]")?.textContent.trim()).toBe("Buscar en la descripción");
        expect(v.search()?.getAttribute("maxlength")).toBe("100");
        expect(v.search()?.getAttribute("autocomplete")).toBe("off");
    });

    it("el panel «Más filtros» incluye «Cuentas» con una casilla por cuenta", () => {
        const v = setup();
        v.toggle().click();
        v.fixture.detectChanges();
        expect(query(v.el, "zx-account-multi-filter").textContent).toContain("Cuentas");
        expect(v.el.querySelectorAll("zx-account-multi-filter input[type='checkbox']")).toHaveLength(3);
        expect(query(v.el, ".zx-pane").className).toContain("zx-pane-in-forward");
    });

    it("marcar o desmarcar una cuenta emite `accountsChanged`", () => {
        const v = setup();
        v.toggle().click();
        v.fixture.detectChanges();
        v.el.querySelectorAll<HTMLInputElement>("zx-account-multi-filter input")[1].click();
        v.fixture.detectChanges();
        expect(v.host.accountEvents).toEqual([["a1", "a3"]]);
    });

    it("la selección suma al contador de «Más filtros» y abre el panel", () => {
        const v = setup({ selected: ["a1"] });
        expect(spacedText(v.toggle())).toBe("Más filtros (1)");
        expect(v.toggle().getAttribute("aria-expanded")).toBe("true");
        expect(v.el.querySelectorAll("zx-account-multi-filter input:checked")).toHaveLength(1);
    });

    it("el contador suma cuentas y los filtros ocultos de F5", () => {
        const v = setup({ selected: ["a1", "a2"] });
        v.host.filters.set({ ...EMPTY_FILTERS, category: "RENT", from: "2026-12-01" });
        v.fixture.detectChanges();
        expect(spacedText(v.toggle())).toBe("Más filtros (3)");
    });

    it("«Limpiar filtros» aparece con cuentas seleccionadas o con búsqueda y emite `cleared`", () => {
        expect(setup().clearButton()).toBeUndefined();
        TestBed.resetTestingModule();
        const withAccounts = setup({ selected: ["a1"] });
        expect(withAccounts.clearButton()).toBeDefined();
        TestBed.resetTestingModule();
        const withSearch = setup({ q: "luz" });
        expect(withSearch.clearButton()).toBeDefined();
        withSearch.clearButton()?.click();
        expect(withSearch.host.cleared).toBe(1);
    });

    it("la búsqueda espera 300 ms desde la última tecla antes de emitir", () => {
        const v = setup();
        v.type("s");
        vi.advanceTimersByTime(299);
        v.type("sú");
        vi.advanceTimersByTime(299);
        expect(v.host.searches).toEqual([]);
        vi.advanceTimersByTime(1);
        expect(v.host.searches).toEqual(["sú"]);
    });

    it("recorta los espacios del texto emitido", () => {
        const v = setup();
        v.type("   renta   ");
        vi.advanceTimersByTime(300);
        expect(v.host.searches).toEqual(["renta"]);
    });

    it("un texto de solo espacios emite vacío cuando antes había búsqueda", () => {
        const v = setup({ q: "luz" });
        v.type("   ");
        vi.advanceTimersByTime(300);
        expect(v.host.searches).toEqual([""]);
    });

    it("no emite si el texto limpio es igual al de la URL", () => {
        const v = setup({ q: "luz" });
        v.type("luz  ");
        vi.advanceTimersByTime(300);
        expect(v.host.searches).toEqual([]);
    });

    it("corta a 100 caracteres lo que se escribe o se pega", () => {
        const v = setup();
        v.type("x".repeat(150));
        vi.advanceTimersByTime(300);
        expect(v.host.searches[0]).toHaveLength(100);
    });

    it("un texto con caracteres de control se emite vacío", () => {
        const v = setup({ q: "luz" });
        v.type("a\u0007b");
        vi.advanceTimersByTime(300);
        expect(v.host.searches).toEqual([""]);
    });

    it("el campo refleja la búsqueda de la URL y se limpia cuando ella cambia", () => {
        const v = setup({ q: "luz" });
        expect(v.search()?.value).toBe("luz");
        v.host.search.set("");
        v.fixture.detectChanges();
        expect(v.search()?.value).toBe("");
    });

    it("no pisa lo que se está escribiendo con el valor viejo de la URL", () => {
        const v = setup({ q: "luz" });
        v.type("luz y agua");
        v.host.search.set("lu");
        v.fixture.detectChanges();
        expect(v.search()?.value).toBe("luz y agua");
    });

    it("muestra el error del campo de búsqueda y lo marca como inválido", () => {
        const v = setup();
        v.host.searchError.set("Revisa este dato.");
        v.fixture.detectChanges();
        expect(v.el.querySelector(".zx-error-msg")?.textContent.trim()).toBe("Revisa este dato.");
        expect(v.search()?.getAttribute("aria-invalid")).toBe("true");
    });

    it("conserva los chips de tipo y la categoría desactivada con «Transferencias»", () => {
        const v = setup();
        v.host.filters.set({ ...EMPTY_FILTERS, type: "TRANSFER" });
        v.toggle().click();
        v.fixture.detectChanges();
        expect(query(v.el, "select").hasAttribute("disabled")).toBe(true);
    });
});
