import { Injectable, inject, signal } from "@angular/core";
import {
    ApiError,
    availableInCentsOf,
    describeApiError,
    groupFieldErrors,
    isFundsErrorCode,
    translateValidationMessage,
} from "@app/core/api";
import { ConfirmDialogService, addCivilDays, formatMoney, ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isUnknownResult } from "../cutoffs/cutoff-model";
import { fundsMessage, type Movement } from "../movements/movement-model";
import { RecurringApi } from "./recurring-api.service";
import {
    buildFixBody,
    postedRangeError,
    type ConfirmBody,
    type Confirmation,
    type Occurrence,
} from "./recurring-model";
import { RECURRING_MESSAGES, RECURRING_TEXTS } from "./recurring-texts";

export type PaymentOutcome =
    | { kind: "ok"; confirmation: Confirmation }
    | { kind: "funds"; notice: string; field: string; availableInCents: number | null }
    | { kind: "conflict" }
    | { kind: "gone" }
    | { kind: "invalid"; fields: Record<string, string>; general: string | null }
    | { kind: "forbidden"; message: string }
    | { kind: "unknown" }
    | { kind: "busy" }
    | { kind: "error"; message: string };

export type ResolveOutcome = { kind: "confirmed"; occurrence: Occurrence } | { kind: "not-confirmed" };

export type RemoveOutcome =
    { kind: "removed" } | { kind: "gone" } | { kind: "kept" } | { kind: "error"; message: string };

export type FixOutcome =
    | { kind: "ok"; movement: Movement }
    | { kind: "invalid"; message: string }
    | { kind: "gone" }
    | { kind: "busy" }
    | { kind: "error"; message: string };

const BODY_FIELDS = ["occurrenceDate", "paidAt", "postedDate", "amountInCents", "description"];

@Injectable({ providedIn: "root" })
export class RecurringPayments {
    private readonly api = inject(RecurringApi);
    private readonly confirmDialog = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly confirming = signal<ReadonlySet<string>>(new Set());
    private readonly removing = signal<ReadonlySet<string>>(new Set());
    private readonly fixing = signal<ReadonlySet<string>>(new Set());

    isConfirming(paymentId: string, occurrenceDate: string): boolean {
        return this.confirming().has(`${paymentId}:${occurrenceDate}`);
    }

    async confirm(
        payment: { id: string; name: string },
        body: ConfirmBody,
        accountName: string | null,
    ): Promise<PaymentOutcome> {
        const key = `${payment.id}:${body.occurrenceDate}`;
        if (this.confirming().has(key)) {
            return { kind: "busy" };
        }
        this.confirming.update((keys) => new Set(keys).add(key));
        try {
            const confirmation = await firstValueFrom(this.api.confirm(payment.id, body));
            this.toasts.show({
                variant: "success",
                message: RECURRING_TEXTS.confirmedToast(payment.name, formatMoney(confirmation.movement.amountInCents)),
            });
            return { kind: "ok", confirmation };
        } catch (error) {
            return this.failedConfirm(error, accountName);
        } finally {
            this.confirming.update((keys) => {
                const next = new Set(keys);
                next.delete(key);
                return next;
            });
        }
    }

    async occurrenceOn(paymentId: string, date: string): Promise<Occurrence | null> {
        const page = await firstValueFrom(
            this.api.occurrences({ from: date, to: addCivilDays(date, 1), paymentId, page: 1, limit: 100 }),
        );
        return page.data.find((item) => item.date === date) ?? null;
    }

    async resolveUnknown(paymentId: string, occurrenceDate: string): Promise<ResolveOutcome> {
        try {
            const occurrence = await this.occurrenceOn(paymentId, occurrenceDate);
            return occurrence?.status === "CONFIRMED" && occurrence.posting !== null
                ? { kind: "confirmed", occurrence }
                : { kind: "not-confirmed" };
        } catch {
            return { kind: "not-confirmed" };
        }
    }

    isRemoving(paymentId: string): boolean {
        return this.removing().has(paymentId);
    }

    async remove(payment: { id: string; name: string }): Promise<RemoveOutcome> {
        if (this.removing().has(payment.id)) {
            return { kind: "kept" };
        }
        this.removing.update((ids) => new Set(ids).add(payment.id));
        try {
            const accepted = await this.confirmDialog.confirm({
                title: RECURRING_TEXTS.removeTitle(payment.name),
                message: RECURRING_TEXTS.removeMessage,
                confirmLabel: RECURRING_TEXTS.removeConfirm,
                cancelLabel: RECURRING_TEXTS.removeKeep,
                destructive: true,
                icon: "delete",
            });
            if (!accepted) {
                return { kind: "kept" };
            }
            try {
                await firstValueFrom(this.api.remove(payment.id));
                this.toasts.show({ variant: "success", message: RECURRING_TEXTS.removed });
                return { kind: "removed" };
            } catch (error) {
                if (error instanceof ApiError && error.status === 404) {
                    this.toasts.show({ variant: "info", message: RECURRING_TEXTS.removedAlready });
                    return { kind: "gone" };
                }
                const message = describeApiError(error);
                this.toasts.show({ variant: "error", message });
                return { kind: "error", message };
            }
        } finally {
            this.removing.update((ids) => {
                const next = new Set(ids);
                next.delete(payment.id);
                return next;
            });
        }
    }

    isFixing(movementId: string): boolean {
        return this.fixing().has(movementId);
    }

    async fixPosting(accountId: string, movementId: string, paidDate: string, postedDate: string): Promise<FixOutcome> {
        if (this.fixing().has(movementId)) {
            return { kind: "busy" };
        }
        const range = postedRangeError(paidDate, postedDate);
        if (range !== null) {
            return { kind: "invalid", message: range };
        }
        this.fixing.update((ids) => new Set(ids).add(movementId));
        try {
            const current = await firstValueFrom(this.api.getMovement(accountId, movementId));
            const movement = await firstValueFrom(
                this.api.updateMovement(accountId, movementId, buildFixBody(current, postedDate)),
            );
            this.toasts.show({ variant: "success", message: RECURRING_TEXTS.postingFixed });
            return { kind: "ok", movement };
        } catch (error) {
            if (error instanceof ApiError) {
                if (error.status === 404) {
                    return { kind: "gone" };
                }
                if (error.status === 400) {
                    return { kind: "invalid", message: RECURRING_TEXTS.postedRange };
                }
                return { kind: "error", message: describeApiError(error) };
            }
            return { kind: "error", message: describeApiError(error) };
        } finally {
            this.fixing.update((ids) => {
                const next = new Set(ids);
                next.delete(movementId);
                return next;
            });
        }
    }

    private failedConfirm(error: unknown, accountName: string | null): PaymentOutcome {
        if (!(error instanceof ApiError) || isUnknownResult(error)) {
            return { kind: "unknown" };
        }
        if (error.status === 409) {
            if (isFundsErrorCode(error.code)) {
                const funds = fundsMessage(error, accountName);
                return {
                    kind: "funds",
                    notice: funds?.notice ?? describeApiError(error),
                    field: funds?.field ?? RECURRING_TEXTS.amountInvalid,
                    availableInCents: availableInCentsOf(error),
                };
            }
            if (error.code === "conflict") {
                return { kind: "conflict" };
            }
        }
        if (error.status === 404) {
            return { kind: "gone" };
        }
        if (error.status === 403) {
            return { kind: "forbidden", message: describeApiError(error) };
        }
        if (error.status === 400) {
            const fields: Record<string, string> = {};
            let general: string | null = null;
            for (const [field, messages] of groupFieldErrors(error)) {
                const text = [
                    ...new Set(
                        messages.map((message) => translateValidationMessage(field, message, RECURRING_MESSAGES)),
                    ),
                ].join(" ");
                if (BODY_FIELDS.includes(field)) {
                    fields[field] = text;
                } else {
                    general = RECURRING_TEXTS.reviewData;
                }
            }
            if (Object.keys(fields).length === 0 && general === null) {
                fields["postedDate"] = RECURRING_TEXTS.postedRange;
            }
            return { kind: "invalid", fields, general };
        }
        return { kind: "error", message: describeApiError(error) };
    }
}
