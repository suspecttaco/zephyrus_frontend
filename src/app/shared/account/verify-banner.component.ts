import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { leaveItem } from "../overlay/pane-animation";
import { ACCOUNT_TEXTS } from "./account-texts";
import { ResendVerificationComponent } from "./resend-verification.component";
import { VerificationRefresh } from "./verification-refresh.service";

export const BANNER_KEY = "zx.verify-banner";

@Component({
    selector: "zx-verify-banner",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ResendVerificationComponent],
    // Sin aviso no debe quedar un hueco en la columna de la página.
    host: { class: "contents" },
    template: `
        @if (visible()) {
            <section
                class="zx-content-in flex items-start gap-gutter-md rounded-lg border border-outline-variant bg-warning-container p-gutter-md text-on-warning-container sm:px-gutter-lg"
                aria-labelledby="verify-banner-title"
                data-testid="verify-banner"
                (animate.leave)="leave($event)"
            >
                <span class="material-symbols-outlined text-title-lg max-sm:hidden" aria-hidden="true">mail</span>
                <div class="flex min-w-0 flex-1 flex-col gap-gutter-sm">
                    <div class="flex flex-col gap-gutter-xs">
                        <h2 id="verify-banner-title" class="font-label text-title-md">{{ texts.bannerTitle }}</h2>
                        <p class="text-body-md text-pretty [overflow-wrap:anywhere]">{{ texts.bannerBody(email()) }}</p>
                    </div>
                    <zx-resend-verification>
                        <button
                            type="button"
                            class="inline-flex min-h-11 items-center rounded px-gutter-md font-label text-label-lg underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            (click)="dismiss()"
                        >
                            {{ texts.bannerDismiss }}
                        </button>
                    </zx-resend-verification>
                </div>
            </section>
        }
    `,
})
export class VerifyBannerComponent {
    private readonly auth = inject(AuthService);
    private readonly storage = inject(DOCUMENT).defaultView?.sessionStorage;
    private readonly dismissed = signal(this.storage?.getItem(BANNER_KEY) === "off");

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly leave = leaveItem;
    protected readonly email = computed(() => this.auth.user()?.email ?? "");
    protected readonly visible = computed(() => this.auth.user()?.emailVerified === false && !this.dismissed());

    constructor() {
        inject(VerificationRefresh);
    }

    protected dismiss(): void {
        this.dismissed.set(true);
        this.storage?.setItem(BANNER_KEY, "off");
    }
}
