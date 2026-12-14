import { Injectable, inject, signal } from "@angular/core";
import {
    ApiError,
    availableInCentsOf,
    describeApiError,
    groupFieldErrors,
    isFundsErrorCode,
    translateValidationMessage,
} from "@app/core/api";
import { formatMoney, ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { chargedDebt } from "../account-model";
import { fundsMessage } from "../movements/movement-model";
import { isUnknownResult, type CardPaymentResult, type CreateCardPaymentBody } from "./cutoff-model";
import { CutoffsApi } from "./cutoffs-api.service";
import { CUTOFF_MESSAGES, CUTOFF_TEXTS } from "./cutoffs-texts";

export type PaymentOutcome =
    | { kind: "ok"; result: CardPaymentResult }
    | { kind: "funds"; notice: string; field: string; availableInCents: number | null }
    | { kind: "conflict" }
    | { kind: "gone" }
    | { kind: "invalid"; fields: Record<string, string>; general: string | null }
    | { kind: "forbidden"; message: string }
    | { kind: "unknown" }
    | { kind: "busy" }
    | { kind: "error"; message: string };

const BODY_FIELDS = ["sourceAccountId", "amountInCents", "description", "date"];

@Injectable({ providedIn: "root" })
export class CardPayments {
    private readonly api = inject(CutoffsApi);
    private readonly toasts = inject(ToastService);
    private readonly inFlight = signal<ReadonlySet<string>>(new Set());

    isBusy(cardId: string): boolean {
        return this.inFlight().has(cardId);
    }

    async register(
        card: { id: string; name: string },
        body: CreateCardPaymentBody,
        originName: string | null,
    ): Promise<PaymentOutcome> {
        if (this.isBusy(card.id)) {
            return { kind: "busy" };
        }
        this.inFlight.update((ids) => new Set(ids).add(card.id));
        try {
            const result = await firstValueFrom(this.api.pay(card.id, body));
            this.toasts.show({
                variant: "success",
                message: CUTOFF_TEXTS.paid(
                    formatMoney(result.payment.amountInCents),
                    card.name,
                    formatMoney(chargedDebt(result.card.balanceInCents)),
                ),
            });
            return { kind: "ok", result };
        } catch (error) {
            return this.failed(error, originName);
        } finally {
            this.inFlight.update((ids) => {
                const next = new Set(ids);
                next.delete(card.id);
                return next;
            });
        }
    }

    private failed(error: unknown, originName: string | null): PaymentOutcome {
        if (!(error instanceof ApiError)) {
            return { kind: "unknown" };
        }
        if (isUnknownResult(error)) {
            return { kind: "unknown" };
        }
        if (error.status === 409) {
            if (isFundsErrorCode(error.code)) {
                const funds = fundsMessage(error, originName);
                return {
                    kind: "funds",
                    notice: funds?.notice ?? describeApiError(error),
                    field: funds?.field ?? CUTOFF_TEXTS.amountInvalid,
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
                    ...new Set(messages.map((message) => translateValidationMessage(field, message, CUTOFF_MESSAGES))),
                ].join(" ");
                if (BODY_FIELDS.includes(field)) {
                    fields[field] = text;
                } else {
                    general = CUTOFF_TEXTS.reviewData;
                }
            }
            if (Object.keys(fields).length === 0) {
                general = CUTOFF_TEXTS.reviewData;
            }
            return { kind: "invalid", fields, general };
        }
        return { kind: "error", message: describeApiError(error) };
    }
}
