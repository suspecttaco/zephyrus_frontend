import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { formatStamp } from "@app/core/account-support/support-model";
import type { components } from "@app/core/api";
import { NOW, TIME_ZONE } from "@app/shared/format/clock";
import { EMAIL_CHANGE_LINK_IMPORTS, EMAIL_CHANGE_LINK_TEMPLATE, EmailChangeLinkPage } from "./email-change-link-page";

export const CONFIRM_EMAIL_CHANGE_TEXTS = {
    readyTitle: "Confirma tu correo nuevo",
    readyBody: "Al confirmar, programamos el cambio. Tu correo actual recibe un aviso y puede cancelarlo.",
    action: "Confirmar correo",
    sendingTitle: "Confirmando…",
    doneTitle: "Correo confirmado",
    failedTitle: "No pudimos confirmar tu correo",
    conflictTitle: "Ese correo ya está en uso",
    conflictBody: "Otra cuenta lo está usando. Pide ayuda de nuevo con otro correo.",
    maybeDone: "",
    appliesFrom: (stamp: string) => `El cambio se aplicará a partir del ${stamp}.`,
    afterNotice:
        "Avisaremos a tu correo anterior y habrá al menos 24 horas desde ese aviso antes de aplicar el cambio.",
    nextStep: "Cuando se aplique, te llegará un enlace para poner tu contraseña.",
} as const;

@Component({
    selector: "zx-confirm-email-change-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [EMAIL_CHANGE_LINK_IMPORTS],
    host: { class: "block" },
    template: EMAIL_CHANGE_LINK_TEMPLATE,
})
export class ConfirmEmailChangePageComponent extends EmailChangeLinkPage<
    components["schemas"]["EmailChangeConfirmation"]
> {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = CONFIRM_EMAIL_CHANGE_TEXTS;

    protected request(token: string) {
        return this.api.confirmEmailChange(token);
    }

    protected linesFor({ appliesAt }: components["schemas"]["EmailChangeConfirmation"]): readonly string[] {
        const first =
            appliesAt === null
                ? CONFIRM_EMAIL_CHANGE_TEXTS.afterNotice
                : CONFIRM_EMAIL_CHANGE_TEXTS.appliesFrom(
                      formatStamp(appliesAt, { now: this.now(), timeZone: this.timeZone }),
                  );
        return [first, CONFIRM_EMAIL_CHANGE_TEXTS.nextStep];
    }
}
