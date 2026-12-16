import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { concepts, emptySummary, fullSummary, household, person } from "./dashboard-fixtures";
import type { DashboardSummary, Direction } from "./dashboard-model";
import { DashboardPeopleComponent } from "./dashboard-people.component";

beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
});

function setup(summary: DashboardSummary, direction: Direction) {
    const fixture = TestBed.createComponent(DashboardPeopleComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.componentRef.setInput("direction", direction);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: () => spacedText(el) };
}

const owesWith = (patch: Partial<DashboardSummary["owes"]>) => {
    const base = emptySummary();
    return emptySummary({ owes: { ...base.owes, ...patch } });
};

const owedWith = (patch: Partial<DashboardSummary["owed"]>) => {
    const base = emptySummary();
    return emptySummary({ owed: { ...base.owed, ...patch } });
};

describe("DashboardPeopleComponent: lo que debes", () => {
    it("lista dos hogares con importe, integrantes con su neto y conceptos", () => {
        const second = household({
            groupId: "g2",
            name: "Depa Condesa",
            iOweInCents: 20_000,
            members: [{ userId: "u-carla", name: "Carla", netInCents: -20_000 }],
            byConcept: concepts({ LOAN: { iOweInCents: 20_000, lineCount: 1 } }),
        });
        const v = setup(owesWith({ households: [household(), second] }), "owes");
        expect(query(v.el, "h2").textContent.trim()).toBe("Lo que debes");
        const houses = [...v.el.querySelectorAll("ul[role='list'] ul[role='list']")].length;
        expect(houses).toBeGreaterThan(0);
        const text = v.text();
        expect(text).toContain("Casa Roma $600.00");
        expect(text).toContain("Beto le debes $600.00");
        expect(text).toContain("Gasto del hogar $600.00");
        expect(text).toContain("Depa Condesa $200.00");
        expect(text).toContain("Carla le debes $200.00");
        expect(text).toContain("Préstamo $200.00");
        expect(text.indexOf("Casa Roma")).toBeLessThan(text.indexOf("Depa Condesa"));
    });

    it("el texto accesible de cada concepto trae «N movimientos»", () => {
        const v = setup(owesWith({ households: [household()] }), "owes");
        expect(v.el.querySelector(".sr-only")?.textContent.trim()).toBe("(3 movimientos)");
    });

    it("omite los conceptos con importe 0", () => {
        const v = setup(owesWith({ households: [household()] }), "owes");
        expect(v.text()).not.toContain("Préstamo");
        expect(v.text()).not.toContain("Liquidación");
        expect(v.text()).not.toContain("Deuda personal");
    });

    it("una persona que también te debe agrega «También te debe» sin compensar", () => {
        const both = person({
            id: "u-both",
            name: "Dora",
            iOweInCents: 90_000,
            owedToMeInCents: 30_000,
            netInCents: -60_000,
        });
        const v = setup(owesWith({ persons: [both] }), "owes");
        expect(v.text()).toContain("Dora $900.00");
        expect(v.text()).toContain("También te debe $300.00");
    });

    it("sin deuda inversa no aparece «También te debe»", () => {
        const v = setup(owesWith({ persons: [person()] }), "owes");
        expect(v.text()).not.toContain("También te debe");
    });

    it("un contacto lleva la insignia «Contacto» y un usuario no", () => {
        const v = setup(
            owesWith({
                persons: [person({ kind: "CONTACT", id: "c1", name: "Luis" }), person({ id: "u9", name: "Ana" })],
            }),
            "owes",
        );
        const rows = [...v.el.querySelectorAll("ul[role='list'] > li")];
        expect(rows[0].textContent).toContain("Contacto");
        expect(rows[1].textContent).not.toContain("Contacto");
    });

    it("un usuario con nombre nulo se ve «Ex integrante del hogar», sin ids ni correos", () => {
        const v = setup(
            owesWith({
                households: [household({ members: [{ userId: "id-secreto-1", name: null, netInCents: -60_000 }] })],
                persons: [person({ id: "id-secreto-2", name: null })],
            }),
            "owes",
        );
        expect(v.text()).toContain("Ex integrante del hogar");
        expect(v.text()).not.toContain("id-secreto");
        expect(v.text()).not.toContain("@");
    });

    it("la nota «no se suma otra vez» sale solo con personas y solo en «owes»", () => {
        const withPersons = setup(owesWith({ persons: [person()] }), "owes");
        expect(withPersons.text()).toContain(
            "Este desglose reparte lo que debes en hogares por persona; no se suma otra vez.",
        );
        TestBed.resetTestingModule();
        const owed = setup(owedWith({ persons: [person({ iOweInCents: 0, owedToMeInCents: 100 })] }), "owed");
        expect(owed.text()).not.toContain("no se suma otra vez");
    });

    it("hogares truncados: «Se muestran los 20 hogares más antiguos.»", () => {
        const v = setup(owesWith({ households: [household()], householdsTruncated: true }), "owes");
        expect(v.text()).toContain("Se muestran los 20 hogares más antiguos.");
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const normal = setup(owesWith({ households: [household()] }), "owes");
        expect(normal.text()).not.toContain("Se muestran los 20");
    });

    it("sin deudas: «No debes nada a otras personas»", () => {
        const v = setup(emptySummary(), "owes");
        expect(v.text()).toContain("No debes nada a otras personas");
        expect(v.el.querySelector("ul")).toBeNull();
    });
});

describe("DashboardPeopleComponent: te deben", () => {
    it("muestra el total y el desglose Hogares / Deudas personales", () => {
        const v = setup(fullSummary(), "owed");
        expect(query(v.el, "h2").textContent.trim()).toBe("Te deben");
        expect(query(v.el, "[data-testid='owed-total']").textContent.trim()).toBe("$900.00");
        const parts = [...v.el.querySelectorAll("dl > div")].map((item) => spacedText(item));
        expect(parts).toEqual(["Hogares $600.00", "Deudas personales $300.00"]);
    });

    it("lista contactos con deuda personal, «Exigible ya» y préstamo de hogar", () => {
        const luis = person({
            kind: "CONTACT",
            id: "c-luis",
            name: "Luis",
            iOweInCents: 0,
            owedToMeInCents: 30_000,
            dueNowInCents: 10_000,
            byConcept: concepts({ PERSONAL_DEBT: { owedToMeInCents: 30_000, lineCount: 3 } }),
        });
        const maria = person({ kind: "CONTACT", id: "c-maria", name: "María", iOweInCents: 0, owedToMeInCents: 5_000 });
        const joel = person({ kind: "CONTACT", id: "c-joel", name: "Joel", iOweInCents: 0, owedToMeInCents: 7_000 });
        const v = setup(
            owedWith({
                totalInCents: 42_000,
                persons: [luis, maria, joel],
                households: [fullSummary().owed.households[0]],
            }),
            "owed",
        );
        const text = v.text();
        expect(text).toContain("Luis Contacto $300.00");
        expect(text).toContain("Deuda personal $300.00");
        expect(text).toContain("Exigible ya $100.00");
        expect(text).toContain("(3 deudas)");
        expect(text).toContain("María");
        expect(text).toContain("Joel");
        expect(text).toContain("Depa Condesa $600.00");
        expect(text).toContain("Carla te debe $600.00");
        expect(text).toContain("Préstamo $600.00");
    });

    it("un contacto sin importe exigible no muestra «Exigible ya»", () => {
        const v = setup(
            owedWith({
                persons: [person({ kind: "CONTACT", iOweInCents: 0, owedToMeInCents: 100, dueNowInCents: null })],
            }),
            "owed",
        );
        expect(v.text()).not.toContain("Exigible ya");
    });

    it("una persona con deuda en ambos sentidos muestra lo que te debe en «owed»", () => {
        const both = person({ name: "Dora", iOweInCents: 90_000, owedToMeInCents: 30_000 });
        const v = setup(owedWith({ persons: [both] }), "owed");
        expect(v.text()).toContain("Dora $300.00");
        expect(v.text()).not.toContain("También te debe");
    });

    it("sin nada que cobrar: «Nadie te debe por ahora»", () => {
        const v = setup(emptySummary(), "owed");
        expect(v.text()).toContain("Nadie te debe por ahora");
    });
});

describe("DashboardPeopleComponent: enlace a deudas del hogar", () => {
    const second = () =>
        household({ groupId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0002", name: "Depa Condesa", iOweInCents: 20_000 });

    it.each(["owes", "owed"] as const)(
        "cada hogar de «%s» enlaza a /deudas con ?hogar= y un nombre accesible con el hogar",
        (direction) => {
            const base = emptySummary();
            const summary =
                direction === "owes"
                    ? emptySummary({ owes: { ...base.owes, households: [household(), second()] } })
                    : emptySummary({ owed: { ...base.owed, households: [household(), second()] } });
            const v = setup(summary, direction);
            const links = [...v.el.querySelectorAll<HTMLAnchorElement>("[data-testid='house-debts-link']")];
            expect(links.map((a) => a.getAttribute("href"))).toEqual([
                `/deudas?hogar=${household().groupId}`,
                "/deudas?hogar=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0002",
            ]);
            expect(links.map((a) => a.getAttribute("aria-label"))).toEqual([
                `Ver deudas del hogar ${household().name}`,
                "Ver deudas del hogar Depa Condesa",
            ]);
        },
    );

    it("el enlace no pide nada al servidor al pintarse", () => {
        const v = setup(owesWith({ households: [household()] }), "owes");
        expect(v.el.querySelectorAll("[data-testid='house-debts-link']")).toHaveLength(1);
    });
});

describe("DashboardPeopleComponent: enlace a la persona registrada", () => {
    const contact = () =>
        person({
            kind: "CONTACT",
            id: "a1000000-0000-4000-8000-000000000001",
            name: "Sofía",
            owedToMeInCents: 50_000,
            iOweInCents: 0,
            netInCents: 50_000,
            dueNowInCents: 50_000,
        });

    it("una persona CONTACT enlaza a /personas/{id} con nombre accesible y sin pedir nada", () => {
        const v = setup(owedWith({ persons: [contact()] }), "owed");
        const link = v.el.querySelector<HTMLAnchorElement>("[data-testid='person-link']");
        expect(link?.getAttribute("href")).toBe("/personas/a1000000-0000-4000-8000-000000000001");
        expect(link?.getAttribute("aria-label")).toBe("Ver a Sofía");
        expect(link?.textContent.trim()).toBe("Ver detalle");
    });

    it("un miembro del hogar (USER) no lleva ese enlace", () => {
        const v = setup(owedWith({ persons: [person({ owedToMeInCents: 10_000 })] }), "owed");
        expect(v.el.querySelector("[data-testid='person-link']")).toBeNull();
    });
});
