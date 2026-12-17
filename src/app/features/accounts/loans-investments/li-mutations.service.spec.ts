import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { InvestmentsApi } from "./investments-api.service";
import { InvestmentMutations } from "./investments-mutations.service";
import { LoansApi } from "./loans-api.service";
import { LoanMutations } from "./loans-mutations.service";
import { INVESTMENT_ID, investment, LOAN_ID, loan } from "./loans-investments-fixtures";
import { ANA_ID } from "@app/core/groups/group-fixtures";

const LOANS = "/api/v1/prestamos";
const INVESTMENTS = "/api/v1/inversiones";

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return {
        loans: TestBed.inject(LoanMutations),
        investments: TestBed.inject(InvestmentMutations),
        http: TestBed.inject(HttpTestingController),
    };
}

const failure = (code: string, details?: unknown[]) => ({
    error: { code, message: "backend text in english", ...(details ? { details } : {}) },
});

function noKey(request: TestRequest): void {
    expect(request.request.headers.has("Idempotency-Key")).toBe(false);
}

afterEach(() => {
    TestBed.resetTestingModule();
});

const LOAN_BODY = {
    groupId: GROUP_ID,
    lenderId: ANA_ID,
    borrowerId: LUIS_ID,
    amountInCents: 5000,
    description: "Cena",
};

describe("LoanMutations (R4, R6, R7, R14)", () => {
    it("crear: POST /prestamos con el cuerpo exacto y sin Idempotency-Key", async () => {
        const { loans, http } = setup();
        const pending = loans.create(LOAN_BODY);
        const request = http.expectOne(LOANS);
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual(LOAN_BODY);
        noKey(request);
        request.flush(loan(), { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "ok", value: loan() });
    });

    it("abonar: POST /prestamos/{id}/abonos con { amountInCents } y sin clave", async () => {
        const { loans, http } = setup();
        const pending = loans.pay(LOAN_ID, 1000);
        const request = http.expectOne(`${LOANS}/${LOAN_ID}/abonos`);
        expect(request.request.body).toEqual({ amountInCents: 1000 });
        noKey(request);
        const result = { id: "p", remainingInCents: 0, loanStatus: "PAID" };
        request.flush(result, { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "ok", value: result });
    });

    it("liquidar: POST /prestamos/{id}/liquidar con cuerpo {} y sin clave", async () => {
        const { loans, http } = setup();
        const pending = loans.liquidate(LOAN_ID);
        const request = http.expectOne(`${LOANS}/${LOAN_ID}/liquidar`);
        expect(request.request.body).toEqual({});
        noKey(request);
        request.flush(loan({ status: "PAID" }));
        expect((await pending).kind).toBe("ok");
    });

    it.each([
        ["crear", (m: LoanMutations) => m.create(LOAN_BODY), LOANS],
        ["abonar", (m: LoanMutations) => m.pay(LOAN_ID, 100), `${LOANS}/${LOAN_ID}/abonos`],
        ["liquidar", (m: LoanMutations) => m.liquidate(LOAN_ID), `${LOANS}/${LOAN_ID}/liquidar`],
    ])("%s: un doble disparo con el primero en vuelo envía una sola petición", async (_name, run, url) => {
        const { loans, http } = setup();
        const first = run(loans);
        const second = run(loans);
        http.expectOne(url).flush(loan());
        expect(await first).toBe(await second);
        http.verify();
    });

    it.each([
        [400, "invalid_request", [{ field: "amountInCents", message: "Must be at least 1 value." }], "validation"],
        [400, "invalid_request", undefined, "unknown"],
        [403, "forbidden", undefined, "forbidden"],
        [404, "not_found", undefined, "unknown"],
        [409, "conflict", undefined, "conflict"],
        [422, "unprocessable_entity", undefined, "unprocessable"],
        [429, "too_many_requests", undefined, "throttled"],
        [500, "internal_server_error", undefined, "unknown"],
        [503, "service_unavailable", undefined, "unknown"],
    ])("clasifica %i %s como %s", async (status, code, details, kind) => {
        const { loans, http } = setup();
        const pending = loans.pay(LOAN_ID, 100);
        http.expectOne(`${LOANS}/${LOAN_ID}/abonos`).flush(failure(code, details), { status, statusText: "e" });
        expect((await pending).kind).toBe(kind);
    });

    it("un fallo de red es desconocido y no se reenvía solo", async () => {
        const { loans, http } = setup();
        const pending = loans.create(LOAN_BODY);
        http.expectOne(LOANS).error(new ProgressEvent("error"));
        expect((await pending).kind).toBe("unknown");
        http.verify();
    });

    it("tras un fallo, el segundo envío manual es un POST nuevo", async () => {
        const { loans, http } = setup();
        const first = loans.pay(LOAN_ID, 100);
        http.expectOne(`${LOANS}/${LOAN_ID}/abonos`).flush(failure("internal_server_error"), {
            status: 500,
            statusText: "e",
        });
        await first;
        const second = loans.pay(LOAN_ID, 100);
        http.expectOne(`${LOANS}/${LOAN_ID}/abonos`).flush({});
        await second;
    });
});

describe("InvestmentMutations (R9, R11, R12, R14)", () => {
    it("crear con y sin tasa: cuerpo exacto y sin clave", async () => {
        const { investments, http } = setup();
        const body = { groupId: GROUP_ID, name: "Fondo", expectedReturn: 10.5 };
        const pending = investments.create(body);
        const request = http.expectOne(INVESTMENTS);
        expect(request.request.body).toEqual(body);
        noKey(request);
        request.flush(investment(), { status: 201, statusText: "Created" });
        expect((await pending).kind).toBe("ok");
    });

    it("aportar: cuerpo exacto, sin clave y el resultado trae el total nuevo", async () => {
        const { investments, http } = setup();
        const pending = investments.contribute(INVESTMENT_ID, { accountId: "a1", amountInCents: 600 });
        const request = http.expectOne(`${INVESTMENTS}/${INVESTMENT_ID}/aportes`);
        expect(request.request.body).toEqual({ accountId: "a1", amountInCents: 600 });
        noKey(request);
        request.flush({ id: "x", investedInCents: 600 }, { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "ok", value: { id: "x", investedInCents: 600 } });
    });

    it("rendimiento: cuerpo con signo, sin clave", async () => {
        const { investments, http } = setup();
        const pending = investments.registerReturn(INVESTMENT_ID, { amountInCents: -2000 });
        const request = http.expectOne(`${INVESTMENTS}/${INVESTMENT_ID}/rendimientos`);
        expect(request.request.body).toEqual({ amountInCents: -2000 });
        noKey(request);
        request.flush({ totalReturnInCents: -2000 }, { status: 201, statusText: "Created" });
        expect((await pending).kind).toBe("ok");
    });

    it.each([
        ["crear", (m: InvestmentMutations) => m.create({ groupId: GROUP_ID, name: "x" }), INVESTMENTS],
        [
            "aportar",
            (m: InvestmentMutations) => m.contribute(INVESTMENT_ID, { accountId: "a", amountInCents: 1 }),
            `${INVESTMENTS}/${INVESTMENT_ID}/aportes`,
        ],
        [
            "rendimiento",
            (m: InvestmentMutations) => m.registerReturn(INVESTMENT_ID, { amountInCents: 1 }),
            `${INVESTMENTS}/${INVESTMENT_ID}/rendimientos`,
        ],
    ])("%s: un doble disparo envía una sola petición", async (_name, run, url) => {
        const { investments, http } = setup();
        const first = run(investments);
        const second = run(investments);
        http.expectOne(url).flush({});
        expect(await first).toBe(await second);
        http.verify();
    });

    it.each([
        ["insufficient_funds", 70_000],
        ["credit_limit_exceeded", 40_000],
    ])(
        "409 %s se clasifica como fondos con el disponible, antes que el conflicto genérico",
        async (code, available) => {
            const { investments, http } = setup();
            const pending = investments.contribute(INVESTMENT_ID, { accountId: "a", amountInCents: 1 });
            http.expectOne(`${INVESTMENTS}/${INVESTMENT_ID}/aportes`).flush(
                failure(code, [{ field: "amountInCents", message: "m", availableInCents: available }]),
                {
                    status: 409,
                    statusText: "Conflict",
                },
            );
            const outcome = await pending;
            expect(outcome.kind).toBe("funds");
            expect(outcome.kind === "funds" && outcome.error.details[0]?.availableInCents).toBe(available);
        },
    );

    it("422 y 403 de un aporte se distinguen", async () => {
        const { investments, http } = setup();
        const a = investments.contribute(INVESTMENT_ID, { accountId: "a", amountInCents: 1 });
        http.expectOne(`${INVESTMENTS}/${INVESTMENT_ID}/aportes`).flush(failure("unprocessable_entity"), {
            status: 422,
            statusText: "e",
        });
        expect((await a).kind).toBe("unprocessable");
        const b = investments.contribute(INVESTMENT_ID, { accountId: "a", amountInCents: 1 });
        http.expectOne(`${INVESTMENTS}/${INVESTMENT_ID}/aportes`).flush(failure("forbidden"), {
            status: 403,
            statusText: "e",
        });
        expect((await b).kind).toBe("forbidden");
    });

    it("5xx es desconocido y no se reenvía", async () => {
        const { investments, http } = setup();
        const pending = investments.registerReturn(INVESTMENT_ID, { amountInCents: 1 });
        http.expectOne(`${INVESTMENTS}/${INVESTMENT_ID}/rendimientos`).flush(failure("internal_server_error"), {
            status: 500,
            statusText: "e",
        });
        expect((await pending).kind).toBe("unknown");
        http.verify();
    });
});

describe("APIs de lectura (R3, R8, R10)", () => {
    it("la lista de préstamos pide order=desc, limit=20 y filtros solo si existen", () => {
        const { http } = setup();
        const api = TestBed.inject(LoansApi);
        api.list(GROUP_ID, { page: 2, status: "ACTIVE", lenderId: ANA_ID }).subscribe();
        const request = http.expectOne((r) => r.url === LOANS);
        expect(
            Object.fromEntries(request.request.params.keys().map((k) => [k, request.request.params.get(k)])),
        ).toEqual({
            grupo: GROUP_ID,
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "2",
            estado: "ACTIVE",
            lenderId: ANA_ID,
        });
        request.flush({});
        api.list(GROUP_ID, { page: 1 }).subscribe();
        const bare = http.expectOne((r) => r.url === LOANS);
        expect(bare.request.params.has("estado")).toBe(false);
        expect(bare.request.params.has("borrowerId")).toBe(false);
        bare.flush({});
    });

    it("aportes, rendimientos y abonos usan sortBy y order; el agregado pide 100", () => {
        const { http } = setup();
        const api = TestBed.inject(InvestmentsApi);
        api.contributions(INVESTMENT_ID, { page: 1, limit: 100 }).subscribe();
        const request = http.expectOne((r) => r.url === `${INVESTMENTS}/${INVESTMENT_ID}/aportes`);
        expect(request.request.params.get("limit")).toBe("100");
        expect(request.request.params.get("order")).toBe("desc");
        request.flush({});
        api.returns(INVESTMENT_ID, { page: 2 }).subscribe();
        const returns = http.expectOne((r) => r.url === `${INVESTMENTS}/${INVESTMENT_ID}/rendimientos`);
        expect(returns.request.params.get("limit")).toBe("20");
        expect(returns.request.params.get("page")).toBe("2");
        returns.flush({});
        TestBed.inject(LoansApi).payments(LOAN_ID, { page: 1 }).subscribe();
        const payments = http.expectOne((r) => r.url === `${LOANS}/${LOAN_ID}/abonos`);
        expect(payments.request.params.get("sortBy")).toBe("createdAt");
        payments.flush({});
    });
});
