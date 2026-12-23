import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import {
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    formatTime,
    MoneyPipe,
    SkeletonComponent,
    TIME_ZONE,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { MovementsPagerComponent } from "../movements/movements-pager.component";
import type { LoanPayment, LoanPaymentPage } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";
import { personOf } from "./person";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-loan-payments",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        MovementsPagerComponent,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            aria-labelledby="loan-payments-heading"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <div class="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                <h2 id="loan-payments-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.paymentsTitle }}
                </h2>
                @if (state().data; as page) {
                    <span
                        class="font-label text-label-md text-on-surface-variant tabular-nums"
                        data-testid="payments-total"
                        >{{ texts.paymentsTotal(page.total) }}</span
                    >
                }
            </div>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data; as page) {
                @if (page.data.length === 0) {
                    <zx-empty-state
                        icon="receipt_long"
                        [title]="texts.paymentsEmpty"
                        [message]="texts.paymentsEmptyMessage"
                    />
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.paymentsRegion">
                        @for (item of page.data; track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                [style.--zx-index]="stagger(index)"
                                data-testid="payment-row"
                            >
                                <span class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                                        texts.paidBy(nameOf(item))
                                    }}</span>
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        texts.afterPayment(money(item.remainingAfterInCents))
                                    }}</span>
                                    <span class="font-label text-label-md text-on-surface-variant"
                                        >{{ item.createdAt | zxDate }} · {{ timeOf(item.createdAt) }}</span
                                    >
                                </span>
                                <span
                                    class="font-mono text-title-md font-medium tabular-nums text-on-surface sm:text-right"
                                    data-testid="payment-amount"
                                    [zxValueFlash]="item.amountInCents"
                                    >{{ item.amountInCents | zxMoney }}</span
                                >
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-movements-pager
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [label]="texts.paymentsPagination"
                            (pageChange)="pageChange.emit($event)"
                        />
                    }
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
            }
        </section>
    `,
})
export class LoanPaymentsComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly timeZone = inject(TIME_ZONE);

    readonly state = input.required<BlockState<LoanPaymentPage>>();
    readonly retry = output();
    readonly pageChange = output<number>();

    protected readonly texts = LI_TEXTS.loanDetail;
    protected readonly me = computed(() => this.auth.user()?.id ?? null);

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected nameOf(payment: LoanPayment): string {
        return personOf(payment.paidBy, this.me(), this.directory).name;
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected timeOf(value: string): string {
        return formatTime(value, { timeZone: this.timeZone });
    }
}
