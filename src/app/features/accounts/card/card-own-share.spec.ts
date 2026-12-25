import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { cycleView, totals } from "../cutoffs/cutoff-fixtures";
import { ownCycleShare, type CycleOwed } from "./card-own-share";
import { CardOwnShare } from "./card-own-share.service";

const owed = (current: number, closed: number, payable: number | null): CycleOwed => ({
    currentOwedInCents: current,
    closedOwedInCents: closed,
    closedPayableInCents: payable,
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
        const request = () => http.expectOne((r) => r.url === "/api/v1/cuentas/c1/ciclos");
        return { http, results, request };
    }

    it("pide el ciclo actual y luego el anterior, y toma lo ajeno de los cargos sin lo proyectado", () => {
        const { results, request } = setup();
        const current = request();
        expect(current.request.params.get("limit")).toBe("1");
        expect(current.request.params.has("cutOffDate")).toBe(false);
        current.flush(cycleView({ totals: totals({ owedFromChargesInCents: 500, owedFromProjectedInCents: 9_000 }) }));
        const closed = request();
        expect(closed.request.params.get("cutOffDate")).toBe("2026-11-15");
        closed.flush(cycleView({ totals: totals({ owedFromChargesInCents: 400, payableInCents: 300 }) }));
        expect(results).toEqual([owed(500, 400, 300)]);
    });

    it("sin ciclo anterior devuelve null sin segunda petición", () => {
        const { http, results, request } = setup();
        request().flush(cycleView({ previous: null }));
        http.expectNone((r) => r.url.endsWith("/ciclos"));
        expect(results).toEqual([null]);
    });

    it.each([0, 1])("un error en la petición %i devuelve null", (failing) => {
        const { results, request } = setup();
        for (let index = 0; index < failing; index++) {
            request().flush(cycleView());
        }
        request().flush({}, { status: 500, statusText: "err" });
        expect(results).toEqual([null]);
    });
});
