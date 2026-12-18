import { availableInCentsOf, type ApiError, type components } from "@app/core/api";
import { decimalSeparator, formatLocale, formatMoney, parseMoney, type BadgeTone } from "@app/shared";
import { LI_LIMITS, LI_TEXTS } from "./loans-investments-texts";

export type Loan = components["schemas"]["Loan"];
export type LoanPage = components["schemas"]["LoanPage"];
export type LoanPayment = components["schemas"]["LoanPayment"];
export type LoanPaymentPage = components["schemas"]["LoanPaymentPage"];
export type LoanPaymentResult = components["schemas"]["LoanPaymentResult"];
export type CreateLoanBody = components["schemas"]["CreateLoanRequest"];
export type Investment = components["schemas"]["Investment"];
export type InvestmentPage = components["schemas"]["InvestmentPage"];
export type Contribution = components["schemas"]["InvestmentContribution"];
export type ContributionPage = components["schemas"]["InvestmentContributionPage"];
export type ContributionResult = components["schemas"]["InvestmentContributionResult"];
export type CreateContributionBody = components["schemas"]["CreateInvestmentContributionRequest"];
export type InvestmentReturn = components["schemas"]["InvestmentReturn"];
export type ReturnPage = components["schemas"]["InvestmentReturnPage"];
export type ReturnResult = components["schemas"]["InvestmentReturnResult"];
export type CreateReturnBody = components["schemas"]["CreateInvestmentReturnRequest"];
export type CreateInvestmentBody = components["schemas"]["CreateInvestmentRequest"];

export interface StatusMeta {
    label: string;
    icon: string;
    tone: BadgeTone;
}

export const LOAN_STATUS_META = {
    ACTIVE: { label: "Activo", icon: "schedule", tone: "warning" },
    PAID: { label: "Pagado", icon: "check_circle", tone: "success" },
} satisfies Record<Loan["status"], StatusMeta>;

export const INVESTMENT_STATUS_META = {
    ACTIVE: { label: "Activa", icon: "trending_up", tone: "info" },
    LIQUIDATED: { label: "Liquidada", icon: "lock", tone: "neutral" },
} satisfies Record<Investment["status"], StatusMeta>;

function metaFrom(table: Readonly<Record<string, StatusMeta>>, status: string): StatusMeta {
    return Object.hasOwn(table, status) ? table[status] : { label: status, icon: "help", tone: "neutral" };
}

export function loanStatusMeta(status: string): StatusMeta {
    return metaFrom(LOAN_STATUS_META, status);
}

export function investmentStatusMeta(status: string): StatusMeta {
    return metaFrom(INVESTMENT_STATUS_META, status);
}

export interface GroupContext {
    me: string | null;
    canWrite: boolean;
    manager: boolean;
    member: boolean;
}

export function canRegisterLoan(ctx: GroupContext): boolean {
    return ctx.canWrite;
}

export function canRegisterInvestment(ctx: GroupContext): boolean {
    return ctx.manager;
}

export function canContribute(ctx: GroupContext): boolean {
    return ctx.canWrite && ctx.member;
}

export function canRegisterReturn(ctx: GroupContext): boolean {
    return ctx.manager;
}

export type LoanMode = "lend" | "borrow";
export type FreeSide = "both" | "lender" | "borrower";

export function loanSides(ctx: GroupContext, mode: LoanMode): FreeSide {
    if (ctx.manager) {
        return "both";
    }
    return mode === "lend" ? "borrower" : "lender";
}

export type LoanHint = "paid" | "lender-cannot-pay" | "borrower-cannot-liquidate" | "read-only" | "not-party";

export interface LoanActions {
    pay: boolean;
    liquidate: boolean;
    hint: LoanHint | null;
}

export function loanActions(loan: Loan, ctx: GroupContext): LoanActions {
    if (loan.status !== "ACTIVE") {
        return { pay: false, liquidate: false, hint: "paid" };
    }
    if (!ctx.canWrite) {
        return { pay: false, liquidate: false, hint: "read-only" };
    }
    const isBorrower = ctx.me !== null && loan.borrowerId === ctx.me;
    const isLender = ctx.me !== null && loan.lenderId === ctx.me;
    const pay = isBorrower || ctx.manager;
    const liquidate = isLender || ctx.manager;
    let hint: LoanHint | null = null;
    if (!pay && liquidate) {
        hint = "lender-cannot-pay";
    } else if (pay && !liquidate) {
        hint = "borrower-cannot-liquidate";
    } else if (!pay && !liquidate) {
        hint = "not-party";
    }
    return { pay, liquidate, hint };
}

export function paidInCents(loan: Pick<Loan, "amountInCents" | "remainingInCents">): number {
    return loan.amountInCents - loan.remainingInCents;
}

export interface Progress {
    paid: number;
    total: number;
    percent: number;
}

export function progressOf(loan: Pick<Loan, "amountInCents" | "remainingInCents">): Progress {
    const paid = paidInCents(loan);
    const total = loan.amountInCents;
    const percent = total <= 0 ? 0 : Math.min(100, Math.max(0, Math.floor((paid * 100) / total)));
    return { paid, total, percent };
}

export interface LoanDraft {
    lenderId: string;
    borrowerId: string;
    amount: string;
    description: string;
}

export interface LoanErrors {
    lender?: string;
    borrower?: string;
    amount?: string;
    description?: string;
}

export function validateLoanForm(draft: LoanDraft): LoanErrors {
    const errors: LoanErrors = {};
    const texts = LI_TEXTS.loanForm;
    if (draft.lenderId === "") {
        errors.lender = texts.lenderRequired;
    }
    if (draft.borrowerId === "") {
        errors.borrower = texts.borrowerRequired;
    } else if (draft.borrowerId === draft.lenderId) {
        errors.borrower = texts.distinct;
    }
    if (parseMoney(draft.amount) === null) {
        errors.amount = texts.amountRequired;
    }
    const length = draft.description.trim().length;
    if (length === 0) {
        errors.description = texts.descriptionRequired;
    } else if (length > LI_LIMITS.loanDescription) {
        errors.description = texts.descriptionTooLong;
    }
    return errors;
}

export function buildLoanBody(draft: LoanDraft, groupId: string): CreateLoanBody | null {
    const amountInCents = parseMoney(draft.amount);
    if (amountInCents === null || Object.keys(validateLoanForm(draft)).length > 0) {
        return null;
    }
    return {
        groupId,
        lenderId: draft.lenderId,
        borrowerId: draft.borrowerId,
        amountInCents,
        description: draft.description.trim(),
    };
}

export type AbonoIssue = "required" | "over";

export function validateAbono(amount: string, remainingInCents: number): AbonoIssue | null {
    const cents = parseMoney(amount);
    if (cents === null) {
        return "required";
    }
    return cents > remainingInCents ? "over" : null;
}

export function payAllAmount(loan: Pick<Loan, "remainingInCents">): number {
    return loan.remainingInCents;
}

// El 409 no trae causa: se decide por eliminación comparando el préstamo recargado con lo que se enviaba.
export function explainAbonoConflict(after: Loan | null, sentInCents: number): string {
    if (after?.status === "PAID") {
        return LI_TEXTS.loanDetail.abono.alreadyPaid;
    }
    if (after !== null && after.remainingInCents < sentInCents) {
        return LI_TEXTS.loanDetail.abono.balance(formatMoney(after.remainingInCents));
    }
    return LI_TEXTS.loanDetail.abono.generic;
}

export function explainLiquidateConflict(after: Loan | null): string {
    return after?.status === "PAID"
        ? LI_TEXTS.loanDetail.liquidation.alreadyPaid
        : LI_TEXTS.loanDetail.liquidation.generic;
}

export type RateParse = { ok: true; centi: number | null } | { ok: false };

const RATE = /^(\d{1,4})(?:\.(\d{1,2}))?$/;

// La tasa es un porcentaje con a lo sumo 2 decimales: se maneja en centésimas enteras y nunca con coma flotante.
export function parseRate(text: string, locale: string = formatLocale()): RateParse {
    const trimmed = text.trim();
    // Con coma decimal el punto es ambiguo (miles) y no se acepta; con punto decimal se tolera la coma, como siempre.
    if (decimalSeparator(locale) === "," && trimmed.includes(".")) {
        return { ok: false };
    }
    const value = trimmed.replace(",", ".");
    if (value === "") {
        return { ok: true, centi: null };
    }
    const match = RATE.exec(value);
    if (match === null) {
        return { ok: false };
    }
    const decimals = match.at(2);
    const centi = Number(match[1]) * 100 + Number((decimals ?? "").padEnd(2, "0"));
    return centi > LI_LIMITS.rateMaxCenti ? { ok: false } : { ok: true, centi };
}

export function rateToBody(centi: number): number {
    return centi / 100;
}

const rateFormats = new Map<string, Intl.NumberFormat>();

export function formatRate(value: number, locale: string = formatLocale()): string {
    let format = rateFormats.get(locale);
    if (!format) {
        format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
        rateFormats.set(locale, format);
    }
    return format.format(value);
}

export interface InvestmentDraft {
    name: string;
    rate: string;
}

export interface InvestmentErrors {
    name?: string;
    rate?: string;
}

export function validateInvestmentForm(draft: InvestmentDraft): InvestmentErrors {
    const errors: InvestmentErrors = {};
    const length = draft.name.trim().length;
    if (length === 0) {
        errors.name = LI_TEXTS.investmentForm.nameRequired;
    } else if (length > LI_LIMITS.investmentName) {
        errors.name = LI_TEXTS.investmentForm.nameTooLong;
    }
    if (!parseRate(draft.rate).ok) {
        errors.rate = LI_TEXTS.investmentForm.rateInvalid;
    }
    return errors;
}

export function buildInvestmentBody(draft: InvestmentDraft, groupId: string): CreateInvestmentBody | null {
    const rate = parseRate(draft.rate);
    if (!rate.ok || Object.keys(validateInvestmentForm(draft)).length > 0) {
        return null;
    }
    return {
        groupId,
        name: draft.name.trim(),
        ...(rate.centi === null ? {} : { expectedReturn: rateToBody(rate.centi) }),
    };
}

export interface ContributionDraft {
    accountId: string;
    amount: string;
}

export interface ContributionErrors {
    account?: string;
    amount?: string;
}

export function validateContribution(draft: ContributionDraft): ContributionErrors {
    const errors: ContributionErrors = {};
    const texts = LI_TEXTS.investmentDetail.contribute;
    if (draft.accountId === "") {
        errors.account = texts.accountRequired;
    }
    if (parseMoney(draft.amount) === null) {
        errors.amount = texts.amountRequired;
    }
    return errors;
}

export function buildContributionBody(draft: ContributionDraft): CreateContributionBody | null {
    const amountInCents = parseMoney(draft.amount);
    if (amountInCents === null || draft.accountId === "") {
        return null;
    }
    return { accountId: draft.accountId, amountInCents };
}

export type ReturnSense = "gain" | "loss" | "zero";

export function returnSense(amountInCents: number): ReturnSense {
    if (amountInCents > 0) {
        return "gain";
    }
    return amountInCents < 0 ? "loss" : "zero";
}

export interface ReturnDraft {
    sense: "gain" | "loss";
    amount: string;
    description: string;
}

export interface ReturnErrors {
    amount?: string;
    description?: string;
}

export function validateReturn(draft: ReturnDraft): ReturnErrors {
    const errors: ReturnErrors = {};
    const texts = LI_TEXTS.investmentDetail.returnPanel;
    if (parseMoney(draft.amount) === null) {
        errors.amount = texts.amountRequired;
    }
    if (draft.description.trim().length > LI_LIMITS.returnDescription) {
        errors.description = texts.descriptionTooLong;
    }
    return errors;
}

export function buildReturnBody(draft: ReturnDraft): CreateReturnBody | null {
    const cents = parseMoney(draft.amount);
    if (cents === null || Object.keys(validateReturn(draft)).length > 0) {
        return null;
    }
    const description = draft.description.trim();
    return {
        amountInCents: draft.sense === "loss" ? -cents : cents,
        ...(description === "" ? {} : { description }),
    };
}

export interface ReturnView {
    sense: ReturnSense;
    text: string;
    icon: string;
    label: string | null;
}

// El signo y el sentido van siempre con texto e icono: nunca dependen solo del color.
export function formatReturn(amountInCents: number): ReturnView {
    const sense = returnSense(amountInCents);
    if (sense === "gain") {
        return {
            sense,
            text: `+${formatMoney(amountInCents)}`,
            icon: "trending_up",
            label: LI_TEXTS.investmentDetail.gain,
        };
    }
    if (sense === "loss") {
        return {
            sense,
            text: `−${formatMoney(-amountInCents)}`,
            icon: "trending_down",
            label: LI_TEXTS.investmentDetail.loss,
        };
    }
    return { sense, text: formatMoney(0), icon: "", label: null };
}

export interface MemberTotal {
    userId: string;
    amountInCents: number;
    percent: number;
}

export interface MemberTotals {
    rows: MemberTotal[];
    complete: boolean;
}

export function memberTotals(
    contributions: readonly Pick<Contribution, "userId" | "amountInCents">[],
    investedInCents: number,
): MemberTotals {
    const sums = new Map<string, number>();
    let sum = 0;
    for (const item of contributions) {
        sums.set(item.userId, (sums.get(item.userId) ?? 0) + item.amountInCents);
        sum += item.amountInCents;
    }
    const rows = [...sums.entries()]
        .map(([userId, amountInCents]) => ({
            userId,
            amountInCents,
            percent: sum <= 0 ? 0 : Math.floor((amountInCents * 100) / sum),
        }))
        .sort((a, b) => b.amountInCents - a.amountInCents || a.userId.localeCompare(b.userId));
    return { rows, complete: sum === investedInCents };
}

export function describeFunds(error: ApiError, accountName: string): string {
    const available = availableInCentsOf(error);
    const text = available === null ? null : formatMoney(available);
    const texts = LI_TEXTS.investmentDetail.contribute;
    return error.code === "credit_limit_exceeded"
        ? texts.credit(accountName, text)
        : texts.insufficient(accountName, text);
}
