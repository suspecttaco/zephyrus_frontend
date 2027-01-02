import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    ErrorStateComponent,
    formatMoney,
    modalLink,
    MoneyPipe,
    SkeletonComponent,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import type { ContactReceivable } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";

const LABEL = "m-0 font-label text-label-md font-normal text-on-surface-variant";
const COLLECT =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";

@Component({
    selector: "zx-contact-receivable-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, MoneyPipe, RouterLink, SkeletonComponent, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            style="--zx-index: 1"
            [attr.aria-label]="texts.summaryRegion"
            [attr.aria-busy]="state().status === 'loading'"
        >
            @if (state().status === "error") {
                <zx-error-state
                    [compact]="true"
                    [error]="state().error"
                    [message]="texts.summaryFailed"
                    (retry)="retry.emit()"
                />
            } @else if (state().data; as view) {
                @if (view.count > 0) {
                    <div class="zx-content-in flex flex-col gap-gutter-md">
                        <div class="flex flex-wrap items-end justify-between gap-gutter-md">
                            <div class="flex min-w-0 flex-col gap-1">
                                <h2 id="owes-heading" [class]="label">{{ texts.owesTitle }}</h2>
                                <span
                                    class="w-fit max-w-full rounded-sm font-mono text-headline-md font-medium tabular-nums text-on-surface [overflow-wrap:anywhere]"
                                    data-testid="owes-total"
                                    [zxValueFlash]="view.remainingInCents"
                                    >{{ view.remainingInCents | zxMoney }}</span
                                >
                                <span
                                    class="font-label text-label-md tabular-nums text-on-surface-variant"
                                    data-testid="owes-count"
                                    >{{ summaryTexts.openDebts(view.count) }}</span
                                >
                                @if (view.dueNowInCents !== view.remainingInCents) {
                                    <span
                                        class="font-label text-label-md text-on-surface-variant"
                                        data-testid="owes-due-now"
                                        >{{ summaryTexts.dueNow(money(view.dueNowInCents)) }}</span
                                    >
                                }
                            </div>
                            @if (canWrite()) {
                                <a
                                    [class]="primaryClasses"
                                    [routerLink]="allLink()"
                                    [relativeTo]="null"
                                    queryParamsHandling="preserve"
                                    data-testid="collect-all-debts"
                                    ><span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                        >payments</span
                                    ><span>{{ bulk.open }}</span></a
                                >
                            }
                        </div>
                        <div class="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm">
                            <h3 [class]="label">{{ texts.byAccount }}</h3>
                            <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" data-testid="by-account">
                                @for (account of view.byAccount; track account.accountId) {
                                    <li class="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs">
                                        <div class="flex min-w-[8rem] flex-1 flex-col">
                                            <a
                                                class="inline-flex min-h-11 w-fit max-w-full items-center rounded-sm font-label text-body-md text-primary [overflow-wrap:anywhere] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                [routerLink]="['/cuentas', account.accountId]"
                                                >{{ account.accountName }}</a
                                            >
                                            <span
                                                class="font-label text-label-sm tabular-nums text-on-surface-variant"
                                                data-testid="account-debts"
                                                >{{ detail(account) }}</span
                                            >
                                        </div>
                                        <div class="ml-auto flex items-center gap-gutter-md">
                                            <span
                                                class="rounded-sm font-mono text-body-md tabular-nums text-on-surface"
                                                [zxValueFlash]="account.remainingInCents"
                                                >{{ account.remainingInCents | zxMoney }}</span
                                            >
                                            @if (canWrite() && view.byAccount.length > 1) {
                                                <a
                                                    [class]="rowClasses"
                                                    [routerLink]="accountLink(account.accountId)"
                                                    [relativeTo]="null"
                                                    queryParamsHandling="preserve"
                                                    data-testid="collect-account"
                                                    [attr.aria-label]="bulk.openOf(account.accountName)"
                                                    >{{ bulk.open }}</a
                                                >
                                            }
                                        </div>
                                    </li>
                                }
                            </ul>
                        </div>
                    </div>
                } @else {
                    <div class="flex flex-col gap-1">
                        <h2 id="owes-heading" [class]="label">{{ texts.owesTitle }}</h2>
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="owes-nothing">
                            {{ texts.owesNothing }}
                        </p>
                    </div>
                }
            } @else {
                <zx-skeleton kind="card" [rows]="2" />
            }
        </section>
    `,
})
export class ContactReceivableCardComponent {
    readonly state = input.required<BlockState<ContactReceivable>>();
    readonly contactId = input.required<string>();
    readonly canWrite = input(false);
    readonly retry = output();

    protected readonly texts = PEOPLE_TEXTS.detail;
    protected readonly summaryTexts = PEOPLE_TEXTS.summary;
    protected readonly bulk = PEOPLE_TEXTS.bulk;
    protected readonly label = LABEL;
    protected readonly primaryClasses = `${COLLECT} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;
    protected readonly rowClasses = `${COLLECT} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
    protected readonly allLink = computed(() => modalLink("contacto", this.contactId(), "cobrar"));

    protected accountLink(accountId: string) {
        return modalLink("contacto", this.contactId(), "cobrar", { cuenta: accountId });
    }

    protected detail(account: ContactReceivable["byAccount"][number]): string {
        const count = this.bulk.accountDebts(account.count);
        return account.dueNowInCents === account.remainingInCents
            ? count
            : `${count} · ${this.bulk.accountDueNow(formatMoney(account.dueNowInCents))}`;
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }
}
