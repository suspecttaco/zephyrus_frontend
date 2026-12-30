import { Injectable, inject } from "@angular/core";
import {
    ApiError,
    availableInCentsOf,
    categoryRejectionOf,
    describeApiError,
    isLimitRejection,
    type CategoryRejectionReason,
} from "@app/core/api";
import { ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { InstallmentActions } from "./installment-actions.service";
import type { EditPurchaseBody, EditPurchaseResult } from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_TEXTS } from "./installments-texts";

export type EditFailure =
    | { kind: "category"; reason: CategoryRejectionReason }
    | { kind: "invalid"; error: ApiError }
    | { kind: "advances"; minimumTotalInCents: number }
    | { kind: "credit"; availableInCents: number | null }
    | { kind: "debts-changed" }
    | { kind: "cancelled" }
    | { kind: "unidentified" }
    | { kind: "gone" }
    | { kind: "error"; message: string }
    | { kind: "busy" };

export type EditOutcome = { kind: "ok"; result: EditPurchaseResult } | EditFailure;

const CANCELLED = "the purchase is cancelled";
const UNIDENTIFIED = "the charged installments cannot be identified";

@Injectable({ providedIn: "root" })
export class InstallmentEdit {
    private readonly api = inject(InstallmentsApi);
    private readonly actions = inject(InstallmentActions);
    private readonly toasts = inject(ToastService);

    preview(id: string, body: EditPurchaseBody): Promise<EditOutcome> {
        return this.run(id, async () => ({
            kind: "ok",
            result: await firstValueFrom(this.api.previewEdit(id, body)),
        }));
    }

    save(id: string, body: EditPurchaseBody): Promise<EditOutcome> {
        return this.run(id, async () => {
            const result = await firstValueFrom(this.api.edit(id, body));
            this.toasts.show({ variant: "success", message: INSTALLMENT_TEXTS.purchaseUpdated });
            return { kind: "ok", result };
        });
    }

    private run(id: string, request: () => Promise<EditOutcome>): Promise<EditOutcome> {
        return this.actions.exclusive<EditOutcome>(
            id,
            async () => {
                try {
                    return await request();
                } catch (error) {
                    return this.failed(error);
                }
            },
            { kind: "busy" },
        );
    }

    private failed(error: unknown): EditFailure {
        if (!(error instanceof ApiError)) {
            return { kind: "error", message: describeApiError(error) };
        }
        if (error.status === 404) {
            return { kind: "gone" };
        }
        if (error.status === 403) {
            return { kind: "error", message: INSTALLMENT_TEXTS.editForbidden };
        }
        if (error.status === 422) {
            const reason = categoryRejectionOf(error);
            if (reason !== null) {
                return { kind: "category", reason };
            }
            if (error.details.some((detail) => detail.field.startsWith("debtAmounts"))) {
                return { kind: "debts-changed" };
            }
        }
        if (error.status === 409 && !isLimitRejection(error)) {
            const conflict = this.conflict(error);
            if (conflict !== null) {
                return conflict;
            }
        }
        if (error.status === 400) {
            return error.details.length > 0
                ? { kind: "invalid", error }
                : { kind: "error", message: INSTALLMENT_TEXTS.reviewData };
        }
        return { kind: "error", message: describeApiError(error) };
    }

    private conflict(error: ApiError): EditFailure | null {
        if (error.code === "credit_limit_exceeded") {
            return { kind: "credit", availableInCents: availableInCentsOf(error) };
        }
        for (const detail of error.details) {
            if (detail.reason === "advances_exceed_total" && detail.minimumTotalInCents !== undefined) {
                return { kind: "advances", minimumTotalInCents: detail.minimumTotalInCents };
            }
            // La deuda culpable se señala al releer: solo así se sabe cuánto lleva cobrado.
            if (detail.reason === "amount_below_collected" || detail.reason === "debts_exceed_total") {
                return { kind: "debts-changed" };
            }
            if (detail.message === CANCELLED) {
                return { kind: "cancelled" };
            }
            if (detail.message === UNIDENTIFIED) {
                return { kind: "unidentified" };
            }
        }
        return null;
    }
}
