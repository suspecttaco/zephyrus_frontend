import type { AnimationCallbackEvent } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { CardDirective, formatMoney, leavePane, paneClass } from "@app/shared";
import type { PendingInstallment } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { InstallmentsListComponent } from "./installments-list.component";

export const FOLD_THRESHOLD = 2;
const PANEL_ID = "account-installments-panel";

@Component({
    selector: "zx-account-installments",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, InstallmentsListComponent],
    host: { class: "block" },
    template: `
        <section zxCard class="flex flex-col gap-gutter-md" aria-labelledby="account-installments">
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 id="account-installments" class="font-headline text-title-lg text-on-surface">
                    {{ texts.installmentsTitle }}
                </h2>
                @if (items().length > 0) {
                    <button
                        type="button"
                        class="inline-flex min-h-11 items-center gap-gutter-xs rounded px-gutter-sm font-label text-label-lg text-primary transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [attr.aria-expanded]="expanded() ? 'true' : 'false'"
                        [attr.aria-controls]="panelId"
                        data-testid="installments-toggle"
                        (click)="toggle()"
                    >
                        <span class="sr-only">{{ texts.installmentsTitle }}: </span>
                        <span class="tabular-nums text-on-surface">{{ summary() }}</span>
                        <span aria-hidden="true">{{
                            expanded() ? texts.hideInstallments : texts.showInstallments
                        }}</span>
                        <span
                            class="material-symbols-outlined text-title-md transition-transform duration-state-change motion-reduce:transition-none"
                            [class.rotate-180]="expanded()"
                            aria-hidden="true"
                            >expand_more</span
                        >
                    </button>
                }
            </div>
            <div class="grid" [id]="panelId">
                @if (expanded()) {
                    <div [class]="pane" (animate.leave)="leave($event)">
                        <div class="min-h-0">
                            <zx-installments-list
                                [items]="items()"
                                [total]="total()"
                                [accountId]="accountId()"
                                [canWrite]="canWrite()"
                                [showTotal]="false"
                            />
                        </div>
                    </div>
                }
            </div>
        </section>
    `,
})
export class AccountInstallmentsComponent {
    readonly items = input.required<readonly PendingInstallment[]>();
    readonly total = input.required<number>();
    readonly accountId = input("");
    readonly canWrite = input(false);

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly panelId = PANEL_ID;
    protected readonly pane = paneClass("forward");
    private readonly choice = signal<boolean | null>(null);
    protected readonly expanded = computed(() => this.choice() ?? this.items().length <= FOLD_THRESHOLD);
    protected readonly summary = computed(() => {
        return ACCOUNT_TEXTS.installmentsSummary(formatMoney(this.total()), this.items().length);
    });

    protected toggle(): void {
        this.choice.set(!this.expanded());
    }

    protected leave(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
