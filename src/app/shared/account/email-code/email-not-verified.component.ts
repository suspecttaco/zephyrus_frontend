import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { AlertComponent } from "../../alert/alert.component";
import { VerificationRefresh } from "../verification-refresh.service";
import { CODE_TEXTS } from "./email-code-texts";

@Component({
    selector: "zx-email-not-verified",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent],
    host: { class: "flex min-w-0 flex-col gap-gutter-sm", "data-testid": "email-not-verified" },
    template: `
        <zx-alert variant="warning">
            <span class="[overflow-wrap:anywhere]">{{ message() }}</span>
        </zx-alert>
        <ng-content />
        <p class="font-label text-label-md text-on-surface-variant">{{ texts.wrongAddress }}</p>
    `,
})
export class EmailNotVerifiedComponent {
    readonly message = input.required<string>();
    protected readonly texts = CODE_TEXTS;

    constructor() {
        inject(VerificationRefresh);
    }
}
