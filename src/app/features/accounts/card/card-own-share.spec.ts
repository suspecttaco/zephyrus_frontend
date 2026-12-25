import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { cycleView, totals } from "../cutoffs/cutoff-fixtures";
import { ownCycleShare, type CycleOwed } from "./card-own-share";
import { CardOwnShare } from "./card-own-share.service";

const owed = (current: number, closed: number, payable: number | null, next = 0): CycleOwed => ({
    currentOwedInCents: current,
    closedOwedInCents: closed,
    closedPayableInCents: payable,
    nextOwedInCents: next,
});

describe("ownCycleShare", () => {
    it.each([
        ["solo ajeno del ciclo actual", 200_000, owed(50_000, 0, 0), 150_000],
        ["actual y cerrado sin pagar", 300_000, owed(50_000, 40_000, 100_000), 210_000],
        ["lo ajeno del cerrado topa en lo que queda por pagar", 300_000, owed(50_000, 40_000, 10_000), 240_000],
        ["estado cerrado pagado", 300_000, owed(50_000, 40_000, 0), 250_000],
        ["por pagar nulo cuenta como cero", 300_000, owed(50_000, 40_000, null), 250_000],
        ["nunca baja de cero", 30_000, owed(50_000, 0, 0), 0],
        ["saldo a favor", -10_000, owed(50_000, 0, 0), 0],
        ["ajeno solo en el ciclo siguiente", 200_000, owed(0, 0, 0, 25_000), 175_000],
        ["ajeno en los tres ciclos, el siguiente sin tope", 300_000, owed(50_000, 40_000, 10_000, 25_000), 215_000],
    ])("%s", (_case, balance, value, expected) => {
        expect(ownCycleShare(balance, value)).toBe(expected);
    });

    it("sin nada ajeno en el ciclo no hay cifra", () => {
        expect(ownCycleShare(300_000, owed(0, 0, 100_000))).toBeNull();
        expect(ownCycleShare(300_000, owed(0, 40_000, 0))).toBeNull();
    });
});

describe("CardOwnShare", () => {
    function setup() {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
        });
        const http = TestBed.inject(HttpTestingController);
        const results: (CycleOwed | null)[] = [];
        TestBed.inject(CardOwnShare)
            .load("c1")
            .subscribe((value) => results.push(value));
        const request = (cutOffDate: string | null = null) =>
            http.expectOne((r) => r.url === "/api/v1/cuentas/c1/ciclos" && r.params.get("cutOffDate") === cutOffDate);
        return { http, results, request };
    }

    const PREVIOUS = "2026-11-15";
    const NEXT = "2027-01-15";

    it("pide el ciclo actual, el anterior y el siguiente, y toma lo ajeno de los cargos sin lo proyectado", () => {
        const { results, request } = setup();
        const current = request();
        expect(current.request.params.get("limit")).toBe("1");
        current.flush(cycleView({ totals: totals({ owedFromChargesInCents: 500, owedFromProjectedInCents: 9_000 }) }));
        const closed = request(PREVIOUS);
        const next = request(NEXT);
        expect(next.request.params.get("limit")).toBe("1");
        closed.flush(cycleView({ totals: totals({ owedFromChargesInCents: 400, payableInCents: 300 }) }));
        next.flush(cycleView({ totals: totals({ owedFromChargesInCents: 200, owedFromProjectedInCents: 7_000 }) }));
        expect(results).toEqual([owed(500, 400, 300, 200)]);
    });

    it.each([{ previous: null }, { next: null }])("con %o devuelve null sin más peticiones", (patch) => {
        const { http, results, request } = setup();
        request().flush(cycleView(patch));
        http.expectNone((r) => r.url.endsWith("/ciclos"));
        expect(results).toEqual([null]);
    });

    it.each(["actual", "anterior", "siguiente"])("un error en el ciclo %s devuelve null", (failing) => {
        const { results, request } = setup();
        const fail = { status: 500, statusText: "err" };
        if (failing === "actual") {
            request().flush({}, fail);
        } else {
            request().flush(cycleView());
            const closed = request(PREVIOUS);
            const next = request(NEXT);
            if (failing === "anterior") {
                closed.flush({}, fail);
            } else {
                closed.flush(cycleView());
                next.flush({}, fail);
            }
        }
        expect(results).toEqual([null]);
    });
});
