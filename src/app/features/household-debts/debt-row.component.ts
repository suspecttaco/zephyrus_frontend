import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import type { HouseholdDebt } from "@app/core/household-debts";
import {
    DatePipe,
    DebtDueLineComponent,
    formatDate,
    formatMoney,
    MoneyPipe,
    NOW,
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
    imports: [DatePipe, DebtDueLineComponent, DebtStatusComponent, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block min-w-0" },
    template: `
        <a
            class="flex min-w-0 flex-col gap-gutter-sm rounded-md border border-outline-variant bg-surface p-gutter-md transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [routerLink]="['/deudas', debt().id]"
            data-testid="debt-link"
        >
            <span class="flex min-w-0 flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                <span class="flex min-w-0 flex-col gap-1">
                    <span class="flex flex-wrap items-center gap-gutter-sm">
                        <span
                            class="min-w-0 font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                            data-testid="debt-pair"
                            >{{ texts.pair(debtor(), creditor()) }}</span
                        >
                        <zx-debt-status [status]="debt().status" />
                    </span>
                    <span
                        class="font-body text-body-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="debt-concept"
                        >{{ debt().concept }}</span
                    >
                    @if (debt().status === "DISPUTED" && debt().dispute; as dispute) {
                        <span
                            class="font-label text-label-sm text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="debt-reason"
                            >{{ texts.reason(shortReason(dispute.reason)) }}</span
                        >
                    }
                    @if (open() && debt().dueDate !== null) {
                        <zx-debt-due-line
                            class="font-label text-label-sm text-on-surface-variant"
                            [dueDate]="debt().dueDate"
                            [open]="true"
                        />
                    }
                    @if (!collected()) {
                        <span
                            class="font-label text-label-sm text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="debt-date"
                            >{{ closedText() ?? (debt().createdAt | zxDate) }}</span
                        >
                    }
                </span>
                <span class="flex shrink-0 items-center justify-between gap-gutter-sm sm:justify-end">
                    <span
                        class="font-mono text-title-md font-medium tabular-nums"
                        [class]="amountTone()"
                        data-testid="debt-pending"
                        [zxValueFlash]="debt().remainingInCents"
                        >{{ debt().remainingInCents | zxMoney }}</span
                    >
                    <span class="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true"
                        >chevron_right</span
                    >
                </span>
            </span>
            @if (collected()) {
                <span class="flex flex-col gap-1 pt-1" data-testid="debt-progress">
                    <span
                        class="block h-2 w-full overflow-hidden rounded-full bg-surface-container"
                        role="progressbar"
                        aria-valuemin="0"
                        aria-valuemax="100"
                        [attr.aria-valuenow]="percent()"
                        [attr.aria-label]="texts.progressLabel"
                    >
                        <span
                            class="zx-bar-fill block h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                            [style.width.%]="percent()"
                        ></span>
                    </span>
                    <span class="flex items-center justify-between gap-gutter-sm">
                        <span
                            class="min-w-0 font-mono text-label-md font-normal tabular-nums text-on-surface-variant"
                            data-testid="debt-collected"
                            >{{ collectedText() }}</span
                        >
                        <span
                            class="shrink-0 font-label text-label-sm text-on-surface-variant"
                            data-testid="debt-date"
                            >{{ closedText() ?? (debt().createdAt | zxDate) }}</span
                        >
                    </span>
                </span>
            }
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
    protected readonly open = computed(() => this.debt().status === "ACTIVE" || this.debt().status === "DISPUTED");
    protected readonly collected = computed(() => this.debt().collectedInCents > 0);
    protected readonly percent = computed(() => {
        const { collectedInCents, amountInCents } = this.debt();
        return amountInCents > 0 ? Math.min(100, (collectedInCents / amountInCents) * 100) : 0;
    });
    protected readonly collectedText = computed(() =>
        this.texts.collectedOf(formatMoney(this.debt().collectedInCents), formatMoney(this.debt().amountInCents)),
    );
    protected readonly amountTone = computed(() =>
        this.debtor().isMe ? "text-error" : this.creditor().isMe ? "text-success" : "text-on-surface",
    );
    protected readonly closedText = computed(() => {
        const debt = this.debt();
        if (debt.settledAt) {
            return this.texts.settledOn(this.dateOf(debt.settledAt));
        }
        return debt.cancelledAt ? this.texts.cancelledOn(this.dateOf(debt.cancelledAt)) : null;
    });

    protected dateOf(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected shortReason(reason: string): string {
        return reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT).trimEnd()}…` : reason;
    }
}
