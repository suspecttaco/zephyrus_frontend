import { Injectable, inject, signal } from "@angular/core";
import { SupportApi, type EmailChangeBody, type PasswordLinkBody } from "@app/core/account-support/support-api.service";
import type { SupportRequest } from "@app/core/account-support/support-model";
import { describeApiError, toApiError } from "@app/core/api";
import { SingleFlight, type WriteOutcome } from "@app/core/api/write-outcome";
import { ConfirmDialogService, ToastService } from "@app/shared";
import { AdminAccess } from "../admin-access.service";
import { ADMIN_TEXTS } from "../admin-texts";

@Injectable()
export class SupportMutations {
    private readonly api = inject(SupportApi);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly access = inject(AdminAccess);
    private readonly flight = new SingleFlight();
    private readonly cancelling = signal<string | null>(null);

    readonly busyId = this.cancelling.asReadonly();

    sendPasswordLink(userId: string, body: PasswordLinkBody): Promise<WriteOutcome<SupportRequest>> {
        return this.flight.run(`link:${userId}`, () => this.api.sendPasswordLink(userId, body));
    }

    requestEmailChange(userId: string, body: EmailChangeBody): Promise<WriteOutcome<SupportRequest>> {
        return this.flight.run(`email:${userId}`, () => this.api.requestEmailChange(userId, body));
    }

    // Devuelve si hubo que recargar: cualquier respuesta del servidor deja la pantalla desactualizada.
    async cancel(request: SupportRequest): Promise<boolean> {
        const texts = ADMIN_TEXTS.support;
        const accepted = await this.confirm.confirm({
            title: texts.cancelTitle,
            message: texts.cancelMessage(request.user.email),
            confirmLabel: texts.cancelRequest,
            cancelLabel: texts.cancelKeep,
            destructive: true,
            icon: "cancel",
        });
        if (!accepted) {
            return false;
        }
        this.cancelling.set(request.id);
        const outcome = await this.flight.run(`cancel:${request.id}`, () => this.api.cancelRequest(request.id));
        this.cancelling.set(null);
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: texts.cancelled });
                break;
            case "missing":
            case "conflict":
                this.toasts.show({ variant: "warning", message: texts.alreadyClosed });
                break;
            case "forbidden":
                return (await this.access.handleForbidden()) === "still-admin";
            default: {
                const error = "error" in outcome ? toApiError(outcome.error) : null;
                const lost = error === null || error.status >= 500 || error.code === "network_error";
                this.toasts.show({ variant: "error", message: lost ? texts.cancelUnknown : describeApiError(error) });
            }
        }
        return true;
    }
}
