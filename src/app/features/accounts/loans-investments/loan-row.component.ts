import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import {
    AvatarComponent,
    DatePipe,
    formatMoney,
    MoneyPipe,
    ProgressBarComponent,
    ValueFlashDirective,
} from "@app/shared";
import { LoanStatusComponent } from "./loan-status.component";
import { progressOf, type Loan } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";
import { personOf } from "./person";

@Component({
    selector: "zx-loan-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        DatePipe,
        LoanStatusComponent,
        MoneyPipe,
        ProgressBarComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <a
            class="flex min-h-11 flex-col gap-gutter-sm rounded px-gutter-sm py-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
            [class.bg-surface-container-low]="mine()"
            [routerLink]="['/prestamos', loan().id]"
            data-testid="loan-link"
        >
            <span class="flex min-w-0 flex-1 items-start gap-gutter-md">
                <span class="flex shrink-0 -space-x-2" aria-hidden="true">
                    <zx-avatar
                        size="sm"
                        [name]="lender().known ? lender().name : null"
                        [tone]="lender().known ? 'primary' : 'neutral'"
                    />
                    <zx-avatar
                        size="sm"
                        [name]="borrower().known ? borrower().name : null"
                        [tone]="borrower().known ? 'primary' : 'neutral'"
                    />
                </span>
                <span class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                    <span
                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="loan-title"
                        >{{ texts.title(lender().name, borrower().name, loan().description) }}</span
                    >
                    <span class="flex flex-wrap items-center gap-gutter-xs">
                        <zx-loan-status [status]="loan().status" />
                    </span>
                    <span class="flex flex-col gap-gutter-xs" data-testid="loan-progress">
                        <zx-progress-bar
                            [label]="texts.progressLabel"
                            [value]="progress().percent"
                            [valueText]="paidText()"
                        />
                        <span class="font-label text-label-md text-on-surface-variant">{{ paidText() }}</span>
                    </span>
                    <span class="font-label text-label-md text-on-surface-variant" data-testid="loan-initial">{{
                        texts.initial(initialText())
                    }}</span>
                    <span class="font-label text-label-md text-on-surface-variant" data-testid="loan-date">{{
                        loan().date | zxDate
                    }}</span>
                </span>
            </span>
            <span
                class="pl-12 font-mono text-mono-md tabular-nums text-on-surface sm:shrink-0 sm:pl-0 sm:text-right"
                data-testid="loan-remaining"
                [zxValueFlash]="loan().remainingInCents"
            >
                @if (loan().status === "PAID") {
                    {{ texts.paidBadgeAmount(initialText()) }}
                } @else {
                    {{ loan().remainingInCents | zxMoney }}
                }
            </span>
        </a>
    `,
})
export class LoanRowComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly loan = input.required<Loan>();

    protected readonly texts = LI_TEXTS.loans;
    protected readonly lender = computed(() =>
        personOf(this.loan().lenderId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly borrower = computed(() =>
        personOf(this.loan().borrowerId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly mine = computed(() => this.lender().isMe || this.borrower().isMe);
    protected readonly progress = computed(() => progressOf(this.loan()));
    protected readonly initialText = computed(() => formatMoney(this.loan().amountInCents));
    protected readonly paidText = computed(() =>
        this.texts.paidOf(formatMoney(this.progress().paid), formatMoney(this.progress().total)),
    );
}
