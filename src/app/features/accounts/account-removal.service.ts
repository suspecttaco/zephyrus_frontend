import { Injectable, inject } from "@angular/core";
import { ApiError, describeApiError, isLimitRejection } from "@app/core/api";
import { ConfirmDialogService, ModalOutcome, ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountsApi } from "./accounts-api.service";
import { ACCOUNT_TEXTS } from "./accounts-texts";

export type RemovalOutcome = "removed" | "gone" | "kept";

@Injectable({ providedIn: "root" })
export class AccountRemoval {
    private readonly api = inject(AccountsApi);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly outcome = inject(ModalOutcome);

    async run(account: { id: string; name: string }): Promise<RemovalOutcome> {
        const accepted = await this.confirm.confirm({
            title: ACCOUNT_TEXTS.deleteTitle(account.name),
            message: ACCOUNT_TEXTS.deleteMessage,
            confirmLabel: ACCOUNT_TEXTS.deleteConfirm,
            destructive: true,
            icon: "delete",
        });
        if (!accepted) {
            return "kept";
        }
        try {
            await firstValueFrom(this.api.remove(account.id));
            this.toasts.show({ variant: "success", message: ACCOUNT_TEXTS.deleted });
            this.outcome.emit({ type: "account-removed", id: account.id });
            return "removed";
        } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
                this.toasts.show({ variant: "warning", message: ACCOUNT_TEXTS.deleteGone });
                this.outcome.emit({ type: "account-removed", id: account.id });
                return "gone";
            }
            const message =
                error instanceof ApiError && error.status === 409 && !isLimitRejection(error)
                    ? ACCOUNT_TEXTS.deleteBlocked(account.name)
                    : describeApiError(error);
            this.toasts.show({ variant: "error", message });
            return "kept";
        }
    }
}
