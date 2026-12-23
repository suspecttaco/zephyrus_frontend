import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { MoneyPipe, modalLink, ValueFlashDirective } from "@app/shared";
import { TYPE_ICONS, TYPE_LABELS, type AccountSummary } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { owedOf } from "./own-vs-owed";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const ICON_ACTION = `inline-flex h-11 w-11 items-center justify-center rounded-full border border-outline-variant bg-surface transition-colors duration-state-change ${FOCUS}`;

@Component({
    selector: "zx-plain-account-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-gutter-lg md:p-gutter-xl"
            aria-labelledby="account-title"
        >
            <div class="flex items-center justify-between gap-gutter-sm md:gap-gutter-md">
                <div class="flex items-center gap-gutter-sm md:flex-wrap">
                    <h1
                        id="account-title"
                        class="font-headline text-headline-lg text-on-surface text-balance [overflow-wrap:anywhere] max-md:sr-only"
                    >
                        {{ data().name }}
                    </h1>
                    <span
                        class="inline-flex items-center gap-gutter-xs rounded-full bg-primary-container px-gutter-sm py-gutter-xs text-on-primary-container"
                        data-testid="type-badge"
                    >
                        <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ typeIcon() }}</span>
                        <span class="font-label text-label-md">{{ typeLabel() }}</span>
                    </span>
                </div>
                @if (canWrite()) {
                    <div class="flex shrink-0 items-center gap-gutter-xs md:flex-wrap md:gap-gutter-sm">
                        <a
                            class="hidden min-h-11 items-center justify-center gap-gutter-xs rounded-full bg-primary px-gutter-md py-gutter-sm whitespace-nowrap text-on-primary transition-opacity duration-state-change hover:opacity-95 md:inline-flex"
                            [class]="focus"
                            [routerLink]="registerLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="register-movement"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span class="font-label text-label-lg">{{ texts.registerMovement }}</span>
                        </a>
                        <a
                            [class]="editClasses"
                            [routerLink]="editLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            [attr.aria-label]="texts.editAccount(data().name)"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                        </a>
                        <button
                            type="button"
                            [class]="removeClasses"
                            [attr.aria-label]="texts.deleteAccount(data().name)"
                            (click)="remove.emit()"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                        </button>
                    </div>
                }
            </div>

            <div
                class="flex flex-col gap-gutter-md md:grid md:items-stretch md:border-t md:border-outline-variant md:pt-gutter-md"
                [class]="owed() > 0 ? 'md:grid-cols-2' : 'md:grid-cols-1'"
            >
                <div
                    class="flex flex-col gap-gutter-xs rounded-md bg-primary-container p-gutter-md md:justify-between"
                    data-testid="balance-card"
                >
                    <span class="font-label text-label-md text-on-primary-container">{{ texts.availableBalance }}</span>
                    <span
                        class="rounded-sm font-mono text-display-lg-mobile text-on-primary-container tabular-nums whitespace-nowrap md:text-display-lg md:whitespace-normal"
                        [zxValueFlash]="data().balanceInCents"
                        [zxValueFlashKey]="data().accountId + ':balance'"
                        >{{ data().balanceInCents | zxMoney }}</span
                    >
                </div>

                @if (owed() > 0) {
                    <div
                        class="zx-content-in flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md md:justify-between md:gap-gutter-sm"
                        data-testid="owed-card"
                    >
                        <div class="contents md:flex md:flex-col md:gap-gutter-xs">
                            <div class="flex items-center justify-between gap-gutter-sm md:contents">
                                <span class="font-label text-label-md text-on-surface-variant">{{
                                    texts.owedToMeAccount
                                }}</span>
                                <span
                                    class="rounded-sm font-mono text-headline-md text-on-surface tabular-nums whitespace-nowrap md:whitespace-normal"
                                    [zxValueFlash]="owed()"
                                    [zxValueFlashKey]="data().accountId + ':owed'"
                                    >{{ owed() | zxMoney }}</span
                                >
                            </div>
                            <p class="font-body text-body-md text-on-surface-variant text-pretty">
                                {{ texts.owedToMeAccountNote }}
                            </p>
                        </div>
                        <div class="contents md:block">
                            <a
                                class="inline-flex min-h-11 items-center rounded font-label text-label-lg text-primary underline md:inline md:min-h-0 md:text-label-md md:no-underline md:hover:underline"
                                [class]="focus"
                                routerLink="/contactos/deudas"
                                [queryParams]="{ cuenta: data().accountId }"
                                data-testid="owed-debts-link"
                                >{{ texts.viewAccountDebts }}<span class="sr-only"> ({{ data().name }})</span></a
                            >
                        </div>
                    </div>
                }
            </div>
        </section>
    `,
})
export class PlainAccountSummaryComponent {
    readonly data = input.required<AccountSummary>();
    readonly canWrite = input(false);
    readonly remove = output();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly focus = FOCUS;
    protected readonly editClasses = `${ICON_ACTION} text-on-surface-variant md:hover:bg-surface-container md:hover:text-on-surface`;
    protected readonly removeClasses = `${ICON_ACTION} text-error md:hover:bg-error-container`;
    protected readonly editLink = computed(() => modalLink("cuenta", this.data().accountId, "editar"));
    protected readonly registerLink = computed(() =>
        modalLink("movimiento", "nuevo", { cuenta: this.data().accountId, fija: "1" }),
    );
    protected readonly typeLabel = computed(() => TYPE_LABELS[this.data().type]);
    protected readonly typeIcon = computed(() => TYPE_ICONS[this.data().type]);
    protected readonly owed = computed(() => owedOf(this.data().owedToMeInCents));
}
