import { Injectable, inject } from "@angular/core";
import { ApiError, describeApiError } from "@app/core/api";
import { ConfirmDialogService, formatMoney, ModalOutcome, ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import {
    CATEGORY_LABELS,
    movementConflictMessage,
    movementDeletePolicy,
    TYPE_LABELS,
    type Movement,
} from "./movement-model";
import { MovementsApi } from "./movements-api.service";
import { MOVEMENT_TEXTS } from "./movements-texts";

export type RemoveOutcome = "deleted" | "cancelled" | "blocked" | "failed";

function labelOf(movement: Movement): string {
    const description = movement.description.trim();
    if (description !== "") {
        return description;
    }
    return movement.category ? CATEGORY_LABELS[movement.category] : TYPE_LABELS[movement.type];
}

@Injectable({ providedIn: "root" })
export class MovementActions {
    private readonly api = inject(MovementsApi);
    private readonly dialog = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly outcome = inject(ModalOutcome);
    private readonly running = new Set<string>();

    async remove(movement: Movement): Promise<RemoveOutcome> {
        if (!movementDeletePolicy(movement).canDelete) {
            return "blocked";
        }
        if (this.running.has(movement.id)) {
            return "cancelled";
        }
        this.running.add(movement.id);
        try {
            const confirmed = await this.dialog.confirm({
                title: MOVEMENT_TEXTS.deleteTitle,
                message: MOVEMENT_TEXTS.deleteMessage(labelOf(movement), formatMoney(movement.amountInCents)),
                confirmLabel: MOVEMENT_TEXTS.deleteConfirm,
                cancelLabel: MOVEMENT_TEXTS.deleteCancel,
                destructive: true,
            });
            if (!confirmed) {
                return "cancelled";
            }
            await firstValueFrom(this.api.remove(movement.accountId, movement.id));
            this.toasts.show({ variant: "success", message: MOVEMENT_TEXTS.deleted });
            this.outcome.emit({ type: "movement-removed", id: movement.id });
            return "deleted";
        } catch (error) {
            this.toasts.show({ variant: "error", message: this.errorText(error) });
            return "failed";
        } finally {
            this.running.delete(movement.id);
        }
    }

    private errorText(error: unknown): string {
        const conflict = movementConflictMessage(error, "delete");
        if (conflict !== null) {
            return conflict;
        }
        if (error instanceof ApiError && error.status === 404) {
            return MOVEMENT_TEXTS.deleteGone;
        }
        return error instanceof ApiError ? describeApiError(error) : MOVEMENT_TEXTS.deleteFailed;
    }
}
