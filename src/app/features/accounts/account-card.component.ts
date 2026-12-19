import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { BadgeComponent, CardDirective, formatMoney, MoneyPipe, ProgressBarComponent } from "@app/shared";
import {
    chargedDebt,
    isCredit,
    TYPE_ICONS,
    TYPE_LABELS,
    TYPE_TONES,
    usagePercent,
    type Account,
    type DueBadge,
} from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const ICON_ACTION =
    "inline-flex h-11 w-11 items-center justify-center rounded transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-account-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, CardDirective, MoneyPipe, ProgressBarComponent, RouterLink],
    host: { class: "block" },
    template: `
        <article zxCard class="flex h-full flex-col gap-gutter-md" [attr.aria-labelledby]="titleId()">
            <div class="flex flex-col gap-gutter-sm">
                <header class="flex items-center justify-between gap-gutter-sm">
                    <zx-badge [tone]="tone()" [icon]="icon()">{{ typeLabel() }}</zx-badge>
                    @if (canWrite()) {
                        <div class="flex items-center gap-gutter-xs">
                            <a
                                [class]="editClasses"
                                [routerLink]="['/cuentas', account().id, 'editar']"
                                [state]="{ from: 'lista' }"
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
                        </div>
                    }
                </header>
                <h3 [id]="titleId()" class="font-headline text-title-lg text-on-surface break-words">
                    {{ account().name }}
                </h3>
                <p class="font-headline text-headline-md tabular-nums" [class]="amountClass()">
                    {{ main().cents | zxMoney }}
                </p>
                <p class="text-body-md text-on-surface-variant">{{ main().caption }}</p>
                @if (credit()) {
                    <div class="flex flex-col gap-gutter-xs">
                        <div class="flex items-center justify-between gap-gutter-sm">
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.usage(percent())
                            }}</span>
                            <span class="font-mono text-mono-md text-on-surface tabular-nums">{{
                                account().creditLimitInCents | zxMoney
                            }}</span>
                        </div>
                        <zx-progress-bar
                            [label]="texts.usageLabel"
                            [value]="percent()"
                            [valueText]="texts.usage(percent())"
                        />
                        <span class="font-label text-label-md text-on-surface-variant">{{ cutOffLine() }}</span>
                        @if (due(); as badge) {
                            <div class="zx-content-in" data-testid="due-badge">
                                <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                            </div>
                        }
                    </div>
                }
            </div>
            <footer
                class="mt-auto flex flex-wrap items-center gap-x-gutter-md border-t border-outline-variant pt-gutter-sm"
                [class]="credit() ? 'justify-between' : 'justify-end'"
            >
                @if (credit()) {
                    <a
                        class="inline-flex min-h-11 items-center rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [routerLink]="cutoffsLink()"
                        data-testid="account-cutoffs-link"
                        >{{ texts.cutoffsLink }}<span class="sr-only"> de {{ account().name }}</span></a
                    >
                }
                <a
                    class="inline-flex min-h-11 items-center rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [routerLink]="['/cuentas', account().id]"
                    >{{ texts.viewDetail }}<span class="sr-only"> de {{ account().name }}</span></a
                >
            </footer>
        </article>
    `,
})
export class AccountCardComponent {
    readonly account = input.required<Account>();
    readonly canWrite = input(false);
    readonly due = input<DueBadge | null>(null);
    readonly remove = output<Account>();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly editClasses = `${ICON_ACTION} text-on-surface-variant hover:bg-surface-container-low`;
    protected readonly removeClasses = `${ICON_ACTION} text-error hover:bg-error-container`;

    protected readonly titleId = computed(() => `zx-account-${this.account().id}`);
    protected readonly credit = computed(() => isCredit(this.account().type));
    protected readonly cutoffsLink = computed(() =>
        this.account().cutOffDay === null ? ["/cortes"] : ["/cortes", this.account().id],
    );
    protected readonly typeLabel = computed(() => TYPE_LABELS[this.account().type]);
    protected readonly icon = computed(() => TYPE_ICONS[this.account().type]);
    protected readonly tone = computed(() => TYPE_TONES[this.account().type]);
    protected readonly percent = computed(() =>
        usagePercent(this.account().creditLimitInCents, this.account().availableCreditInCents),
    );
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
