import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { ACCOUNT_TEXTS } from "./account-texts";
import type { EmailCooldown } from "./email-cooldown.service";

@Component({
    selector: "zx-email-send-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block empty:hidden" },
    template: `
        <div
            class="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface-variant"
            aria-live="polite"
            aria-atomic="false"
        >
            @switch (cooldown().kind()) {
                @case ("sent") {
                    <p class="zx-error-msg text-on-surface">{{ sentText() }}</p>
                    @if (cooldown().active()) {
                        <p aria-live="off">
                            {{ texts.resendIn }}
                            <span class="tabular-nums" data-testid="cooldown-clock">{{
                                cooldown().countdown.clock()
                            }}</span>.
                        </p>
                    }
                }
                @case ("limited") {
                    @if (cooldown().active()) {
                        <p class="zx-error-msg text-on-surface">
                            {{ texts.limited }}
                            <span class="tabular-nums" aria-live="off" data-testid="cooldown-clock">{{
                                cooldown().countdown.clock()
                            }}</span>.
                        </p>
                    }
                }
            }
            @if (cooldown().kind() && !cooldown().active()) {
                <p class="sr-only">{{ cooldown().countdown.announcement() }}</p>
            }
        </div>
    `,
})
export class EmailSendStatusComponent {
    readonly cooldown = input.required<EmailCooldown>();
    readonly sentText = input.required<string>();
    protected readonly texts = ACCOUNT_TEXTS;
}
