import { setFormat } from "@app/shared";
import { ApiError } from "@app/core/api";
import type { GlobalRole } from "@app/core/auth";
import type { GroupRole } from "@app/core/groups";
import { ANA_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { canWriteIn } from "./group-context";
import { loan, MARIANA_ID, paidLoan } from "./loans-investments-fixtures";
import {
    buildContributionBody,
    buildInvestmentBody,
    buildLoanBody,
    buildReturnBody,
    canContribute,
    canRegisterInvestment,
    canRegisterLoan,
    canRegisterReturn,
    describeFunds,
    explainAbonoConflict,
    explainLiquidateConflict,
    formatRate,
    formatReturn,
    INVESTMENT_STATUS_META,
    investmentStatusMeta,
    loanActions,
    LOAN_STATUS_META,
    loanSides,
    loanStatusMeta,
    memberTotals,
    parseRate,
    payAllAmount,
    progressOf,
    rateToBody,
    returnSense,
    validateAbono,
    validateContribution,
    validateInvestmentForm,
    validateLoanForm,
    validateReturn,
    type GroupContext,
} from "./loans-investments-model";

const GLOBALS: GlobalRole[] = ["HOUSEHOLD_ADMIN", "MEMBER", "READER"];
const GROUPS: (GroupRole | null)[] = ["GROUP_ADMIN", "MEMBER", "READER", null];

function ctxOf(global: GlobalRole, group: GroupRole | null, me: string | null = ANA_ID): GroupContext {
    const canWrite = canWriteIn(global, group);
    return {
        me,
        canWrite,
        manager: global === "HOUSEHOLD_ADMIN" || (global !== "READER" && group === "GROUP_ADMIN"),
        member: group !== null,
    };
}

describe("tablas de estado (R17)", () => {
    it("cubren todos los valores del esquema y muestran uno desconocido tal cual", () => {
        expect(Object.keys(LOAN_STATUS_META).sort()).toEqual(["ACTIVE", "PAID"]);
        expect(Object.keys(INVESTMENT_STATUS_META).sort()).toEqual(["ACTIVE", "LIQUIDATED"]);
        expect(loanStatusMeta("ACTIVE")).toMatchObject({ label: "Activo", icon: "schedule", tone: "warning" });
        expect(loanStatusMeta("PAID")).toMatchObject({ label: "Pagado", icon: "check_circle", tone: "success" });
        expect(investmentStatusMeta("ACTIVE").label).toBe("Activa");
        expect(investmentStatusMeta("LIQUIDATED").label).toBe("Liquidada");
        expect(loanStatusMeta("ARCHIVED")).toEqual({ label: "ARCHIVED", icon: "help", tone: "neutral" });
        expect(investmentStatusMeta("toString").label).toBe("toString");
    });
});

describe("permisos por rol (R13)", () => {
    const rows = GLOBALS.flatMap((global) => GROUPS.map((group) => [global, group] as const));

    it.each(rows)("registrar, aportar y rendimiento con rol global %s y de grupo %s", (global, group) => {
        const ctx = ctxOf(global, group);
        const write =
            global === "HOUSEHOLD_ADMIN" || (global !== "READER" && (group === "GROUP_ADMIN" || group === "MEMBER"));
        const manage = global === "HOUSEHOLD_ADMIN" || (global !== "READER" && group === "GROUP_ADMIN");
        expect(canRegisterLoan(ctx)).toBe(write);
        expect(canRegisterInvestment(ctx)).toBe(manage);
        expect(canRegisterReturn(ctx)).toBe(manage);
        expect(canContribute(ctx)).toBe(write && group !== null);
    });

    it("el administrador global sin membresía no aporta pero sí administra", () => {
        const ctx = ctxOf("HOUSEHOLD_ADMIN", null);
        expect(canContribute(ctx)).toBe(false);
        expect(canRegisterInvestment(ctx)).toBe(true);
    });

    const loanRows: [string, GlobalRole, GroupRole | null, string, string, boolean, boolean, string | null][] = [
        ["prestamista miembro", "MEMBER", "MEMBER", ANA_ID, "ACTIVE", false, true, "lender-cannot-pay"],
        ["prestatario miembro", "MEMBER", "MEMBER", LUIS_ID, "ACTIVE", true, false, "borrower-cannot-liquidate"],
        ["administradora ajena", "MEMBER", "GROUP_ADMIN", MARIANA_ID, "ACTIVE", true, true, null],
        ["tercero miembro", "MEMBER", "MEMBER", MARIANA_ID, "ACTIVE", false, false, "not-party"],
        ["lector de grupo prestatario", "MEMBER", "READER", LUIS_ID, "ACTIVE", false, false, "read-only"],
        ["lector global prestamista", "READER", "MEMBER", ANA_ID, "ACTIVE", false, false, "read-only"],
        ["administrador global", "HOUSEHOLD_ADMIN", null, REA_ID, "ACTIVE", true, true, null],
        ["administradora con préstamo pagado", "MEMBER", "GROUP_ADMIN", ANA_ID, "PAID", false, false, "paid"],
        ["prestatario con préstamo pagado", "MEMBER", "MEMBER", LUIS_ID, "PAID", false, false, "paid"],
    ];

    it.each(loanRows)("loanActions: %s", (_name, global, group, me, status, pay, liquidate, hint) => {
        const current = status === "PAID" ? paidLoan() : loan();
        expect(loanActions(current, ctxOf(global, group, me))).toEqual({ pay, liquidate, hint });
    });

    it("loanSides: la administración elige ambos lados y los demás el contrario a su papel", () => {
        expect(loanSides(ctxOf("MEMBER", "GROUP_ADMIN"), "lend")).toBe("both");
        expect(loanSides(ctxOf("MEMBER", "MEMBER"), "lend")).toBe("borrower");
        expect(loanSides(ctxOf("MEMBER", "MEMBER"), "borrow")).toBe("lender");
    });
});

describe("avance con enteros (R3, R5)", () => {
    it("calcula pagado y porcentaje hacia abajo", () => {
        expect(progressOf({ amountInCents: 300_000, remainingInCents: 200_000 })).toEqual({
            paid: 100_000,
            total: 300_000,
            percent: 33,
        });
        expect(progressOf({ amountInCents: 100, remainingInCents: 100 }).percent).toBe(0);
        expect(progressOf({ amountInCents: 100, remainingInCents: 0 }).percent).toBe(100);
        expect(progressOf({ amountInCents: 0, remainingInCents: 0 }).percent).toBe(0);
    });
});

describe("alta de préstamo (R4)", () => {
    const draft = { lenderId: ANA_ID, borrowerId: LUIS_ID, amount: "1,500.50", description: "  Seguro  " };

    it("arma el cuerpo exacto con monto en centavos y descripción recortada", () => {
        expect(buildLoanBody(draft, "g1")).toEqual({
            groupId: "g1",
            lenderId: ANA_ID,
            borrowerId: LUIS_ID,
            amountInCents: 150_050,
            description: "Seguro",
        });
    });

    it("rechaza mismo miembro, monto 0 o vacío y descripciones vacía o de 1001", () => {
        expect(validateLoanForm({ ...draft, borrowerId: ANA_ID }).borrower).toBe(
            "El préstamo necesita dos personas distintas.",
        );
        expect(validateLoanForm({ ...draft, amount: "0" }).amount).toBeDefined();
        expect(validateLoanForm({ ...draft, amount: "" }).amount).toBeDefined();
        expect(validateLoanForm({ ...draft, description: "  " }).description).toBe("Escribe una descripción.");
        expect(validateLoanForm({ ...draft, description: "a".repeat(1001) }).description).toBeDefined();
        expect(validateLoanForm({ ...draft, description: "a".repeat(1000) })).toEqual({});
        expect(validateLoanForm({ ...draft, lenderId: "" }).lender).toBeDefined();
        expect(buildLoanBody({ ...draft, borrowerId: ANA_ID }, "g1")).toBeNull();
    });
});

describe("abonos y conflictos (R6, R7, R14)", () => {
    it("valida contra el saldo y ofrece pagar todo", () => {
        expect(validateAbono("", 1000)).toBe("required");
        expect(validateAbono("0", 1000)).toBe("required");
        expect(validateAbono("10.01", 1000)).toBe("over");
        expect(validateAbono("10.00", 1000)).toBeNull();
        expect(payAllAmount(loan())).toBe(200_000);
    });

    it("explica el 409 del abono por eliminación", () => {
        expect(explainAbonoConflict(paidLoan(), 500)).toBe("Este préstamo ya está pagado.");
        expect(explainAbonoConflict(loan({ remainingInCents: 100 }), 500)).toBe(
            "El saldo pendiente cambió: ahora quedan $1.00.",
        );
        expect(explainAbonoConflict(loan(), 500)).toBe("No se pudo registrar el abono.");
        expect(explainAbonoConflict(null, 500)).toBe("No se pudo registrar el abono.");
    });

    it("explica el 409 de liquidar", () => {
        expect(explainLiquidateConflict(paidLoan())).toBe("Este préstamo ya estaba pagado.");
        expect(explainLiquidateConflict(loan())).toBe("No se pudo liquidar el préstamo.");
        expect(explainLiquidateConflict(null)).toBe("No se pudo liquidar el préstamo.");
    });
});

describe("tasa esperada (R9, D19)", () => {
    it.each([
        ["0", 0],
        ["1.1", 110],
        ["0.07", 7],
        ["10.5", 1050],
        ["1000", 100_000],
        ["10,5", 1050],
        ["  3  ", 300],
    ])("acepta %s como %i centésimas", (text, centi) => {
        expect(parseRate(text)).toEqual({ ok: true, centi });
    });

    it("vacío es «sin tasa» y rechaza los valores fuera de rango o mal escritos", () => {
        expect(parseRate("")).toEqual({ ok: true, centi: null });
        for (const bad of ["1000.01", "1.234", "-1", "abc", "1e2", ".5", "5.", "10001"]) {
            expect(parseRate(bad), bad).toEqual({ ok: false });
        }
    });

    it("convierte a número exacto con un solo ÷ 100", () => {
        expect(rateToBody(1050)).toBe(10.5);
        expect(rateToBody(110)).toBe(1.1);
        expect(rateToBody(7)).toBe(0.07);
        expect(rateToBody(100_000)).toBe(1000);
        expect(rateToBody(0)).toBe(0);
    });

    it("da formato es-MX con a lo sumo 2 decimales", () => {
        expect(formatRate(10.5)).toBe("10.5");
        expect(formatRate(1000)).toBe("1,000");
        expect(formatRate(0.07)).toBe("0.07");
    });
});

describe("alta de inversión (R9)", () => {
    it("cuerpo sin y con tasa; la tasa 0 viaja", () => {
        expect(buildInvestmentBody({ name: " Fondo ", rate: "" }, "g")).toEqual({ groupId: "g", name: "Fondo" });
        expect(buildInvestmentBody({ name: "Fondo", rate: "10.5" }, "g")).toEqual({
            groupId: "g",
            name: "Fondo",
            expectedReturn: 10.5,
        });
        expect(buildInvestmentBody({ name: "Fondo", rate: "0" }, "g")).toEqual({
            groupId: "g",
            name: "Fondo",
            expectedReturn: 0,
        });
    });

    it("nombre de 120 vale, de 121 o en blanco no; tasa inválida no", () => {
        expect(validateInvestmentForm({ name: "a".repeat(120), rate: "" })).toEqual({});
        expect(validateInvestmentForm({ name: "a".repeat(121), rate: "" }).name).toBeDefined();
        expect(validateInvestmentForm({ name: "   ", rate: "" }).name).toBeDefined();
        expect(validateInvestmentForm({ name: "x", rate: "1000.01" }).rate).toBeDefined();
        expect(buildInvestmentBody({ name: "x", rate: "1.234" }, "g")).toBeNull();
    });
});

describe("aportes y rendimientos (R11, R12)", () => {
    it("cuerpo del aporte y validaciones", () => {
        expect(buildContributionBody({ accountId: "a1", amount: "600" })).toEqual({
            accountId: "a1",
            amountInCents: 60_000,
        });
        expect(validateContribution({ accountId: "", amount: "" })).toEqual({
            account: "Elige la cuenta de la que sale el aporte.",
            amount: "Escribe un monto válido, mayor a $0.00.",
        });
        expect(buildContributionBody({ accountId: "", amount: "5" })).toBeNull();
    });

    it("ganancia positiva, pérdida negativa y descripción omitida si está vacía", () => {
        expect(buildReturnBody({ sense: "gain", amount: "500", description: "" })).toEqual({ amountInCents: 50_000 });
        expect(buildReturnBody({ sense: "loss", amount: "200", description: " Caída " })).toEqual({
            amountInCents: -20_000,
            description: "Caída",
        });
        expect(validateReturn({ sense: "gain", amount: "1", description: "a".repeat(500) })).toEqual({});
        expect(validateReturn({ sense: "gain", amount: "1", description: "a".repeat(501) }).description).toBeDefined();
        expect(validateReturn({ sense: "gain", amount: "0", description: "" }).amount).toBeDefined();
        expect(buildReturnBody({ sense: "gain", amount: "", description: "" })).toBeNull();
    });

    it("sentido y formato con signo, icono y texto", () => {
        expect(returnSense(1)).toBe("gain");
        expect(returnSense(-1)).toBe("loss");
        expect(returnSense(0)).toBe("zero");
        expect(formatReturn(142_000)).toEqual({
            sense: "gain",
            text: "+$1,420.00",
            icon: "trending_up",
            label: "Ganancia",
        });
        expect(formatReturn(-2000)).toEqual({
            sense: "loss",
            text: "−$20.00",
            icon: "trending_down",
            label: "Pérdida",
        });
        expect(formatReturn(0)).toEqual({ sense: "zero", text: "$0.00", icon: "", label: null });
    });
});

describe("aportes por miembro (R10, D11)", () => {
    it("reparte 60/40 con enteros y marca la suma completa", () => {
        const totals = memberTotals(
            [
                { userId: LUIS_ID, amountInCents: 40_000 },
                { userId: ANA_ID, amountInCents: 30_000 },
                { userId: ANA_ID, amountInCents: 30_000 },
            ],
            100_000,
        );
        expect(totals.rows).toEqual([
            { userId: ANA_ID, amountInCents: 60_000, percent: 60 },
            { userId: LUIS_ID, amountInCents: 40_000, percent: 40 },
        ]);
        expect(totals.complete).toBe(true);
    });

    it("suma incompleta, total 0 y orden estable por id en empate", () => {
        expect(memberTotals([{ userId: ANA_ID, amountInCents: 10 }], 100).complete).toBe(false);
        expect(memberTotals([], 0)).toEqual({ rows: [], complete: true });
        const tie = memberTotals(
            [
                { userId: LUIS_ID, amountInCents: 5 },
                { userId: ANA_ID, amountInCents: 5 },
            ],
            10,
        );
        expect(tie.rows.map((row) => row.userId)).toEqual([ANA_ID, LUIS_ID]);
        expect(tie.rows.map((row) => row.percent)).toEqual([50, 50]);
    });
});

describe("errores de fondos (R11)", () => {
    const error = (code: "insufficient_funds" | "credit_limit_exceeded", available?: number) =>
        new ApiError(
            409,
            code,
            "x",
            available === undefined ? [] : [{ field: "amountInCents", message: "m", availableInCents: available }],
        );

    it("incluye el disponible del servidor y lo omite si no llega", () => {
        expect(describeFunds(error("insufficient_funds", 70_000), "Nómina")).toBe(
            "No hay saldo suficiente en Nómina: disponible $700.00.",
        );
        expect(describeFunds(error("credit_limit_exceeded", 40_000), "Visa")).toBe(
            "El aporte supera el crédito disponible de Visa: $400.00.",
        );
        expect(describeFunds(error("insufficient_funds"), "Nómina")).toBe("No hay saldo suficiente en Nómina.");
        expect(describeFunds(error("credit_limit_exceeded"), "Visa")).toBe(
            "El aporte supera el crédito disponible de Visa.",
        );
    });
});

describe("parseRate y formatRate por locale", () => {
    it.each(["es-MX", "en-US", "en-GB"])("%s conserva la regla actual (punto decimal, la coma también)", (locale) => {
        expect(parseRate("12.5", locale)).toEqual({ ok: true, centi: 1250 });
        expect(parseRate("12,5", locale)).toEqual({ ok: true, centi: 1250 });
        expect(parseRate("12.345", locale)).toEqual({ ok: false });
    });

    it.each(["es-ES", "es-AR", "es-CO", "pt-BR"])("%s: coma decimal y el punto es inválido", (locale) => {
        expect(parseRate("12,5", locale)).toEqual({ ok: true, centi: 1250 });
        expect(parseRate("12,50", locale)).toEqual({ ok: true, centi: 1250 });
        expect(parseRate("12.5", locale)).toEqual({ ok: false });
        expect(parseRate("1.234,5", locale)).toEqual({ ok: false });
        expect(parseRate("12,345", locale)).toEqual({ ok: false });
        expect(parseRate("", locale)).toEqual({ ok: true, centi: null });
    });

    it("formatRate escribe con el locale", () => {
        expect(formatRate(12.5, "es-MX")).toBe("12.5");
        expect(formatRate(12.5, "es-ES")).toBe("12,5");
        expect(formatRate(12.5, "pt-BR")).toBe("12,5");
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(formatRate(7.25)).toBe("7,25");
    });
});
