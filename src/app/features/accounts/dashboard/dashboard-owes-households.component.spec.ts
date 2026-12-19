import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { DashboardOwesHouseholdsComponent } from "./dashboard-owes-households.component";
import { concepts, emptySummary, household, person } from "./dashboard-fixtures";
import type { DashboardHousehold, DashboardPerson } from "./dashboard-model";
import { buildOwesMonth } from "./owes-month";

function setup(
    households: DashboardHousehold[],
    persons: DashboardPerson[] = [],
    options: { truncated?: boolean } = {},
) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const base = emptySummary();
    const view = buildOwesMonth(
        emptySummary({
            owes: {
                ...base.owes,
                households,
                householdsTruncated: options.truncated ?? false,
                persons,
                month: {
                    month: "2026-12",
                    cardsInCents: 0,
                    householdsInCents: households.reduce((sum, item) => sum + item.iOweInCents, 0),
                    totalInCents: 0,
                },
            },
        }),
    );
    const fixture = TestBed.createComponent(DashboardOwesHouseholdsComponent);
    fixture.componentRef.setInput("rows", view.households);
    fixture.componentRef.setInput("subtotal", view.householdsInCents);
    fixture.componentRef.setInput("truncated", view.householdsTruncated);
    fixture.componentRef.setInput("persons", view.persons);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: () => spacedText(el) };
}

const second = () =>
    household({
        groupId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0002",
        name: "Depa Condesa",
        iOweInCents: 20_000,
        members: [{ userId: "u-carla", name: "Carla", netInCents: -20_000 }],
        byConcept: concepts({ LOAN: { iOweInCents: 20_000, lineCount: 1 } }),
    });

describe("DashboardOwesHouseholdsComponent", () => {
    it("cada hogar es una fila con su importe y el subtotal es la suma de las filas", () => {
        const v = setup([household(), second()]);
        const rows = [...v.el.querySelectorAll("ul > li")].filter((li) =>
            li.querySelector("[data-testid='owes-household-amount']"),
        );
        expect(rows.map((row) => spacedText(row).split(" Ver ")[0])).toEqual([
            "Casa Roma $600.00",
            "Depa Condesa $200.00",
        ]);
        expect(query(v.el, "[data-testid='owes-households-subtotal']").textContent.trim()).toBe("$800.00");
        expect(query(v.el, "h3").textContent.trim()).toBe("Hogares");
    });

    it("cada hogar enlaza a /deudas con ?hogar= y un nombre accesible con el hogar", () => {
        const v = setup([household(), second()]);
        const links = [...v.el.querySelectorAll<HTMLAnchorElement>("[data-testid='house-debts-link']")];
        expect(links.map((a) => a.getAttribute("href"))).toEqual([
            `/deudas?hogar=${household().groupId}`,
            "/deudas?hogar=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0002",
        ]);
        expect(links[1].getAttribute("aria-label")).toBe("Ver deudas del hogar Depa Condesa");
        expect(links.every((a) => a.className.includes("min-h-11"))).toBe(true);
    });

    it("el desglose de cada hogar nace cerrado y lleva integrantes con su neto y conceptos con su texto accesible", () => {
        const v = setup([household(), second()]);
        const first = query(v.el, "ul > li");
        expect((query(first, "details") as HTMLDetailsElement).open).toBe(false);
        expect(spacedText(query(first, "summary"))).toBe("Ver desglose");
        const detail = spacedText(query(first, "details"));
        expect(detail).toContain("Beto le debes $600.00");
        expect(detail).toContain("Gasto del hogar $600.00");
        expect(query(first, ".sr-only").textContent.trim()).toBe("(3 movimientos)");
        expect(detail).not.toContain("Préstamo");
    });

    it("«Por persona (N)» lista las personas con su importe, «También te debe» y el enlace del contacto", () => {
        const dora = person({ id: "u-dora", name: "Dora", iOweInCents: 90_000, owedToMeInCents: 30_000 });
        const luis = person({ kind: "CONTACT", id: "c1", name: "Luis", iOweInCents: 0, owedToMeInCents: 0 });
        const v = setup([household()], [dora, luis]);
        const toggles = [...v.el.querySelectorAll("summary")].map((s) => spacedText(s));
        expect(toggles).toContain("Por persona (2)");
        const persons = query(v.el, "zx-dashboard-person-row");
        expect(spacedText(persons)).toContain("Dora $900.00");
        expect(spacedText(persons)).toContain("También te debe $300.00");
        expect(v.el.querySelectorAll("[data-testid='person-link']")).toHaveLength(1);
        expect(v.text()).toContain("Luis Contacto");
    });

    it("sin personas no hay detalle «Por persona»", () => {
        const v = setup([household()]);
        expect([...v.el.querySelectorAll("summary")].map((s) => spacedText(s)).join()).not.toContain("Por persona");
    });

    it("hogares truncados avisa «Se muestran los 20 hogares más antiguos.»", () => {
        expect(setup([household()], [], { truncated: true }).text()).toContain(
            "Se muestran los 20 hogares más antiguos.",
        );
        TestBed.resetTestingModule();
        expect(setup([household()]).text()).not.toContain("Se muestran los 20");
    });

    it("sin hogares ni personas: «No debes nada a otras personas» y ninguna lista", () => {
        const v = setup([]);
        expect(v.text()).toContain("No debes nada a otras personas");
        expect(v.el.querySelector("ul")).toBeNull();
    });

    it("un integrante sin nombre se ve «Ex integrante del hogar», sin ids ni correos", () => {
        const v = setup([household({ members: [{ userId: "id-secreto", name: null, netInCents: -60_000 }] })]);
        expect(v.text()).toContain("Ex integrante del hogar");
        expect(v.text()).not.toContain("id-secreto");
    });
});
