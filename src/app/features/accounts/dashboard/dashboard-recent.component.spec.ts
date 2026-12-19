import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import type { GlobalMovement } from "../movements/movement-model";
import { emptySummary, globalMovement } from "./dashboard-fixtures";
import { DashboardRecentComponent } from "./dashboard-recent.component";

function setup(movements: GlobalMovement[], canWrite = true) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(DashboardRecentComponent);
    fixture.componentRef.setInput("movements", movements);
    fixture.componentRef.setInput("totals", {
        ...emptySummary().monthMovements,
        incomeInCents: 500_000,
        expenseInCents: 125_000,
        netInCents: 375_000,
        incomeCount: 1,
        expenseCount: 2,
    });
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, rows: () => [...el.querySelectorAll("zx-movement-row")] };
}

describe("DashboardRecentComponent", () => {
    it("muestra los 5 más recientes en filas compactas y los otros 5 en «Ver 5 más», sin perder ninguno", () => {
        const movements = Array.from({ length: 10 }, (_, index) =>
            globalMovement({ id: `m${String(index)}`, description: `Mov ${String(index)}` }),
        );
        const v = setup(movements);
        const visible = [...v.el.querySelectorAll("[data-testid='recent-list'] > zx-movement-row")];
        const rest = [...v.el.querySelectorAll("[data-testid='recent-rest'] > zx-movement-row")];
        expect(visible).toHaveLength(5);
        expect(rest).toHaveLength(5);
        expect(spacedText(visible[0])).toContain("Mov 0");
        expect(spacedText(rest[4])).toContain("Mov 9");
        expect(spacedText(query(v.el, "zx-disclosure summary"))).toBe("Ver 5 más");
        expect((query(v.el, "zx-disclosure details") as HTMLDetailsElement).open).toBe(false);
        expect(visible.every((row) => row.classList.contains("py-gutter-xs"))).toBe(true);
        expect(visible.every((row) => !row.classList.contains("py-gutter-md"))).toBe(true);
    });

    it("con 5 movimientos o menos no hay «Ver N más»", () => {
        const v = setup([globalMovement({ id: "a" }), globalMovement({ id: "b" })]);
        expect(v.el.querySelector("zx-disclosure")).toBeNull();
    });

    it("los totales del mes van en una tira compacta, con las cuatro cifras y sus conteos", () => {
        const v = setup([globalMovement()]);
        const tiles = [...v.el.querySelectorAll("zx-movement-totals [data-testid^='total-']")];
        expect(tiles).toHaveLength(4);
        expect(tiles.every((tile) => tile.className.includes("py-gutter-xs"))).toBe(true);
        expect(spacedText(tiles[0])).toContain("$5,000.00");
        expect(spacedText(tiles[0])).toContain("1 movimiento");
    });

    it("lista diez movimientos de los tres tipos con filas globales", () => {
        const movements = Array.from({ length: 10 }, (_, index) =>
            globalMovement({
                id: `m${String(index)}`,
                type: (["INCOME", "EXPENSE", "TRANSFER"] as const)[index % 3],
                destinationAccountId: index % 3 === 2 ? "otra" : null,
                destinationAccountName: index % 3 === 2 ? "Ahorro" : null,
            }),
        );
        const v = setup(movements);
        expect(v.rows()).toHaveLength(10);
        expect(query(v.el, "h2").textContent.trim()).toBe("Movimientos recientes");
        expect(query(v.el, "ul").getAttribute("aria-label")).toBe("Lista de movimientos");
    });

    it("una transferencia se ve una vez con «Origen → Destino» y su texto accesible", () => {
        const v = setup([
            globalMovement({
                type: "TRANSFER",
                accountName: "Nómina BBVA",
                destinationAccountId: "x",
                destinationAccountName: "Ahorro",
                description: "",
                amountInCents: 50_000,
            }),
        ]);
        expect(spacedText(v.rows()[0])).toContain("Nómina BBVA → Ahorro");
        expect(v.rows()[0].querySelector(".sr-only")?.textContent.trim()).toBe(
            "Transferencia de $500.00 de Nómina BBVA a Ahorro",
        );
    });

    it("muestra los totales del mes con sus etiquetas «del mes»", () => {
        const v = setup([globalMovement()]);
        const totals = spacedText(query(v.el, "zx-movement-totals"));
        expect(totals).toContain("Ingresos del mes");
        expect(totals).toContain("Egresos del mes");
        expect(totals).toContain("Balance del mes");
        expect(totals).toContain("Transferencias");
        expect(query(v.el, "zx-movement-totals section").getAttribute("aria-label")).toBe("Totales del mes");
    });

    it("ofrece «Ver todos los movimientos» hacia /movimientos", () => {
        const v = setup([globalMovement()]);
        const link = [...v.el.querySelectorAll("a")].find((a) => a.textContent.trim() === "Ver todos los movimientos");
        expect(link?.getAttribute("href")).toBe("/movimientos");
    });

    it("vacío con escritura: «Aún no tienes movimientos» y «Registrar movimiento» con origen=inicio", () => {
        const v = setup([], true);
        expect(query(v.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no tienes movimientos");
        const action = query(v.el, "zx-empty-state a");
        expect(action.textContent.trim()).toBe("Registrar movimiento");
        expect(action.getAttribute("href")).toBe("/movimientos/nuevo?origen=inicio");
    });

    it("vacío de un lector: sin acción de registro", () => {
        const v = setup([], false);
        expect(v.el.querySelector("zx-empty-state a")).toBeNull();
        expect(v.el.textContent).toContain("Cuando haya movimientos, aparecerán aquí.");
    });
});
