import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { concepts, emptySummary, fullSummary, household, person } from "./dashboard-fixtures";
import type { DashboardSummary } from "./dashboard-model";
import { DashboardPeopleComponent } from "./dashboard-people.component";

beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
});

function setup(summary: DashboardSummary) {
    const fixture = TestBed.createComponent(DashboardPeopleComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, text: () => spacedText(el) };
}

const owedWith = (patch: Partial<DashboardSummary["owed"]>) => {
    const base = emptySummary();
    return emptySummary({ owed: { ...base.owed, ...patch } });
};

const luis = (patch: Parameters<typeof person>[0] = {}) =>
    person({
        kind: "CONTACT",
        id: "a1000000-0000-4000-8000-000000000001",
        name: "Luis",
        iOweInCents: 0,
        owedToMeInCents: 30_000,
        dueNowInCents: 10_000,
        byConcept: concepts({ PERSONAL_DEBT: { owedToMeInCents: 30_000, lineCount: 3 } }),
        ...patch,
    });

describe("DashboardPeopleComponent: te deben", () => {
    it("el total y las dos cifras de Hogares y Deudas personales van en una sola línea de definición", () => {
        const v = setup(fullSummary());
        expect(query(v.el, "h2").textContent.trim()).toBe("Te deben");
        expect(query(v.el, "[data-testid='owed-total']").textContent.trim()).toBe("$900.00");
        expect(v.el.querySelectorAll("dl")).toHaveLength(1);
        const parts = [...v.el.querySelectorAll("dl > div")].map((item) => spacedText(item));
        expect(parts).toEqual(["Hogares $600.00", "Deudas personales $300.00"]);
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-owed-title");
    });

    it("las dos cifras se muestran también en cero", () => {
        const v = setup(emptySummary());
        const parts = [...v.el.querySelectorAll("dl > div")].map((item) => spacedText(item));
        expect(parts).toEqual(["Hogares $0.00", "Deudas personales $0.00"]);
    });

    it("sin nada que cobrar: una línea «Nadie te debe por ahora» sin altura mínima", () => {
        const v = setup(emptySummary());
        expect(v.text()).toContain("Nadie te debe por ahora");
        expect(v.el.querySelector("ul")).toBeNull();
        expect(v.el.querySelector("section")?.className).not.toContain("min-h");
    });

    it("una fila por hogar con su importe, enlace a deudas y un desglose plegado con integrantes y conceptos", () => {
        const v = setup(fullSummary());
        const row = query(v.el, "ul > li");
        expect(spacedText(row)).toContain("Depa Condesa $600.00");
        expect(query(row, "[data-testid='house-debts-link']").getAttribute("href")).toMatch(/^\/deudas\?hogar=/);
        expect(spacedText(query(row, "summary"))).toBe("Ver desglose");
        expect((query(row, "details") as HTMLDetailsElement).open).toBe(false);
        expect(spacedText(query(row, "details"))).toContain("Carla te debe $600.00");
        expect(spacedText(query(row, "details"))).toContain("Préstamo $600.00");
        expect(query(row, ".sr-only").textContent.trim()).toBe("(1 movimiento)");
    });

    it("un contacto lleva la insignia, su importe, el enlace «Ver detalle» y el desglose con «Exigible ya»", () => {
        const v = setup(owedWith({ persons: [luis()] }));
        const row = query(v.el, "ul > li");
        expect(spacedText(row)).toContain("Luis Contacto $300.00");
        const link = query(row, "[data-testid='person-link']");
        expect(link.getAttribute("href")).toBe("/personas/a1000000-0000-4000-8000-000000000001");
        expect(link.getAttribute("aria-label")).toBe("Ver a Luis");
        expect(link.className).toContain("min-h-11");
        const detail = spacedText(query(row, "details"));
        expect(detail).toContain("Deuda personal $300.00");
        expect(detail).toContain("(3 deudas)");
        expect(detail).toContain("Exigible ya $100.00");
    });

    it("un contacto sin importe exigible no muestra «Exigible ya» y un usuario no lleva el enlace de contacto", () => {
        const v = setup(owedWith({ persons: [luis({ dueNowInCents: null }), person({ owedToMeInCents: 10_000 })] }));
        expect(v.text()).not.toContain("Exigible ya");
        expect(v.el.querySelectorAll("[data-testid='person-link']")).toHaveLength(1);
    });

    it("una persona con deuda en ambos sentidos muestra solo lo que te debe", () => {
        const v = setup(
            owedWith({ persons: [person({ name: "Dora", iOweInCents: 90_000, owedToMeInCents: 30_000 })] }),
        );
        expect(v.text()).toContain("Dora $300.00");
        expect(v.text()).not.toContain("También te debe");
    });

    it("hogares truncados: «Se muestran los 20 hogares más antiguos.»", () => {
        const base = fullSummary();
        const v = setup({ ...base, owed: { ...base.owed, householdsTruncated: true } });
        expect(v.text()).toContain("Se muestran los 20 hogares más antiguos.");
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        expect(setup(base).text()).not.toContain("Se muestran los 20");
    });

    it("un nombre nulo se ve «Ex integrante del hogar», sin ids ni correos", () => {
        const v = setup(
            owedWith({
                households: [
                    household({
                        owedToMeInCents: 5_000,
                        members: [{ userId: "id-secreto-1", name: null, netInCents: 5_000 }],
                    }),
                ],
                persons: [person({ id: "id-secreto-2", name: null, owedToMeInCents: 5_000 })],
            }),
        );
        expect(v.text()).toContain("Ex integrante del hogar");
        expect(v.text()).not.toContain("id-secreto");
        expect(v.text()).not.toContain("@");
    });

    it("las filas entran con zx-item-in y el total resalta solo al cambiar", () => {
        const base = fullSummary();
        const v = setup(base);
        expect([...v.el.querySelectorAll("ul > li.zx-item-in")]).toHaveLength(2);
        const total = query(v.el, "[data-testid='owed-total']");
        expect(total.classList.contains("zx-value-flash")).toBe(false);
        v.fixture.componentRef.setInput("summary", { ...base, owed: { ...base.owed, totalInCents: 1 } });
        v.fixture.detectChanges();
        expect(total.classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("DashboardPeopleComponent: «Ver balances»", () => {
    it("enlaza a /balances aunque no haya nadie en la lista", () => {
        for (const summary of [fullSummary(), emptySummary()]) {
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({ providers: [provideRouter([])] });
            const v = setup(summary);
            const link = query(v.el, "[data-testid='balances-link']");
            expect(link.getAttribute("href")).toBe("/balances");
            expect(link.textContent.trim()).toBe("Ver balances");
            expect(link.classList.contains("min-h-11")).toBe(true);
        }
    });

    it("el título y el total usan la tipografía del diseño: editorial y mono en color primario", () => {
        const v = setup(fullSummary());
        expect(query(v.el, "h2").className).toContain("font-headline");
        expect(query(v.el, "[data-testid='owed-total']").className).toContain("text-primary");
    });
});
