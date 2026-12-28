import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import { OwnEmailChangeService } from "@app/core/account-support/own-email-change.service";
import { formatStamp, type OwnEmailChange } from "@app/core/account-support/support-model";
import { describeApiError } from "@app/core/api";
import { filter } from "rxjs";
import { ButtonComponent } from "../button/button.component";
import { ConfirmDialogService } from "../dialog/confirm-dialog.service";
import { NOW, TIME_ZONE } from "../format/clock";
import { leaveItem } from "../overlay/pane-animation";
import { ToastService } from "../toast/toast.service";

export const EMAIL_CHANGE_BANNER_TEXTS = {
    title: "Hay un cambio de correo en curso",
    request: (email: string) => `Alguien de soporte pidió cambiar tu correo a ${email}.`,
    awaiting: "Está pendiente de confirmarse.",
    scheduled: (stamp: string) => `Se aplicará a partir del ${stamp}.`,
    notNotified: "En cuanto te enviemos el aviso correrán 24 horas.",
    cancel: "Cancelar cambio",
    cancelling: "Cancelando…",
    confirmTitle: "¿Cancelar el cambio de correo?",
    confirmMessage: "Tu correo seguirá siendo el actual. Si lo necesitas, habrá que pedirlo de nuevo.",
    keep: "Volver",
    cancelled: "Cambio de correo cancelado",
    gone: "Ya no había un cambio pendiente",
} as const;

@Component({
    selector: "zx-email-change-banner",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    // Sin aviso no debe quedar un hueco sobre la vista.
    host: { class: "grid empty:hidden" },
    template: `
        @if (pending(); as change) {
            <section
                class="zx-content-in min-w-0 pb-gutter-md"
                role="region"
                [attr.aria-label]="texts.title"
                data-testid="email-change-banner"
                (animate.leave)="leave($event)"
            >
                <div
                    class="mx-auto flex w-full max-w-6xl flex-col gap-gutter-md rounded-lg border border-outline-variant bg-warning-container p-gutter-md text-on-warning-container sm:flex-row sm:items-center sm:px-gutter-lg"
                >
                    <div class="flex min-w-0 flex-1 items-start gap-gutter-md">
                        <span class="material-symbols-outlined shrink-0 text-title-lg" aria-hidden="true"
                            >gpp_maybe</span
                        >
                        <div class="flex min-w-0 flex-col gap-gutter-xs" role="status">
                            <p class="m-0 font-label text-title-md">{{ texts.title }}</p>
                            <p class="m-0 text-body-md text-pretty [overflow-wrap:anywhere]">
                                {{ texts.request(change.newEmailMasked) }} {{ state(change) }}
                            </p>
                            @if (failure(); as message) {
                                <p
                                    class="zx-error-msg m-0 text-body-md text-error"
                                    role="alert"
                                    data-testid="email-change-error"
                                    (animate.leave)="leave($event)"
                                >
                                    {{ message }}
                                </p>
                            }
                        </div>
                    </div>
                    <button
                        zxButton
                        type="button"
                        variant="secondary"
                        class="shrink-0"
                        [loading]="cancelling()"
                        [loadingLabel]="texts.cancelling"
                        (click)="cancel()"
                    >
                        {{ texts.cancel }}
                    </button>
                </div>
            </section>
        }
    `,
})
export class EmailChangeBannerComponent {
    private readonly service = inject(OwnEmailChangeService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly document = inject(DOCUMENT);

    protected readonly texts = EMAIL_CHANGE_BANNER_TEXTS;
    protected readonly leave = leaveItem;
    protected readonly pending = computed(() => this.service.pending());
    protected readonly cancelling = signal(false);
    protected readonly failure = signal<string | null>(null);

    constructor() {
        const destroyed = inject(DestroyRef);
        const { document } = this;
        const navigation = inject(Router)
            .events.pipe(filter((event) => event instanceof NavigationEnd))
            .subscribe(() => {
                void this.service.refresh("navigate");
            });
        const returned = () => {
            if (document.visibilityState === "visible") {
                void this.service.refresh("return");
            }
        };
        document.addEventListener("visibilitychange", returned);
        destroyed.onDestroy(() => {
            navigation.unsubscribe();
            document.removeEventListener("visibilitychange", returned);
        });
        void this.service.refresh("enter");
    }

    protected state(change: OwnEmailChange): string {
        if (change.status !== "SCHEDULED") {
            return this.texts.awaiting;
        }
        return change.appliesAt === null
            ? this.texts.notNotified
            : this.texts.scheduled(formatStamp(change.appliesAt, { now: this.now(), timeZone: this.timeZone }));
    }

    protected async cancel(): Promise<void> {
        const accepted = await this.confirm.confirm({
            title: this.texts.confirmTitle,
            message: this.texts.confirmMessage,
            confirmLabel: this.texts.cancel,
            cancelLabel: this.texts.keep,
            icon: "cancel",
        });
        if (!accepted) {
            return;
        }
        this.cancelling.set(true);
        this.failure.set(null);
        const outcome = await this.service.cancel();
        this.cancelling.set(false);
        if (outcome.kind !== "failed") {
            // El botón desaparece con el aviso y el foco no puede quedarse en él.
            this.document.getElementById("contenido")?.focus({ preventScroll: true });
        }
        switch (outcome.kind) {
            case "cancelled":
                this.toasts.show({ variant: "success", message: this.texts.cancelled });
                break;
            case "gone":
                this.toasts.show({ variant: "warning", message: this.texts.gone });
                break;
            case "failed":
                this.failure.set(describeApiError(outcome.error));
                break;
        }
    }
}
