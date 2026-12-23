import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { MemberDirectory } from "@app/core/groups";
import { ANA_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { NOW, TIME_ZONE } from "@app/shared";
import { query } from "@app/testing/dom";
import type { DomainEvent } from "./activity-api.service";
import { DEBT_AGGREGATE, event } from "./activity-fixtures";
import { ActivityRowComponent } from "./activity-row.component";

@Component({ imports: [ActivityRowComponent], template: `<zx-activity-row [event]="item()" />` })
class HostComponent {
    readonly item = signal<DomainEvent>(event());
}

async function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "", component: HostComponent }]),
            {
                provide: MemberDirectory,
                useValue: {
                    knownName: (id: string) => (id === LUIS_ID ? "Luis Pérez" : null),
                    nameOf: (id: string) => (id === LUIS_ID ? "Luis Pérez" : "Miembro ·a1b2"),
                },
            },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const host = await harness.navigateByUrl("/", HostComponent);
    TestBed.tick();
    harness.fixture.detectChanges();
    const root = harness.fixture.nativeElement as HTMLElement;
    const update = (value: DomainEvent) => {
        host.item.set(value);
        TestBed.tick();
        harness.fixture.detectChanges();
    };
    return { root, update };
}

describe("ActivityRowComponent", () => {
    it("muestra el avatar de quien actuó, la frase, la fecha y hora y el enlace al gasto", async () => {
        const { root } = await setup();
        expect(root.querySelector("zx-avatar")).not.toBeNull();
        const link = query(root, "[data-testid='activity-link']");
        expect(link.textContent.trim()).toBe("Luis Pérez registró un gasto de $599.00.");
        expect(link.getAttribute("href")).toBe(`/gastos-grupo/${event().aggregateId}`);
        expect(link.getAttribute("aria-label")).toBe("Ver detalle: Luis Pérez registró un gasto de $599.00.");
        expect(query(root, "[data-testid='activity-stamp']").textContent.trim()).toBe("5 dic 2026 · 14:20");
    });

    it("un evento sin destino se muestra sin enlace y un actor desconocido con avatar neutro", async () => {
        const { root, update } = await setup();
        update(event({ type: "expense.deleted", actorId: ANA_ID }));
        expect(root.querySelector("a")).toBeNull();
        expect(root.textContent).toContain("Miembro ·a1b2 eliminó un gasto.");
        const avatar = query(root, "zx-avatar");
        expect(avatar.textContent.trim()).toBe("A1");
        expect(avatar.classList.contains("bg-surface-container")).toBe(true);
        expect(avatar.classList.contains("border-outline-variant")).toBe(true);
        update(
            event({
                type: "household_debt.collected",
                aggregateId: DEBT_AGGREGATE,
                payload: { amountInCents: 20_000 },
            }),
        );
        expect(query(root, "a").getAttribute("href")).toBe(`/deudas/${DEBT_AGGREGATE}`);
        expect(root.textContent).toContain("Luis Pérez registró un cobro de $200.00 de una deuda del hogar.");
    });

    it.each([
        ["loan.registered", "loan", "/prestamos"],
        ["investment.created", "investment", "/inversiones"],
        ["shopping_list.created", "shopping_list", "/listas"],
    ] as const)("un evento %s enlaza «Ver detalle» a %s", async (type, aggregate, base) => {
        const { root, update } = await setup();
        const aggregateId = "77777777-7777-4777-8777-777777777799";
        update(event({ type, aggregate, aggregateId, payload: {} }));
        const link = query(root, "[data-testid='activity-link']");
        expect(link.getAttribute("href")).toBe(`${base}/${aggregateId}`);
        expect(link.getAttribute("aria-label")).toMatch(/^Ver detalle: /);
    });

    it("la compra de un artículo muestra el monto en la fila", async () => {
        const { root, update } = await setup();
        update(
            event({
                type: "shopping_list.item_purchased",
                aggregate: "shopping_list",
                payload: { listId: "x", itemId: "y", priceInCents: 4550 },
            }),
        );
        expect(query(root, "[data-testid='activity-link']").textContent.trim()).toBe(
            "Luis Pérez marcó un artículo como comprado por $45.50.",
        );
    });
});
