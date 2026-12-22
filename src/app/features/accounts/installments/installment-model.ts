import type { components } from "@app/core/api";
import { addCivilDays, parseMoney, type BadgeTone } from "@app/shared";
import { nextChargeAfter } from "./installment-schedule";

export type InstallmentPurchase = components["schemas"]["InstallmentPurchase"];
export type InstallmentListPage = components["schemas"]["InstallmentPurchasePage"];
export type InstallmentListItem = InstallmentListPage["data"][number];
// Las vistas por tarjeta no usan `accountName` del listado global.
export type InstallmentPurchasePage = Omit<InstallmentListPage, "data"> & { data: InstallmentPurchase[] };
export type InstallmentPaymentResult = components["schemas"]["InstallmentPaymentResult"];
export type CreateInstallmentBody = components["schemas"]["CreateInstallmentPurchaseRequest"];
export type AdvanceInstallmentsBody = components["schemas"]["AdvanceInstallmentsRequest"];
export type PurchaseStatus = InstallmentPurchase["status"];

export const MAX_INSTALLMENTS = 120;
export const DEFAULT_INSTALLMENTS = 6;
export const INSTALLMENT_SHORTCUTS = [3, 6, 12, 18, 24] as const;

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

export type CycleConflict = "CYCLE_CHARGED" | "CHARGED_FOR_CLOSING_CYCLE";

// Espejo de InstallmentPurchase.cycleChargeConflict del backend: cualquier enmienda allá exige tocar esta función y su tabla.
export function cycleChargeConflict(
    purchase: Pick<InstallmentPurchase, "nextChargeDate" | "paidInstallments">,
    context: { cutOffDay: number | null | undefined; today: string },
): CycleConflict | null {
    const { nextChargeDate } = purchase;
    if (nextChargeDate === null || !context.cutOffDay) {
        return null;
    }
    const closing = nextChargeAfter(context.cutOffDay, addCivilDays(context.today, -1));
    if (nextChargeDate <= closing) {
        return null;
    }
    if (closing !== context.today) {
        return "CYCLE_CHARGED";
    }
    const opensToday = purchase.paidInstallments === 0 && nextChargeDate <= nextChargeAfter(context.cutOffDay, closing);
    return opensToday ? null : "CHARGED_FOR_CLOSING_CYCLE";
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

export function buildCreateBody(value: InstallmentFormValue): CreateInstallmentBody {
    const total = parseMoney(value.total) ?? 0;
    return {
        accountId: value.accountId,
        description: value.description.trim(),
        totalAmountInCents: total,
        totalInstallments: value.installments,
        monthlyPaymentInCents: monthlyFor(total, value.installments) ?? 0,
    };
}
