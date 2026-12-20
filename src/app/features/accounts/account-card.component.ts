import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    formatMoney,
    modalLink,
    MoneyPipe,
    ProgressBarComponent,
    ValueFlashDirective,
    type ProgressVariant,
} from "@app/shared";
import { chargedDebt, isCredit, usagePercent, type Account, type DueBadge } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const LINK = `inline-flex min-h-11 items-center justify-center rounded px-gutter-xs font-label text-label-md text-primary whitespace-nowrap hover:underline ${FOCUS}`;
const PAY = `inline-flex min-h-11 items-center justify-center rounded border border-primary px-gutter-md font-label text-label-md text-primary whitespace-nowrap transition-colors duration-state-change hover:bg-primary-container ${FOCUS}`;
const ICON_ACTION = `inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors duration-state-change ${FOCUS}`;
const WARNING_PERCENT = 90;

@Component({
    selector: "zx-account-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, MoneyPipe, NgTemplateOutlet, ProgressBarComponent, RouterLink, ValueFlashDirective],
    host: { class: "block transition-colors duration-state-change hover:bg-surface-container-low" },
    template: `
        @if (credit()) {
            <article
                class="flex flex-col gap-gutter-sm px-gutter-md py-gutter-md sm:px-gutter-lg lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,auto)_auto] lg:items-center lg:gap-gutter-md"
                [attr.aria-labelledby]="titleId()"
            >
                <div class="flex items-start justify-between gap-gutter-sm lg:contents">
                    <div class="flex min-w-0 flex-col gap-gutter-xs lg:order-1">
                        <div class="flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs">
                            <h3
                                [id]="titleId()"
                                tabindex="-1"
                                class="rounded font-title text-title-md text-on-surface [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {{ account().name }}
                            </h3>
                            @if (due(); as badge) {
                                <div class="zx-content-in" data-testid="due-badge">
                                    <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                                </div>
                            }
                        </div>
                        <span class="font-label text-label-md text-on-surface-variant tabular-nums">{{
                            cutOffLine()
                        }}</span>
                    </div>
                    <div class="flex shrink-0 flex-col text-right lg:order-3">
                        <span
                            class="rounded-sm font-mono text-title-lg tabular-nums [overflow-wrap:anywhere]"
                            [class]="amountClass()"
                            [zxValueFlash]="main().cents"
                            [zxValueFlashKey]="'account:' + account().id"
                            data-testid="account-amount"
                            >{{ main().cents | zxMoney }}</span
                        >
                        <span class="font-label text-label-sm text-on-surface-variant">{{ main().caption }}</span>
                    </div>
                </div>
                <div class="flex min-w-0 flex-col gap-gutter-xs lg:order-2">
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <span
                            class="font-label text-label-md tabular-nums"
                            [class]="percent() >= warningPercent ? 'text-warning' : 'text-on-surface-variant'"
                            >{{ texts.usage(percent()) }}</span
                        >
                        <span class="font-mono text-mono-md text-on-surface-variant tabular-nums">{{
                            account().creditLimitInCents | zxMoney
                        }}</span>
                    </div>
                    <zx-progress-bar
                        [label]="texts.usageLabel"
                        [value]="percent()"
                        [variant]="usageVariant()"
                        [valueText]="texts.usage(percent())"
                    />
                </div>
                <div class="flex flex-wrap items-center gap-x-gutter-xs lg:order-4 lg:justify-end">
                    @if (canPay()) {
                        <a
                            [class]="payClasses"
                            [routerLink]="['/cortes', account().id, 'pagar']"
                            [queryParams]="{ origen: 'cuenta' }"
                            data-testid="account-pay-link"
                            [attr.aria-label]="texts.payOf(account().name)"
                            >{{ texts.payShort }}</a
                        >
                    } @else {
                        <a
                            [class]="linkClasses"
                            [routerLink]="cutoffsLink()"
                            data-testid="account-cutoffs-link"
                            [attr.aria-label]="texts.cutoffsOf(account().name)"
                            >{{ texts.cutoffsShort }}</a
                        >
                    }
                    <ng-container [ngTemplateOutlet]="common" />
                </div>
            </article>
        } @else {
            <article
                class="flex flex-wrap items-center justify-between gap-x-gutter-md gap-y-gutter-xs px-gutter-md py-gutter-sm sm:px-gutter-lg"
                [attr.aria-labelledby]="titleId()"
            >
                <div class="flex min-w-0 flex-1 basis-40 flex-col">
                    <h3
                        [id]="titleId()"
                        tabindex="-1"
                        class="rounded font-title text-title-md text-on-surface [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        {{ account().name }}
                    </h3>
                    <span class="font-label text-label-md text-on-surface-variant">{{ main().caption }}</span>
                </div>
                <div class="flex flex-wrap items-center justify-end gap-x-gutter-sm">
                    <span
                        class="rounded-sm font-mono text-title-lg tabular-nums [overflow-wrap:anywhere]"
                        [class]="amountClass()"
                        [zxValueFlash]="main().cents"
                        [zxValueFlashKey]="'account:' + account().id"
                        data-testid="account-amount"
                        >{{ main().cents | zxMoney }}</span
                    >
                    <div class="flex items-center gap-x-gutter-xs">
                        <ng-container [ngTemplateOutlet]="common" />
                    </div>
                </div>
            </article>
        }
        <ng-template #common>
            <a
                [class]="linkClasses"
                [routerLink]="['/cuentas', account().id]"
                [attr.aria-label]="texts.detailOf(account().name)"
                >{{ texts.detail }}</a
            >
            @if (canWrite()) {
                <a
                    [class]="editClasses"
                    [routerLink]="editLink()"
                    [relativeTo]="null"
                    queryParamsHandling="preserve"
                    [attr.aria-label]="texts.editAccount(account().name)"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                </a>
                <button
                    type="button"
                    [class]="removeClasses"
                    [attr.aria-label]="texts.deleteAccount(account().name)"
                    (click)="remove.emit(account())"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                </button>
            }
        </ng-template>
    `,
})
export class AccountCardComponent {
    readonly account = input.required<Account>();
    readonly canWrite = input(false);
    readonly due = input<DueBadge | null>(null);
    readonly remove = output<Account>();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly warningPercent = WARNING_PERCENT;
    protected readonly linkClasses = LINK;
    protected readonly payClasses = PAY;
    protected readonly editClasses = `${ICON_ACTION} text-on-surface-variant hover:bg-surface-container hover:text-on-surface`;
    protected readonly removeClasses = `${ICON_ACTION} text-error hover:bg-error-container`;

    protected readonly titleId = computed(() => `zx-account-${this.account().id}`);
    protected readonly credit = computed(() => isCredit(this.account().type));
    protected readonly editLink = computed(() => modalLink("cuenta", this.account().id, "editar"));
    protected readonly canPay = computed(
        () => this.canWrite() && isCredit(this.account().type) && chargedDebt(this.account().balanceInCents) > 0,
    );
    protected readonly cutoffsLink = computed(() =>
        this.account().cutOffDay === null ? ["/cortes"] : ["/cortes", this.account().id],
    );
    protected readonly percent = computed(() =>
        usagePercent(this.account().creditLimitInCents, this.account().availableCreditInCents),
    );
    protected readonly usageVariant = computed((): ProgressVariant => {
        const percent = this.percent();
        return percent >= 100 ? "exceeded" : percent >= WARNING_PERCENT ? "warning" : "normal";
    });
    protected readonly main = computed(() => {
        const { type, balanceInCents } = this.account();
        if (!isCredit(type)) {
            return { cents: balanceInCents, caption: ACCOUNT_TEXTS.availableBalance };
        }
        return balanceInCents < 0
            ? { cents: -balanceInCents, caption: ACCOUNT_TEXTS.balanceInFavor }
            : { cents: chargedDebt(balanceInCents), caption: ACCOUNT_TEXTS.chargedDebt };
    });
    protected readonly amountClass = computed(() => {
        const { type, balanceInCents } = this.account();
        if (isCredit(type)) {
            return balanceInCents < 0 ? "text-success" : balanceInCents > 0 ? "text-error" : "text-on-surface";
        }
        return balanceInCents < 0 ? "text-error" : "text-success";
    });
    protected readonly cutOffLine = computed(() => {
        const { cutOffDay, availableCreditInCents } = this.account();
        return ACCOUNT_TEXTS.cutOffAndAvailable(cutOffDay, formatMoney(availableCreditInCents ?? 0));
    });
}
