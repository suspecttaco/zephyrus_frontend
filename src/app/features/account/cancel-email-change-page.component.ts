import { ChangeDetectionStrategy, Component } from "@angular/core";
import { EMAIL_CHANGE_LINK_IMPORTS, EMAIL_CHANGE_LINK_TEMPLATE, EmailChangeLinkPage } from "./email-change-link-page";

export const CANCEL_EMAIL_CHANGE_TEXTS = {
    readyTitle: "¿Cancelar el cambio de correo?",
    readyBody: "Tu correo seguirá siendo el actual.",
    action: "Cancelar cambio",
    sendingTitle: "Cancelando…",
    doneTitle: "Cambio cancelado",
    failedTitle: "No pudimos cancelar el cambio",
    conflictTitle: "No pudimos cancelar el cambio",
    conflictBody: "La solicitud ya se cerró de otra forma.",
    maybeDone: "Puede que ya se hubiera cancelado.",
    advice: "Si no pediste este cambio, cambia tu contraseña.",
} as const;

@Component({
    selector: "zx-cancel-email-change-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [EMAIL_CHANGE_LINK_IMPORTS],
    host: { class: "block" },
    template: EMAIL_CHANGE_LINK_TEMPLATE,
})
export class CancelEmailChangePageComponent extends EmailChangeLinkPage<unknown> {
    protected readonly texts = CANCEL_EMAIL_CHANGE_TEXTS;

    protected request(token: string) {
        return this.api.cancelEmailChangeByToken(token);
    }

    protected linesFor(): readonly string[] {
        return [CANCEL_EMAIL_CHANGE_TEXTS.advice];
    }
}
