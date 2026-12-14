import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, input, output, viewChild } from "@angular/core";
import { DatePipe, EmptyStateComponent, formatMoney, MoneyPipe, PaginationComponent } from "@app/shared";
import type { CardPayment, CardPaymentPage } from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";
import { PayLinkComponent } from "./pay-link.component";

@Component({
    selector: "zx-payments-history",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, EmptyStateComponent, MoneyPipe, PaginationComponent, PayLinkComponent],
    host: { class: "block" },
    template: `
        @if (payments().data.length === 0) {
            <zx-empty-state
                icon="payments"
                [title]="texts.historyEmptyTitle"
                [message]="canWrite() ? texts.historyEmptyMessage : texts.historyEmptyReaderMessage"
            >
                @if (canWrite() && hasDebt()) {
                    <zx-pay-link [cardId]="cardId()" [cardName]="cardName()" [label]="texts.payCard" />
                }
            </zx-empty-state>
        } @else {
            <section class="flex flex-col gap-gutter-sm" aria-labelledby="payments-title">
                <div class="flex flex-col gap-gutter-xs">
                    <h2
                        #heading
                        id="payments-title"
                        tabindex="-1"
                        class="font-title text-title-lg text-on-surface focus:outline-none"
                    >
                        {{ texts.historyTitle }}
                    </h2>
                    <p class="font-label text-label-md text-on-surface-variant" aria-live="polite">
                        {{ texts.paymentsCount(payments().total) }}
                    </p>
                </div>
                @for (key of [contentKey()]; track key) {
                    <ul
                        role="list"
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0 transition-opacity duration-base"
                        [class.opacity-60]="busy()"
                        [attr.aria-busy]="busy() ? 'true' : null"
                        [attr.aria-label]="texts.historyRegion"
                    >
                        @for (payment of payments().data; track payment.id; let i = $index) {
                            <li
                                class="zx-item-in flex items-start gap-gutter-md py-gutter-md"
                                [style.--zx-index]="stagger(i)"
                            >
                                <span
                                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                                    aria-hidden="true"
                                >
                                    <span class="material-symbols-outlined text-title-md">payments</span>
                                </span>
                                <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                                    <span class="font-title text-title-md text-on-surface break-words">{{
                                        texts.paymentFrom(originName(payment))
                                    }}</span>
                                    <span class="font-label text-label-md text-on-surface-variant break-words">
                                        @if (payment.description.trim() !== "") {
                                            {{ payment.description }} ·
                                        }
                                        {{ payment.date | zxDate: "short" }}
                                    </span>
                                </div>
                                <span class="shrink-0 text-right font-mono text-mono-md tabular-nums text-on-surface">
                                    <span class="sr-only">{{ texts.paymentOf(money(payment.amountInCents)) }}</span>
                                    <span aria-hidden="true">−{{ payment.amountInCents | zxMoney }}</span>
                                </span>
                            </li>
                        }
                    </ul>
                }
                @if (payments().totalPages > 1) {
                    <zx-pagination
                        [page]="payments().page"
                        [totalPages]="payments().totalPages"
                        [busy]="busy()"
                        [label]="texts.historyPagination"
                        (pageChange)="pageChange.emit($event)"
                    />
                }
            </section>
        }
    `,
})
export class PaymentsHistoryComponent {
    readonly payments = input.required<CardPaymentPage>();
    readonly names = input<ReadonlyMap<string, string>>(new Map());
    readonly cardId = input.required<string>();
    readonly cardName = input("");
    readonly canWrite = input(false);
    readonly hasDebt = input(false);
    readonly busy = input(false);
    readonly contentKey = input("");
    readonly pageChange = output<number>();

    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");

    protected readonly texts = CUTOFF_TEXTS;

    focusHeading(): void {
        this.heading()?.nativeElement.focus();
    }

    protected originName(payment: CardPayment): string {
        return this.names().get(payment.sourceAccountId) ?? CUTOFF_TEXTS.otherAccount;
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
