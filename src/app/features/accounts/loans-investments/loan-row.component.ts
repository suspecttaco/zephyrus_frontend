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
            class="flex min-h-11 flex-col gap-gutter-md rounded-md border border-outline-variant bg-surface-container-low p-gutter-md transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
            [routerLink]="['/prestamos', loan().id]"
            data-testid="loan-link"
        >
            <span class="flex min-w-0 max-w-2xl flex-1 items-start gap-gutter-md">
                <span class="flex shrink-0 items-center -space-x-2" aria-hidden="true">
                    @for (person of [lender(), borrower()]; track $index) {
                        <zx-avatar
                            size="row"
                            [class]="person.known ? '' : 'border border-outline-variant'"
                            [name]="person.known ? person.name : null"
                            [tone]="person.known ? 'primary' : 'muted'"
                        />
                    }
                </span>
                <span class="flex min-w-0 flex-1 flex-col gap-1">
                    <span
                        class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="loan-title"
                        >{{ texts.title(lender().name, borrower().name, loan().description) }}</span
                    >
                    <span class="flex items-center gap-gutter-xs">
                        <zx-loan-status [status]="loan().status" />
                    </span>
                    <span class="mt-1 block" data-testid="loan-progress">
                        <zx-progress-bar
                            [slim]="true"
                            [label]="texts.progressLabel"
                            [value]="progress().percent"
                            [valueText]="paidText()"
                        />
                    </span>
                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums">
                        <span data-testid="loan-paid">{{ paidText() }}</span> ·
                        <span data-testid="loan-initial">{{ texts.initial(initialText()) }}</span> ·
                        <span data-testid="loan-date">{{ loan().date | zxDate }}</span>
                    </span>
                </span>
            </span>
            <span
                class="shrink-0 font-mono text-title-md font-medium tabular-nums text-on-surface"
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
    protected readonly progress = computed(() => progressOf(this.loan()));
    protected readonly initialText = computed(() => formatMoney(this.loan().amountInCents));
    protected readonly paidText = computed(() =>
        this.texts.paidOf(formatMoney(this.progress().paid), formatMoney(this.progress().total)),
    );
}
