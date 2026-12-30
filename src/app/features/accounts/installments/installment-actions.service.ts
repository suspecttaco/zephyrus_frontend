import { Injectable, inject, signal } from "@angular/core";
import {
    ApiError,
    describeApiError,
    groupFieldErrors,
    translateValidationMessage,
    isLimitRejection,
    categoryRejectionOf,
} from "@app/core/api";
import { CATEGORY_FIELD_TEXTS } from "@app/core/categories";
import { ConfirmDialogService, formatMoney, ToastService } from "@app/shared";
import { firstValueFrom, type Observable } from "rxjs";
import {
    canReschedule,
    type AdvanceInstallmentsBody,
    type InstallmentPurchase,
    type PostingChange,
} from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_MESSAGES, INSTALLMENT_TEXTS, NO_CUT_OFF_REASON, RESCHEDULE_CONFLICTS } from "./installments-texts";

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

export type PostingOutcome =
    | { kind: "ok"; change: PostingChange }
    | { kind: "conflict"; purchase: InstallmentPurchase | null; message: string }
    | { kind: "invalid" }
    | { kind: "archived-category" }
    | { kind: "gone" }
    | { kind: "error"; message: string }
    | { kind: "busy" };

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
                    return this.failed(error, purchase.id);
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

    previewPosting(purchase: InstallmentPurchase, postedDate: string): Promise<PostingOutcome> {
        return this.posting(purchase.id, () => this.api.previewPostingDate(purchase.id, postedDate));
    }

    async changePosting(purchase: InstallmentPurchase, postedDate: string): Promise<PostingOutcome> {
        const outcome = await this.posting(purchase.id, () => this.api.changePostingDate(purchase.id, postedDate));
        if (outcome.kind === "ok") {
            this.toasts.show({ variant: "success", message: INSTALLMENT_TEXTS.postingSaved });
        }
        return outcome;
    }

    private posting(id: string, request: () => Observable<PostingChange>): Promise<PostingOutcome> {
        return this.exclusive<PostingOutcome>(
            id,
            async () => {
                try {
                    return { kind: "ok", change: await firstValueFrom(request()) };
                } catch (error) {
                    return this.postingFailed(error, id);
                }
            },
            { kind: "busy" },
        );
    }

    private async postingFailed(error: unknown, id: string): Promise<PostingOutcome> {
        if (error instanceof ApiError && error.status === 404) {
            this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
            return { kind: "gone" };
        }
        if (error instanceof ApiError && error.status === 400 && groupFieldErrors(error).has("postedDate")) {
            return { kind: "invalid" };
        }
        const category = error instanceof ApiError && error.status === 422 ? categoryRejectionOf(error) : null;
        if (category === "category_archived") {
            return { kind: "archived-category" };
        }
        if (category !== null) {
            return { kind: "error", message: CATEGORY_FIELD_TEXTS[category] };
        }
        if (error instanceof ApiError && error.status === 409 && !isLimitRejection(error)) {
            const reason = groupFieldErrors(error).get("installmentPurchase")?.[0] ?? "";
            const message = RESCHEDULE_CONFLICTS[reason] ?? describeApiError(error);
            const current = await this.reload(id);
            if (current === "gone") {
                this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
                return { kind: "gone" };
            }
            // Si la recarga quita el botón, el panel desaparece y el motivo solo queda en el aviso.
            if (current !== null && (!canReschedule(current) || reason === NO_CUT_OFF_REASON)) {
                this.toasts.show({ variant: "warning", message });
            }
            return { kind: "conflict", purchase: current, message };
        }
        return { kind: "error", message: describeApiError(error) };
    }

    // Un solo cambio a la vez por compra, también entre la edición y las acciones del detalle.
    async exclusive<T>(id: string, run: () => Promise<T>, whenBusy: T): Promise<T> {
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

    private async failed(error: unknown, id: string): Promise<ActionOutcome> {
        if (error instanceof ApiError && error.status === 404) {
            this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
            return { kind: "gone" };
        }
        if (error instanceof ApiError && error.status === 409 && !isLimitRejection(error)) {
            const current = await this.reload(id);
            if (current === "gone") {
                this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
                return { kind: "gone" };
            }
            if (current === null) {
                return { kind: "kept" };
            }
            this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.alreadyClosed });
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
        if (error instanceof ApiError && error.status === 409 && !isLimitRejection(error)) {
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
