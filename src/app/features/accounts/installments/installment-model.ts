import type { components } from "@app/core/api";
import { addCivilDays, formatDate, isCivilDate, parseMoney, todayCivil, type BadgeTone } from "@app/shared";

export type InstallmentPurchase = components["schemas"]["InstallmentPurchase"];
export type InstallmentListPage = components["schemas"]["InstallmentPurchasePage"];
export type InstallmentListItem = InstallmentListPage["data"][number];
// Las vistas por tarjeta no usan `accountName` del listado global.
export type InstallmentPurchasePage = Omit<InstallmentListPage, "data"> & { data: InstallmentPurchase[] };
export type InstallmentPaymentResult = components["schemas"]["InstallmentPaymentResult"];
export type CreateInstallmentBody = components["schemas"]["CreateInstallmentPurchaseRequest"];
export type AdvanceInstallmentsBody = components["schemas"]["AdvanceInstallmentsRequest"];
export type PurchasePreview = components["schemas"]["InstallmentPurchasePreview"];
export type PostingChange = components["schemas"]["InstallmentPostingDateChange"];
export type StatementWarning = PostingChange["warnings"][number];
export type PurchaseStatus = InstallmentPurchase["status"];
export type EditPurchaseBody = components["schemas"]["InstallmentPurchaseEdit"];
export type EditPurchaseResult = components["schemas"]["InstallmentPurchaseEditResult"];

export const MAX_INSTALLMENTS = 120;
export const DEFAULT_INSTALLMENTS = 6;
export const INSTALLMENT_SHORTCUTS = [3, 6, 12, 18, 24] as const;
export const MAX_POSTING_DAYS = 30;

export type Progress = Pick<
    InstallmentPurchase,
    "monthlyPaymentInCents" | "totalInstallments" | "remainingDebtInCents"
>;
export type Counters = Pick<InstallmentPurchase, "paidInstallments" | "advancedInstallments">;
export type Prepayable = Pick<
    InstallmentPurchase,
    "monthlyPaymentInCents" | "remainingInstallments" | "partialPaidInCents"
> &
    Partial<Pick<InstallmentPurchase, "active">>;

export interface InstallmentFormValue {
    accountId: string;
    description: string;
    total: string;
    installments: number;
    postedDate: string;
    category: string;
}

export function monthlyFor(totalInCents: number, installments: number): number | null {
    if (
        !Number.isInteger(totalInCents) ||
        !Number.isInteger(installments) ||
        totalInCents < 1 ||
        installments < 1 ||
        installments > MAX_INSTALLMENTS
    ) {
        return null;
    }
    const monthly = Math.floor(totalInCents / installments) + (totalInCents % installments === 0 ? 0 : 1);
    return Number.isSafeInteger(monthly * installments) ? monthly : null;
}

export function reservedDebt(monthlyInCents: number, installments: number): number {
    return monthlyInCents * installments;
}

export function coveredCount(purchase: Counters): number {
    return purchase.paidInstallments + purchase.advancedInstallments;
}

export function coveredPercent(purchase: Progress & Partial<Pick<InstallmentPurchase, "status">>): number {
    if (purchase.status === "SETTLED") {
        return 100;
    }
    const planned = purchase.monthlyPaymentInCents * purchase.totalInstallments;
    if (planned <= 0) {
        return 0;
    }
    const percent = Math.round((100 * (planned - purchase.remainingDebtInCents)) / planned);
    return Math.min(100, Math.max(0, percent));
}

export function maxPrepayable(purchase: Prepayable): number {
    if (purchase.active === false) {
        return 0;
    }
    return Math.max(
        0,
        purchase.monthlyPaymentInCents * (purchase.remainingInstallments - 1) - purchase.partialPaidInCents,
    );
}

export function advanceCost(purchase: Pick<Prepayable, "monthlyPaymentInCents" | "partialPaidInCents">, count: number) {
    return purchase.monthlyPaymentInCents * count - purchase.partialPaidInCents;
}

export function previewPrepay(
    purchase: Pick<Prepayable, "monthlyPaymentInCents" | "partialPaidInCents">,
    amountInCents: number,
): { installments: number; partialInCents: number } {
    const total = amountInCents + purchase.partialPaidInCents;
    return {
        installments: Math.floor(total / purchase.monthlyPaymentInCents),
        partialInCents: total % purchase.monthlyPaymentInCents,
    };
}

export interface StatusMeta {
    label: string;
    tone: BadgeTone;
    icon: string;
}

const STATUS_META: Record<PurchaseStatus, StatusMeta> = {
    ACTIVE: { label: "Activa", tone: "info", icon: "autorenew" },
    SETTLED: { label: "Liquidada", tone: "success", icon: "check_circle" },
    CANCELLED: { label: "Cancelada", tone: "neutral", icon: "cancel" },
};

export const STATUS_PILL_CLASSES: Record<PurchaseStatus, string> = {
    ACTIVE: "bg-primary/10 text-primary",
    SETTLED: "bg-success-container text-on-success-container",
    CANCELLED: "bg-surface-container text-on-surface-variant",
};

// El detalle de la tarjeta enlaza a la compra con este estado de navegación para que «Volver» regrese a su pestaña.
export const fromCardState = (accountId: string) => ({ origen: "tarjeta", cuenta: accountId });

export function statusMeta(status: PurchaseStatus): StatusMeta {
    return STATUS_META[status];
}

export function purchaseDay(startDate: string, timeZone: string | undefined): string {
    return todayCivil(new Date(startDate), timeZone);
}

export function postingRange(day: string): { min: string; max: string } {
    return { min: addCivilDays(day, -MAX_POSTING_DAYS), max: addCivilDays(day, MAX_POSTING_DAYS) };
}

export function effectivePosting(
    purchase: Pick<InstallmentPurchase, "postedDate" | "startDate">,
    timeZone: string | undefined,
): string {
    return purchase.postedDate ?? purchaseDay(purchase.startDate, timeZone);
}

export function canReschedule(
    purchase: Pick<InstallmentPurchase, "status" | "advancedInstallments" | "partialPaidInCents">,
): boolean {
    return purchase.status !== "CANCELLED" && purchase.advancedInstallments === 0 && purchase.partialPaidInCents === 0;
}

export function postingDateProblem(value: string, day: string): "invalid" | "range" | null {
    if (!isCivilDate(value)) {
        return "invalid";
    }
    const { min, max } = postingRange(day);
    return value < min || value > max ? "range" : null;
}

// Fecha civil ya resuelta: el estilo con año no depende del reloj ni de la zona.
export function formatPostingDate(civil: string): string {
    return formatDate(civil, { now: new Date(0), timeZone: "UTC" }, "medium");
}

export function buildCreateBody(value: InstallmentFormValue, today: string, hasCutOff: boolean): CreateInstallmentBody {
    const total = parseMoney(value.total) ?? 0;
    const posted = hasCutOff && value.postedDate !== today ? value.postedDate : "";
    return {
        accountId: value.accountId,
        description: value.description.trim(),
        totalAmountInCents: total,
        totalInstallments: value.installments,
        monthlyPaymentInCents: monthlyFor(total, value.installments) ?? 0,
        ...(posted === "" ? {} : { postedDate: posted }),
        ...(value.category === "" ? {} : { category: value.category }),
    };
}
