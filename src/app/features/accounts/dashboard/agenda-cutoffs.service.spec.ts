import { TestBed } from "@angular/core/testing";
import { ApiError } from "@app/core/api";
import { of, Subject, throwError } from "rxjs";
import { CutoffsApi } from "../cutoffs/cutoffs-api.service";
import { cycleView, totals } from "../cutoffs/cutoff-fixtures";
import { AgendaCutoffs } from "./agenda-cutoffs.service";

function setup(cycle: ReturnType<typeof vi.fn>) {
    TestBed.configureTestingModule({ providers: [AgendaCutoffs, { provide: CutoffsApi, useValue: { cycle } }] });
    return TestBed.inject(AgendaCutoffs);
}

const view = (cents: number, status: "CLOSED" | "CURRENT" | "FUTURE") =>
    cycleView({
        cycle: {
            cutOffDate: "2026-12-15",
            startDate: "2026-11-16",
            endDate: "2026-12-15",
            paymentDueDate: null,
            status,
        },
        totals: totals({ cycleTotalInCents: cents }),
    });

describe("AgendaCutoffs", () => {
    it("pide el ciclo vigente con una sola fila y guarda el total del ciclo; abierto es estimado y cerrado no", () => {
        const cycle = vi.fn((id: string) => of(view(id === "a" ? 150_000 : 90_000, id === "a" ? "CURRENT" : "CLOSED")));
        const service = setup(cycle);
        service.load(["a", "b"]);
        expect(cycle).toHaveBeenCalledWith("a", { page: 1, limit: 1 });
        expect(service.amounts().get("a")).toEqual({ amountInCents: 150_000, estimated: true });
        expect(service.amounts().get("b")).toEqual({ amountInCents: 90_000, estimated: false });
    });

    it("el ciclo actual llega con los campos del estado en null y el importe sigue siendo el total del ciclo", () => {
        const current = view(150_000, "CURRENT");
        expect(current.totals).toMatchObject({
            statementBalanceInCents: null,
            statementPaidInCents: null,
            payableInCents: null,
        });
        const service = setup(vi.fn(() => of(current)));
        service.load(["a"]);
        expect(service.amounts().get("a")).toEqual({ amountInCents: 150_000, estimated: true });
    });

    it("un fallo parcial deja sin importe solo esa tarjeta", () => {
        const cycle = vi.fn((id: string) =>
            id === "a" ? throwError(() => new ApiError(0, "network_error", "sin red")) : of(view(5_000, "CURRENT")),
        );
        const service = setup(cycle);
        service.load(["a", "b"]);
        expect(service.amounts().has("a")).toBe(false);
        expect(service.amounts().get("b")?.amountInCents).toBe(5_000);
    });

    it("sin tarjetas no pide nada y vacía los importes anteriores", () => {
        const cycle = vi.fn(() => of(view(1_000, "CURRENT")));
        const service = setup(cycle);
        service.load(["a"]);
        service.load([]);
        expect(cycle).toHaveBeenCalledTimes(1);
        expect(service.amounts().size).toBe(0);
    });

    it("una carga nueva descarta la respuesta de la anterior que llega tarde", () => {
        const late = new Subject<ReturnType<typeof view>>();
        const cycle = vi.fn((id: string) => (id === "slow" ? late : of(view(7_000, "CURRENT"))));
        const service = setup(cycle);
        service.load(["slow"]);
        service.load(["fast"]);
        late.next(view(1, "CURRENT"));
        late.complete();
        expect([...service.amounts().keys()]).toEqual(["fast"]);
    });
});
