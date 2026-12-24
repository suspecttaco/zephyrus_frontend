import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { ApiClient, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AlertComponent } from "../alert/alert.component";
import { ButtonComponent } from "../button/button.component";
import { firstValueFrom } from "rxjs";
import { ACCOUNT_TEXTS } from "./account-texts";
import { EmailCooldowns } from "./email-cooldown.service";
import { EmailSendStatusComponent } from "./email-send-status.component";
import { requestEmail } from "./request-email";

@Component({
    selector: "zx-resend-verification",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, EmailSendStatusComponent],
    host: { class: "flex min-w-0 flex-col gap-gutter-sm" },
    template: `
        @if (error(); as message) {
            <zx-alert variant="error">{{ message }}</zx-alert>
        }
        <zx-email-send-status [cooldown]="cooldown()" [sentText]="texts.verificationSent" />
        <div class="flex flex-wrap items-center gap-gutter-sm">
            <button
                zxButton
                variant="secondary"
                type="button"
                data-testid="resend-verification"
                [blocked]="cooldown().active()"
                [loading]="sending()"
                [loadingLabel]="texts.resending"
                (click)="resend()"
            >
                {{ texts.resend }}
            </button>
            <ng-content />
        </div>
    `,
})
export class ResendVerificationComponent {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly cooldowns = inject(EmailCooldowns);

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly cooldown = computed(() => this.cooldowns.get("verify", this.auth.user()?.id ?? null));
    protected readonly sending = signal(false);
    protected readonly error = signal<string | null>(null);

    protected async resend(): Promise<void> {
        const cooldown = this.cooldown();
        if (this.sending() || cooldown.active()) {
            return;
        }
        this.sending.set(true);
        this.error.set(null);
        const failure = await requestEmail(cooldown, () =>
            firstValueFrom(this.api.post("/auth/email-verification", { body: {} })),
        );
        this.error.set(failure && describeApiError(failure));
        this.sending.set(false);
    }
}
