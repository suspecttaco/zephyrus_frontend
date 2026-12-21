import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { formatMoney, modalLink, MoneyPipe, ValueFlashDirective, type ProgressVariant } from "@app/shared";
import { chargedDebt, isCredit, usagePercent, type Account, type DueBadge } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const CREDIT_LINK = `inline-flex min-h-11 items-center rounded font-label text-label-lg text-primary underline whitespace-nowrap md:text-label-md md:no-underline md:hover:underline ${FOCUS}`;
const LINK = CREDIT_LINK.replace(
    "inline-flex min-h-11 items-center rounded",
    "inline-flex min-h-11 items-center rounded px-gutter-xs",
);
const BADGE_TONES: Record<string, string> = {
    warning: "bg-warning-container text-on-warning-container",
    error: "bg-error-container text-on-error-container",
};
const ICON_ACTION = `inline-flex h-11 w-11 items-center justify-center rounded-full md:h-9 md:w-9 transition-colors duration-state-change ${FOCUS}`;
const WARNING_PERCENT = 90;

@Component({
    selector: "zx-account-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, NgTemplateOutlet, RouterLink, ValueFlashDirective],
    host: { class: "block transition-colors duration-state-change hover:bg-surface-container-low" },
    template: `
        @if (credit()) {
            <article
                class="flex flex-col gap-gutter-sm p-gutter-md md:grid md:grid-cols-1 md:gap-gutter-md md:px-gutter-lg md:py-gutter-md lg:grid-cols-12 lg:items-center"
                [attr.aria-labelledby]="titleId()"
            >
                <div class="flex items-start justify-between gap-gutter-sm md:contents">
                    <div
                        class="min-w-0 text-[1rem] leading-6 md:order-1 md:flex md:flex-col md:gap-gutter-xs lg:col-span-4"
                    >
                        <div class="flex flex-wrap items-center gap-x-gutter-xs md:gap-x-gutter-sm">
                            <h3
                                [id]="titleId()"
                                tabindex="-1"
                                class="rounded font-title text-title-md text-on-surface [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {{ account().name }}
                            </h3>
                            @if (due(); as badge) {
                                <span
                                    class="zx-content-in inline-flex items-center rounded-full px-gutter-sm py-0.5 font-label text-label-sm tabular-nums"
                                    [class]="badgeTone(badge.tone)"
                                    data-testid="due-badge"
                                    >{{ badge.text }}</span
                                >
                            }
                        </div>
                        <span
                            class="font-body text-body-md text-on-surface-variant tabular-nums md:font-label md:text-label-md"
                            ><span class="md:hidden">{{ cutOffLineShort() }}</span
                            ><span class="max-md:hidden">{{ cutOffLine() }}</span></span
                        >
                    </div>
                    <div
                        class="flex shrink-0 flex-col text-right md:order-3 md:shrink md:text-left lg:col-span-2 lg:text-right"
                    >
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
                <div class="flex min-w-0 flex-col gap-gutter-xs md:order-2 lg:col-span-4">
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <span
                            class="font-label text-label-md tabular-nums"
                            [class]="percent() >= warningPercent ? 'text-warning' : 'text-on-surface-variant'"
                            >{{ texts.usage(percent()) }}</span
                        >
                        <span class="font-mono text-label-md text-on-surface-variant tabular-nums md:text-mono-md">{{
                            account().creditLimitInCents | zxMoney
                        }}</span>
                    </div>
                    <div
                        role="progressbar"
                        class="h-2 w-full overflow-hidden rounded-full"
                        [class]="usageVariant() === 'exceeded' ? 'bg-error-container' : 'bg-surface-container'"
                        aria-valuemin="0"
                        aria-valuemax="100"
                        [attr.aria-valuenow]="percent()"
                        [attr.aria-label]="texts.usageLabel"
                        [attr.aria-valuetext]="texts.usage(percent())"
                        data-testid="usage-track"
                    >
                        <div
                            class="zx-bar-fill h-full rounded-full transition-[width] duration-state-change motion-reduce:transition-none"
                            [class]="usageFill()"
                            [style.width.%]="percent()"
                        ></div>
                    </div>
                </div>
                <div
                    class="flex items-center justify-between gap-gutter-sm pt-gutter-xs md:order-4 md:justify-start md:pt-0 lg:col-span-2 lg:justify-end"
                    data-testid="account-actions"
                >
                    <div class="flex items-center gap-gutter-md md:contents">
                        <a
                            [class]="creditLinkClasses"
                            [routerLink]="cutoffsLink()"
                            data-testid="account-cutoffs-link"
                            [attr.aria-label]="texts.cutoffsOf(account().name)"
                            >{{ texts.cutoffsShort }}</a
                        >
                        <a
                            [class]="creditLinkClasses"
                            [routerLink]="['/cuentas', account().id]"
                            [attr.aria-label]="texts.detailOf(account().name)"
                            >{{ texts.detail }}</a
                        >
                    </div>
                    <div class="flex items-center gap-gutter-xs md:contents">
                        <ng-container [ngTemplateOutlet]="icons" />
                    </div>
                </div>
            </article>
        } @else {
            <article
                class="flex items-center justify-between gap-gutter-sm p-gutter-md md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
                [attr.aria-labelledby]="titleId()"
            >
                <div class="min-w-0 flex-1 text-[1rem] leading-6 md:flex md:flex-col">
                    <h3
                        [id]="titleId()"
                        tabindex="-1"
                        class="rounded font-title text-title-md text-on-surface [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        {{ account().name }}
                    </h3>
                    <span class="font-body text-body-md text-on-surface-variant md:font-label md:text-label-md">{{
                        main().caption
                    }}</span>
                </div>
                <div class="flex shrink-0 items-center justify-end gap-gutter-sm md:gap-gutter-md">
                    <span
                        class="rounded-sm font-mono text-title-md tabular-nums [overflow-wrap:anywhere] md:text-title-lg"
                        [class]="amountClass()"
                        [zxValueFlash]="main().cents"
                        [zxValueFlashKey]="'account:' + account().id"
                        data-testid="account-amount"
                        >{{ main().cents | zxMoney }}</span
                    >
                    <div class="flex shrink-0 items-center gap-x-gutter-xs" data-testid="account-actions">
                        <a
                            [class]="linkClasses"
                            [routerLink]="['/cuentas', account().id]"
                            [attr.aria-label]="texts.detailOf(account().name)"
                            >{{ texts.detail }}</a
                        >
                        <div class="max-md:hidden md:contents" data-testid="account-icon-actions">
                            <ng-container [ngTemplateOutlet]="icons" />
                        </div>
                    </div>
                </div>
            </article>
        }
        <ng-template #icons>
            @if (canWrite()) {
                <a
                    [class]="editClasses"
                    [routerLink]="editLink()"
                    [relativeTo]="null"
                    queryParamsHandling="preserve"
                    [attr.aria-label]="texts.editAccount(account().name)"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                </a>
                <button
                    type="button"
                    [class]="removeClasses"
                    [attr.aria-label]="texts.deleteAccount(account().name)"
                    (click)="remove.emit(account())"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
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
    protected readonly creditLinkClasses = CREDIT_LINK;
    protected readonly editClasses = `${ICON_ACTION} text-on-surface-variant hover:bg-surface-container hover:text-on-surface`;
    protected readonly removeClasses = `${ICON_ACTION} text-error hover:bg-error-container`;

    protected readonly titleId = computed(() => `zx-account-${this.account().id}`);
    protected readonly credit = computed(() => isCredit(this.account().type));
    protected readonly editLink = computed(() => modalLink("cuenta", this.account().id, "editar"));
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
    protected readonly usageFill = computed(() => {
        const variant = this.usageVariant();
        return variant === "exceeded" ? "bg-error" : variant === "warning" ? "bg-warning" : "bg-primary";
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
    protected readonly cutOffLineShort = computed(() => {
        const { cutOffDay, availableCreditInCents } = this.account();
        return ACCOUNT_TEXTS.cutOffAndAvailableShort(cutOffDay, formatMoney(availableCreditInCents ?? 0));
    });
    protected readonly cutOffLine = computed(() => {
        const { cutOffDay, availableCreditInCents } = this.account();
        return ACCOUNT_TEXTS.cutOffAndAvailable(cutOffDay, formatMoney(availableCreditInCents ?? 0));
    });

    protected badgeTone(tone: string): string {
        return BADGE_TONES[tone] ?? "bg-surface-container text-on-surface-variant";
    }
}
