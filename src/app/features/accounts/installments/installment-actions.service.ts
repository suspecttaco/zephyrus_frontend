import { Injectable, inject, signal } from "@angular/core";
import { ApiError, describeApiError, groupFieldErrors, translateValidationMessage } from "@app/core/api";
import { ConfirmDialogService, formatMoney, ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { AdvanceInstallmentsBody, InstallmentPurchase } from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { conflictReasonOf, INSTALLMENT_MESSAGES, INSTALLMENT_TEXTS } from "./installments-texts";

export type ActionOutcome =
    | { kind: "updated"; purchase: InstallmentPurchase }
    | { kind: "refreshed"; purchase: InstallmentPurchase }
    | { kind: "gone" }
    | { kind: "kept" };

export type AdvanceOutcome =
    | { kind: "ok"; purchase: InstallmentPurchase }
    | { kind: "conflict"; purchase: InstallmentPurchase; message: string | null }
    | { kind: "invalid"; fields: Record<string, string>; general: string | null }
    | { kind: "gone" }
    | { kind: "error"; message: string };

const ADVANCE_FIELDS = ["count", "amountInCents"];

@Injectable({ providedIn: "root" })
export class InstallmentActions {
    private readonly api = inject(InstallmentsApi);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly inFlight = signal<ReadonlySet<string>>(new Set());

    isBusy(id: string): boolean {
        return this.inFlight().has(id);
    }

    pay(purchase: InstallmentPurchase, cardName: string): Promise<ActionOutcome> {
        const number = purchase.paidInstallments + 1;
        return this.exclusive(
            purchase.id,
            async () => {
                const accepted = await this.confirm.confirm({
                    title: INSTALLMENT_TEXTS.payTitle(number, purchase.totalInstallments),
                    message: INSTALLMENT_TEXTS.payMessage(
                        formatMoney(purchase.nextChargeAmountInCents),
                        cardName,
                        purchase.description,
                    ),
                    confirmLabel: INSTALLMENT_TEXTS.pay,
                    icon: "payments",
                });
                if (!accepted) {
                    return { kind: "kept" };
                }
                try {
                    const result = await firstValueFrom(this.api.pay(purchase.id));
                    this.toasts.show({
                        variant: "success",
                        message: INSTALLMENT_TEXTS.paid(
                            number,
                            purchase.totalInstallments,
                            formatMoney(result.movement.amountInCents),
                        ),
                    });
                    return { kind: "updated", purchase: result.purchase };
                } catch (error) {
                    return this.failed(error, purchase.id, INSTALLMENT_TEXTS.cycleAlreadyCharged);
                }
            },
            { kind: "kept" },
        );
    }

    cancel(purchase: InstallmentPurchase, cardName: string): Promise<ActionOutcome> {
        return this.exclusive(
            purchase.id,
            async () => {
                const accepted = await this.confirm.confirm({
                    title: INSTALLMENT_TEXTS.cancelTitle(purchase.description),
                    message: INSTALLMENT_TEXTS.cancelMessage(cardName, purchase.description),
                    confirmLabel: INSTALLMENT_TEXTS.cancelPlan,
                    cancelLabel: INSTALLMENT_TEXTS.cancelKeep,
                    destructive: true,
                    icon: "cancel",
                });
                if (!accepted) {
                    return { kind: "kept" };
                }
                try {
                    const result = await firstValueFrom(this.api.cancel(purchase.id));
                    this.toasts.show({ variant: "success", message: INSTALLMENT_TEXTS.cancelled });
                    return { kind: "updated", purchase: result };
                } catch (error) {
                    return this.failed(
                        error,
                        purchase.id,
                        INSTALLMENT_TEXTS.alreadyClosed,
                        INSTALLMENT_TEXTS.alreadyClosed,
                    );
                }
            },
            { kind: "kept" },
        );
    }

    advance(purchase: InstallmentPurchase, body: AdvanceInstallmentsBody): Promise<AdvanceOutcome> {
        const busy: AdvanceOutcome = { kind: "error", message: INSTALLMENT_TEXTS.reviewData };
        return this.exclusive<AdvanceOutcome>(
            purchase.id,
            async () => {
                try {
                    const result = await firstValueFrom(this.api.advance(purchase.id, body));
                    const amount = formatMoney(result.movement.amountInCents);
                    this.toasts.show({
                        variant: "success",
                        message:
                            "count" in body
                                ? INSTALLMENT_TEXTS.advancedCount(body.count, amount)
                                : INSTALLMENT_TEXTS.advancedAmount(amount),
                    });
                    return { kind: "ok", purchase: result.purchase };
                } catch (error) {
                    return this.advanceFailed(error, purchase.id);
                }
            },
            busy,
        );
    }

    private async exclusive<T>(id: string, run: () => Promise<T>, whenBusy: T): Promise<T> {
        if (this.isBusy(id)) {
            return whenBusy;
        }
        this.inFlight.update((ids) => new Set(ids).add(id));
        try {
            return await run();
        } finally {
            this.inFlight.update((ids) => {
                const next = new Set(ids);
                next.delete(id);
                return next;
            });
        }
    }

    private async failed(
        error: unknown,
        id: string,
        activeNotice: string,
        inactiveNotice: string = INSTALLMENT_TEXTS.notActive,
    ): Promise<ActionOutcome> {
        if (error instanceof ApiError && error.status === 404) {
            this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
            return { kind: "gone" };
        }
        if (error instanceof ApiError && error.status === 409) {
            const current = await this.reload(id);
            if (current === "gone") {
                this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
                return { kind: "gone" };
            }
            if (current === null) {
                return { kind: "kept" };
            }
            const reason = conflictReasonOf(error);
            const notice =
                reason !== null
                    ? INSTALLMENT_TEXTS.cycleConflictNotice(reason)
                    : current.active
                      ? activeNotice
                      : inactiveNotice;
            this.toasts.show({ variant: "warning", message: notice });
            return { kind: "refreshed", purchase: current };
        }
        this.toasts.show({ variant: "error", message: describeApiError(error) });
        return { kind: "kept" };
    }

    private async advanceFailed(error: unknown, id: string): Promise<AdvanceOutcome> {
        if (error instanceof ApiError && error.status === 404) {
            this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
            return { kind: "gone" };
        }
        if (error instanceof ApiError && error.status === 409) {
            const current = await this.reload(id);
            if (current === "gone") {
                this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
                return { kind: "gone" };
            }
            if (current === null) {
                return { kind: "error", message: describeApiError(error) };
            }
            if (!current.active) {
                this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.notActive });
                return { kind: "conflict", purchase: current, message: null };
            }
            return {
                kind: "conflict",
                purchase: current,
                message: INSTALLMENT_TEXTS.advanceConflict(current.remainingInstallments),
            };
        }
        if (error instanceof ApiError && error.status === 400) {
            const fields: Record<string, string> = {};
            let general: string | null = null;
            for (const [field, messages] of groupFieldErrors(error)) {
                const text = messages
                    .map((message) => translateValidationMessage(field, message, INSTALLMENT_MESSAGES))
                    .join(" ");
                if (ADVANCE_FIELDS.includes(field)) {
                    fields[field] = text;
                } else {
                    general = INSTALLMENT_TEXTS.reviewData;
                }
            }
            if (Object.keys(fields).length === 0) {
                general = INSTALLMENT_TEXTS.reviewData;
            }
            return { kind: "invalid", fields, general };
        }
        const message = describeApiError(error);
        this.toasts.show({ variant: "error", message });
        return { kind: "error", message };
    }

    private async reload(id: string): Promise<InstallmentPurchase | "gone" | null> {
        try {
            return await firstValueFrom(this.api.get(id));
        } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
                return "gone";
            }
            this.toasts.show({ variant: "error", message: describeApiError(error) });
            return null;
        }
    }
}
