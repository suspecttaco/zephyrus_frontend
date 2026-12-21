import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    effect,
    inject,
    input,
    output,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    modalLink,
    MoneyPipe,
    NOW,
    TIME_ZONE,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import type { CardPayment, CardPaymentPage } from "../cutoffs/cutoff-model";
import { clampPage, type CycleParams } from "../cutoffs/cutoff-params";
import { CutoffsApi } from "../cutoffs/cutoffs-api.service";
import { CUTOFF_TEXTS } from "../cutoffs/cutoffs-texts";
import { MovementsPagerComponent } from "../movements/movements-pager.component";
import { CardListSkeletonComponent } from "./card-list-skeleton.component";
import { CARD_TEXTS } from "./card-texts";

const PAGE_SIZE = 20;
const MAX_STAGGER = 6;

@Component({
    selector: "zx-card-payments-tab",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardListSkeletonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        MovementsPagerComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        @if (error() !== null) {
            @if (errorStatus() === 404) {
                <zx-error-state [error]="error()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/cuentas">{{ accountTexts.backToList }}</a>
                </zx-error-state>
            } @else {
                <zx-error-state [error]="error()" (retry)="retry()" />
            }
        } @else if (payments(); as history) {
            @if (history.data.length === 0) {
                <zx-empty-state
                    icon="payments"
                    [title]="texts.historyEmptyTitle"
                    [message]="canWrite() ? texts.historyEmptyMessage : texts.historyEmptyReaderMessage"
                >
                    @if (canWrite() && hasDebt()) {
                        <a
                            [class]="primaryClasses"
                            [routerLink]="payLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            >{{ accountTexts.payCard }}</a
                        >
                    }
                </zx-empty-state>
            } @else {
                <section
                    class="overflow-hidden rounded-lg border border-outline-variant bg-surface max-md:flex max-md:flex-col max-md:gap-gutter-sm max-md:p-gutter-md"
                    aria-labelledby="payments-title"
                >
                    <div
                        class="md:flex md:flex-wrap md:items-center md:justify-between md:gap-gutter-md md:border-b md:border-outline-variant md:p-gutter-xl"
                    >
                        <div class="md:flex md:flex-col md:gap-gutter-xs">
                            <h2
                                #heading
                                id="payments-title"
                                tabindex="-1"
                                class="font-title text-title-lg text-on-surface focus:outline-none md:font-headline md:text-headline-md"
                            >
                                {{ texts.historyTitle }}
                            </h2>
                            <span
                                class="font-label text-label-md text-on-surface-variant tabular-nums max-md:hidden"
                                aria-live="polite"
                                data-testid="payments-count"
                                >{{ cardTexts.paymentsCount(history.total) }}</span
                            >
                        </div>
                        @if (canWrite() && hasDebt()) {
                            <a
                                class="inline-flex min-h-11 items-center gap-gutter-xs rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-md:hidden"
                                [routerLink]="payLink()"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="pay-card"
                            >
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">payments</span>
                                <span>{{ accountTexts.payCard }}</span>
                            </a>
                        }
                    </div>
                    @for (key of [contentKey()]; track key) {
                        <ul
                            role="list"
                            class="zx-content-in m-0 list-none divide-y divide-outline-variant p-0 transition-opacity duration-base"
                            [class.opacity-60]="loading()"
                            [attr.aria-busy]="loading() ? 'true' : null"
                            [attr.aria-label]="texts.historyRegion"
                        >
                            @for (payment of history.data; track payment.id; let i = $index) {
                                <li
                                    class="zx-item-in flex items-center justify-between gap-gutter-sm py-gutter-sm md:gap-gutter-md md:px-gutter-xl md:py-gutter-md"
                                    [style.--zx-index]="stagger(i)"
                                >
                                    <div class="flex min-w-0 flex-col md:gap-gutter-xs">
                                        <span
                                            class="block font-title text-title-md text-on-surface [overflow-wrap:anywhere] md:font-label md:text-label-lg"
                                            >{{ title(payment) }}</span
                                        >
                                        <span
                                            class="block font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere] md:font-label md:text-label-sm"
                                            ><span class="max-md:hidden">{{
                                                cardTexts.paymentTransferFrom(origin(payment), date(payment))
                                            }}</span
                                            ><span class="md:hidden">{{
                                                cardTexts.paymentFromCompact(origin(payment), date(payment))
                                            }}</span></span
                                        >
                                    </div>
                                    <span
                                        class="shrink-0 whitespace-nowrap font-mono text-title-md text-success tabular-nums md:text-mono-md"
                                    >
                                        <span class="sr-only">{{ texts.paymentOf(money(payment.amountInCents)) }}</span>
                                        <span aria-hidden="true">+{{ payment.amountInCents | zxMoney }}</span>
                                    </span>
                                </li>
                            }
                        </ul>
                    }
                    @if (history.totalPages > 1) {
                        <div
                            class="flex items-center justify-center gap-gutter-sm border-t border-outline-variant bg-surface-container-low p-gutter-md md:justify-end md:px-gutter-xl"
                            data-testid="payments-footer"
                        >
                            <zx-movements-pager
                                [page]="history.page"
                                [totalPages]="history.totalPages"
                                [busy]="loading()"
                                (pageChange)="goToPage($event)"
                            />
                        </div>
                    }
                </section>
            }
        } @else {
            <zx-card-list-skeleton />
        }
    `,
})
export class CardPaymentsTabComponent {
    private readonly api = inject(CutoffsApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private attempt = 0;
    private focusOnArrival = false;

    readonly accountId = input.required<string>();
    readonly canWrite = input(false);
    readonly hasDebt = input(false);
    readonly params = input.required<CycleParams>();
    readonly reloadToken = input(0);
    readonly paramsChange = output<CycleParams>();
    readonly paramsReplace = output<CycleParams>();

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly cardTexts = CARD_TEXTS;
    protected readonly accountTexts = ACCOUNT_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly payments = signal<CardPaymentPage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly contentKey = signal("");
    private readonly reloads = signal(0);

    constructor() {
        effect(() => {
            const id = this.accountId();
            const { page } = this.params();
            this.reloads();
            this.reloadToken();
            untracked(() => void this.load(id, page));
        });
    }

    protected errorStatus(): number {
        const error = this.error();
        return error instanceof ApiError ? error.status : 0;
    }

    protected payLink() {
        return modalLink("tarjeta", this.accountId(), "pagar");
    }

    protected origin(payment: CardPayment): string {
        return (
            this.accounts()?.find((account) => account.id === payment.sourceAccountId)?.name ??
            CUTOFF_TEXTS.otherAccount
        );
    }

    protected title(payment: CardPayment): string {
        const description = payment.description.trim();
        return description === "" ? CARD_TEXTS.paymentTitleFallback(this.origin(payment)) : description;
    }

    protected date(payment: CardPayment): string {
        return formatDate(payment.date, { now: this.now(), timeZone: this.timeZone }, "short");
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected goToPage(page: number): void {
        if (this.loading()) {
            return;
        }
        this.focusOnArrival = true;
        this.paramsChange.emit({ ...this.params(), page });
    }

    protected retry(): void {
        this.error.set(null);
        this.payments.set(null);
        this.reloads.update((value) => value + 1);
    }

    private async load(id: string, page: number): Promise<void> {
        const current = ++this.attempt;
        this.loading.set(true);
        this.error.set(null);
        const names = this.accounts() === null ? this.loadAccounts() : Promise.resolve();
        try {
            const data = await firstValueFrom(this.api.payments(id, { page, limit: PAGE_SIZE }));
            await names;
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(page, data.totalPages);
            if (target !== page) {
                this.paramsReplace.emit({ ...this.params(), page: target });
                return;
            }
            this.payments.set(data);
            this.contentKey.set(`${id}:${String(page)}`);
            this.loading.set(false);
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                this.heading()?.nativeElement.focus();
            }
        } catch (error) {
            if (current === this.attempt) {
                this.payments.set(null);
                this.error.set(error);
                this.loading.set(false);
                this.focusOnArrival = false;
            }
        }
    }

    private async loadAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch {
            this.accounts.set([]);
        }
    }
}
