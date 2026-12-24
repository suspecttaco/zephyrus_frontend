import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { ACCOUNT_TEXTS } from "./account-texts";
import { ResendVerificationComponent } from "./resend-verification.component";
import { VerificationRefresh } from "./verification-refresh.service";

@Component({
    selector: "zx-email-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ResendVerificationComponent],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <p
            class="flex items-center gap-gutter-xs font-label text-label-lg"
            [class]="verified() ? 'text-on-surface-variant' : 'text-on-surface'"
            data-testid="email-status"
        >
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">{{
                verified() ? "verified" : "mail"
            }}</span>
            <span>{{ verified() ? texts.verified : texts.unverified }}</span>
        </p>
        @if (!verified()) {
            <zx-resend-verification />
        }
    `,
})
export class EmailStatusComponent {
    private readonly auth = inject(AuthService);
    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly verified = computed(() => this.auth.user()?.emailVerified !== false);

    constructor() {
        inject(VerificationRefresh);
    }
}
