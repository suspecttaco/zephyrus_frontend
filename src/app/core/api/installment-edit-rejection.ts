import type { components } from "./generated/schema";

type EditDetailSchema = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

export const INSTALLMENT_EDIT_REASONS = [
    "advances_exceed_total",
    "debts_exceed_total",
    "amount_below_collected",
] as const satisfies readonly NonNullable<EditDetailSchema["reason"]>[];

export type InstallmentEditReason = (typeof INSTALLMENT_EDIT_REASONS)[number];

export function isInstallmentEditReason(value: unknown): value is InstallmentEditReason {
    return typeof value === "string" && (INSTALLMENT_EDIT_REASONS as readonly string[]).includes(value);
}
