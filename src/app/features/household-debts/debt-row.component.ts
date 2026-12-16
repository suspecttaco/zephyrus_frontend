import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import type { HouseholdDebt } from "@app/core/household-debts";
import {
    AvatarComponent,
    DatePipe,
    formatDate,
    formatMoney,
    MoneyPipe,
    NOW,
    ProgressBarComponent,
    TIME_ZONE,
    ValueFlashDirective,
} from "@app/shared";
import { DebtStatusComponent } from "./debt-status-badge.component";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf } from "./people";

const REASON_LIMIT = 80;

@Component({
    selector: "zx-debt-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        DatePipe,
        DebtStatusComponent,
        MoneyPipe,
        ProgressBarComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <a
            class="flex flex-col gap-gutter-sm rounded px-gutter-sm py-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
            [class.bg-surface-container-low]="mine()"
            [routerLink]="['/deudas', debt().id]"
            data-testid="debt-link"
        >
            <span class="flex min-w-0 flex-1 items-start gap-gutter-md">
                <span class="flex shrink-0 -space-x-2" aria-hidden="true">
                    <zx-avatar
                        size="sm"
                        [name]="debtor().known ? debtor().name : null"
                        [tone]="debtor().known ? 'primary' : 'neutral'"
                    />
                    <zx-avatar
                        size="sm"
                        [name]="creditor().known ? creditor().name : null"
                        [tone]="creditor().known ? 'primary' : 'neutral'"
                    />
                </span>
                <span class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                    <span
                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="debt-pair"
                        >{{ texts.pair(debtor(), creditor()) }}</span
                    >
                    <span
                        class="font-label text-label-lg text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="debt-concept"
                        >{{ debt().concept }}</span
                    >
                    <span class="flex flex-wrap items-center gap-gutter-xs">
                        <zx-debt-status [status]="debt().status" />
                    </span>
                    @if (debt().collectedInCents > 0) {
                        <span class="flex flex-col gap-gutter-xs" data-testid="debt-progress">
                            <zx-progress-bar [label]="texts.progressLabel" [value]="percent()" />
                            <span class="font-label text-label-md text-on-surface-variant">{{ collectedText() }}</span>
                        </span>
                    }
                    @if (debt().status === "DISPUTED" && debt().dispute; as dispute) {
                        <span
                            class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="debt-reason"
                            >{{ texts.reason(shortReason(dispute.reason)) }}</span
                        >
                    }
                    <span
                        class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="debt-date"
                    >
                        @if (debt().settledAt; as settled) {
                            {{ texts.settledOn(dateOf(settled)) }}
                        } @else if (debt().cancelledAt; as cancelled) {
                            {{ texts.cancelledOn(dateOf(cancelled)) }}
                        } @else {
                            {{ debt().createdAt | zxDate }}
                        }
                    </span>
                </span>
            </span>
            <span
                class="pl-12 font-mono text-mono-md tabular-nums text-on-surface sm:shrink-0 sm:pl-0 sm:text-right"
                data-testid="debt-pending"
                [zxValueFlash]="debt().remainingInCents"
                >{{ debt().remainingInCents | zxMoney }}</span
            >
        </a>
    `,
})
export class DebtRowComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly debt = input.required<HouseholdDebt>();

    protected readonly texts = DEBT_TEXTS;
    protected readonly debtor = computed(() =>
        personOf(this.debt().debtorUserId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly creditor = computed(() =>
        personOf(this.debt().creditorUserId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly mine = computed(() => this.debtor().isMe || this.creditor().isMe);
    protected readonly percent = computed(() => {
        const { collectedInCents, amountInCents } = this.debt();
        return amountInCents > 0 ? (collectedInCents / amountInCents) * 100 : 0;
    });
    protected readonly collectedText = computed(() =>
        this.texts.collectedOf(formatMoney(this.debt().collectedInCents), formatMoney(this.debt().amountInCents)),
    );

    protected dateOf(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected shortReason(reason: string): string {
        return reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT).trimEnd()}…` : reason;
    }
}
