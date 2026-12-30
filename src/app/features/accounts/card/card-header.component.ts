import { NgTemplateOutlet } from "@angular/common";
import type { AnimationCallbackEvent } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    civilDaysBetween,
    DatePipe,
    formatDate,
    formatMoney,
    leavePane,
    modalLink,
    MoneyPipe,
    NOW,
    paneClass,
    TIME_ZONE,
    todayCivil,
    ValueFlashDirective,
    type TabOption,
} from "@app/shared";
import { chargedDebt, TYPE_ICONS, TYPE_LABELS, usagePercent, type AccountSummary } from "../account-model";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import { owedOf } from "../own-vs-owed";
import { CardStatementComponent } from "./card-statement.component";
import { cutOffChip, plainMoney, type StatementView } from "./card-model";
import { ownCycleShare, type CycleOwed } from "./card-own-share";
import { CardTabsComponent } from "./card-tabs.component";
import { CARD_TEXTS } from "./card-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const ICON_ACTION = `inline-flex h-11 w-11 items-center justify-center rounded-full border border-outline-variant bg-surface transition-colors duration-state-change ${FOCUS}`;
const COMPACT_ACTION = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full px-gutter-sm font-label text-label-md transition-colors duration-state-change ${FOCUS}`;
const WARNING_PERCENT = 90;

@Component({
    selector: "zx-card-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardStatementComponent,
        CardTabsComponent,
        DatePipe,
        MoneyPipe,
        NgTemplateOutlet,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-gutter-lg md:p-gutter-xl"
            aria-labelledby="card-title"
        >
            <div class="contents md:flex md:flex-col md:justify-between md:gap-gutter-md lg:flex-row lg:items-start">
                <div class="contents md:flex md:flex-col md:gap-gutter-sm">
                    <div class="contents md:flex md:flex-wrap md:items-center md:gap-gutter-sm">
                        <h1
                            id="card-title"
                            class="font-headline text-headline-lg text-on-surface text-balance [overflow-wrap:anywhere] max-md:sr-only"
                        >
                            {{ data().name }}
                        </h1>
                        <span
                            class="inline-flex items-center gap-gutter-xs rounded-full bg-secondary-container px-gutter-sm py-gutter-xs text-on-secondary-container max-md:hidden"
                            data-testid="type-badge"
                        >
                            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ typeIcon }}</span>
                            <span class="font-label text-label-md">{{ typeLabel }}</span>
                        </span>
                    </div>
                    @if (data().nextCutOffDate; as cutOff) {
                        <div
                            class="flex flex-wrap items-center gap-gutter-sm text-on-surface-variant max-md:hidden"
                            data-testid="cutoff-lines"
                        >
                            <span class="font-body text-body-md tabular-nums">{{
                                texts.nextCutOff(cutOff | zxDate: "medium")
                            }}</span>
                            @if (chip(); as badge) {
                                <span
                                    class="inline-flex items-center gap-gutter-xs rounded-full px-gutter-sm py-0.5 font-label text-label-sm tabular-nums"
                                    [class]="
                                        badge.warning
                                            ? 'bg-warning-container text-on-warning-container'
                                            : 'bg-surface-container text-on-surface-variant'
                                    "
                                    data-testid="cutoff-badge"
                                >
                                    <span class="material-symbols-outlined text-[13px]" aria-hidden="true"
                                        >schedule</span
                                    >
                                    {{ badge.text }}
                                </span>
                            }
                            @if (data().nextPaymentDueDate; as due) {
                                <span class="text-base text-outline" aria-hidden="true">·</span>
                                <span class="font-body text-body-md tabular-nums" data-testid="payment-limit">{{
                                    cardTexts.paymentLimit(due | zxDate: "medium", limitDays())
                                }}</span>
                            }
                        </div>
                    }
                </div>

                @if (canWrite()) {
                    <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm max-md:hidden">
                        <a
                            class="inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-primary px-gutter-md py-gutter-sm text-on-primary transition-opacity duration-state-change hover:opacity-95"
                            [class]="focus"
                            [routerLink]="registerLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="register-movement"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span class="font-label text-label-lg">{{ texts.registerMovement }}</span>
                        </a>
                        @if (canPay()) {
                            <a
                                class="inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md py-gutter-sm text-on-surface transition-colors duration-state-change hover:bg-surface-container"
                                [class]="focus"
                                [routerLink]="payLink()"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="pay-card"
                            >
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">payments</span>
                                <span class="font-label text-label-lg">{{ texts.payCard }}</span>
                            </a>
                        }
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

            <div class="flex items-center justify-between gap-gutter-sm md:hidden">
                <span
                    class="inline-flex items-center gap-gutter-xs rounded-full bg-secondary-container px-gutter-sm py-gutter-xs text-on-secondary-container"
                >
                    <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ typeIcon }}</span>
                    <span class="font-label text-label-md">{{ typeLabel }}</span>
                </span>
                @if (compactCutOff(); as text) {
                    <span
                        class="inline-flex items-center gap-gutter-xs rounded-full bg-warning-container px-gutter-sm py-0.5 font-label text-label-sm text-on-warning-container tabular-nums"
                        data-testid="cutoff-badge-compact"
                    >
                        <span class="material-symbols-outlined text-[13px]" aria-hidden="true">schedule</span>
                        {{ text }}
                    </span>
                }
            </div>
            @if (data().nextPaymentDueDate; as due) {
                <p class="font-body text-body-md text-on-surface-variant tabular-nums md:hidden">
                    {{ cardTexts.paymentLimit(due | zxDate: "medium", limitDays()) }}
                </p>
            }
            <div class="grid grid-flow-col auto-cols-fr gap-gutter-xs md:hidden">
                @if (canWrite() && canPay()) {
                    <a
                        [class]="compactAction + ' bg-primary text-on-primary'"
                        [routerLink]="payLink()"
                        [relativeTo]="null"
                        queryParamsHandling="preserve"
                        data-testid="pay-card-compact"
                    >
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">payments</span>
                        <span>{{ cardTexts.payShort }}</span>
                    </a>
                }
                <button
                    type="button"
                    [class]="compactAction + ' border border-outline-variant bg-surface text-on-surface'"
                    aria-controls="card-details"
                    [attr.aria-expanded]="detailsOpen() ? 'true' : 'false'"
                    data-testid="details-toggle"
                    (click)="detailsOpen.set(!detailsOpen())"
                >
                    {{ cardTexts.details }}
                </button>
            </div>
            <div class="grid empty:hidden md:hidden" id="card-details">
                @if (detailsOpen()) {
                    <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <div
                                class="flex flex-col gap-gutter-sm"
                                role="group"
                                [attr.aria-label]="cardTexts.detailsRegion"
                            >
                                @if (canWrite()) {
                                    <div class="grid grid-cols-2 gap-gutter-xs">
                                        <a
                                            [class]="
                                                compactAction +
                                                ' border border-outline-variant bg-surface text-on-surface'
                                            "
                                            [routerLink]="editLink()"
                                            [relativeTo]="null"
                                            queryParamsHandling="preserve"
                                            [attr.aria-label]="texts.editAccount(data().name)"
                                        >
                                            <span class="material-symbols-outlined text-[16px]" aria-hidden="true"
                                                >edit</span
                                            >
                                            {{ texts.edit }}
                                        </a>
                                        <button
                                            type="button"
                                            [class]="
                                                compactAction + ' border border-outline-variant bg-surface text-error'
                                            "
                                            [attr.aria-label]="texts.deleteAccount(data().name)"
                                            (click)="remove.emit()"
                                        >
                                            <span class="material-symbols-outlined text-[16px]" aria-hidden="true"
                                                >delete</span
                                            >
                                            {{ texts.remove }}
                                        </button>
                                    </div>
                                }
                            </div>
                        </div>
                    </div>
                }
            </div>

            <div
                class="grid-cols-3 items-stretch gap-gutter-md border-t border-outline-variant pt-gutter-md max-md:hidden md:grid"
            >
                <div
                    class="flex flex-col justify-between gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    data-testid="debt-card"
                >
                    <div class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.chargedDebt }}</span>
                        <span
                            class="w-fit rounded-sm font-mono text-headline-md tabular-nums"
                            [class]="charged() > 0 ? 'text-error' : 'text-on-surface'"
                            [zxValueFlash]="data().balanceInCents"
                            [zxValueFlashKey]="data().accountId + ':balance'"
                            data-testid="charged-debt"
                            >{{ charged() | zxMoney }}</span
                        >
                    </div>
                    <div class="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm">
                        <div class="flex items-center justify-between gap-gutter-sm">
                            <span class="font-label text-label-md text-on-surface-variant">{{ texts.totalDebt }}</span>
                            <span
                                class="rounded-sm font-mono text-mono-md text-on-surface tabular-nums"
                                [zxValueFlash]="data().totalDebtInCents"
                                [zxValueFlashKey]="data().accountId + ':debt'"
                                >{{ data().totalDebtInCents | zxMoney }}</span
                            >
                        </div>
                        <p class="font-body text-body-md text-on-surface-variant text-pretty">
                            {{ cardTexts.includesInstallments(installments()) }}
                        </p>
                    </div>
                </div>

                <div
                    class="flex flex-col justify-between gap-gutter-sm rounded-md bg-primary-container p-gutter-md"
                    data-testid="available-card"
                >
                    <div class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-primary-container">{{
                            texts.availableCredit
                        }}</span>
                        <span
                            class="w-fit rounded-sm font-mono text-headline-md text-on-primary-container tabular-nums"
                            [zxValueFlash]="data().availableCreditInCents"
                            [zxValueFlashKey]="data().accountId + ':available'"
                            >{{ data().availableCreditInCents | zxMoney }}</span
                        >
                    </div>
                    @if (overdrawn()) {
                        <p class="font-body text-body-md text-on-primary-container text-pretty" data-testid="no-credit">
                            {{ cardTexts.noCreditForExpenses }}
                        </p>
                    }
                    <ng-container [ngTemplateOutlet]="usageBar" />
                </div>

                <div
                    class="flex flex-col justify-between gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    data-testid="owed-card"
                >
                    <div class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            cardTexts.owedToMeCard
                        }}</span>
                        <span
                            class="w-fit rounded-sm font-mono text-headline-md text-on-surface tabular-nums"
                            [zxValueFlash]="owed()"
                            [zxValueFlashKey]="data().accountId + ':owed'"
                            data-testid="owed-amount"
                            >{{ owed() | zxMoney }}</span
                        >
                    </div>
                    @if (own() !== null || owed() > 0) {
                        <div class="flex flex-col gap-gutter-xs">
                            @if (own() !== null) {
                                <div
                                    class="zx-content-in flex items-baseline justify-between gap-gutter-sm"
                                    data-testid="own-card"
                                >
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        cardTexts.ownShareCycle
                                    }}</span>
                                    <span
                                        class="rounded-sm font-mono text-mono-md text-on-surface tabular-nums"
                                        [zxValueFlash]="own()"
                                        [zxValueFlashKey]="data().accountId + ':own'"
                                        data-testid="own-amount"
                                        >{{ own() | zxMoney }}</span
                                    >
                                </div>
                            }
                            @if (owed() > 0) {
                                <a
                                    class="w-fit rounded font-label text-label-md text-primary underline-offset-2 hover:underline"
                                    [class]="focus"
                                    routerLink="/contactos/deudas"
                                    [queryParams]="{ cuenta: data().accountId }"
                                    data-testid="owed-debts-link"
                                    >{{ texts.viewAccountDebts }}<span class="sr-only"> ({{ data().name }})</span></a
                                >
                            }
                        </div>
                    }
                    <div
                        class="flex items-center justify-between gap-gutter-sm border-t border-outline-variant pt-gutter-sm"
                    >
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            cardTexts.installmentsNextCutOff
                        }}</span>
                        <span
                            class="rounded-sm font-mono text-mono-md text-on-surface tabular-nums"
                            [zxValueFlash]="nextInstallments()"
                            [zxValueFlashKey]="data().accountId + ':next'"
                            >{{ nextInstallments() | zxMoney }}</span
                        >
                    </div>
                </div>
            </div>

            <div class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm md:hidden">
                <div
                    class="flex items-center justify-between gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    data-testid="debt-card-compact"
                >
                    <div>
                        <span class="block font-label text-label-md text-on-surface-variant">{{
                            texts.chargedDebt
                        }}</span>
                        <span class="block font-body text-body-md text-on-surface-variant tabular-nums">{{
                            cardTexts.totalWithInstallments(totalDebt(), installmentsShort())
                        }}</span>
                    </div>
                    <span
                        class="shrink-0 whitespace-nowrap rounded-sm font-mono text-headline-md tabular-nums"
                        [class]="charged() > 0 ? 'text-error' : 'text-on-surface'"
                        [zxValueFlash]="data().balanceInCents"
                        [zxValueFlashKey]="data().accountId + ':balance-compact'"
                        >{{ charged() | zxMoney }}</span
                    >
                </div>
                <div
                    class="flex flex-col gap-gutter-xs rounded-md bg-primary-container p-gutter-md"
                    data-testid="available-card-compact"
                >
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <span class="font-label text-label-md text-on-primary-container">{{
                            texts.availableCredit
                        }}</span>
                        <span
                            class="whitespace-nowrap rounded-sm font-mono text-headline-md text-on-primary-container tabular-nums"
                            [zxValueFlash]="data().availableCreditInCents"
                            [zxValueFlashKey]="data().accountId + ':available-compact'"
                            >{{ data().availableCreditInCents | zxMoney }}</span
                        >
                    </div>
                    @if (overdrawn()) {
                        <p class="font-body text-body-md text-on-primary-container text-pretty" data-testid="no-credit">
                            {{ cardTexts.noCreditForExpenses }}
                        </p>
                    }
                    <ng-container [ngTemplateOutlet]="usageBar" />
                </div>
                <div class="grid grid-cols-2 gap-gutter-sm">
                    <div
                        class="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                        data-testid="owed-card-compact"
                    >
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            cardTexts.owedToMeShort
                        }}</span>
                        <span
                            class="whitespace-nowrap rounded-sm font-mono text-title-lg text-on-surface tabular-nums"
                            [zxValueFlash]="owed()"
                            [zxValueFlashKey]="data().accountId + ':owed-compact'"
                            >{{ owed() | zxMoney }}</span
                        >
                    </div>
                    <div
                        class="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    >
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            cardTexts.nextCutOffShort
                        }}</span>
                        <span
                            class="whitespace-nowrap rounded-sm font-mono text-title-lg text-on-surface tabular-nums"
                            [zxValueFlash]="nextInstallments()"
                            [zxValueFlashKey]="data().accountId + ':next-compact'"
                            >{{ nextInstallments() | zxMoney }}</span
                        >
                    </div>
                </div>
            </div>

            <zx-card-statement [statement]="statement()" [accountId]="data().accountId" />

            <zx-card-tabs
                [options]="tabOptions()"
                [value]="view()"
                [label]="cardTexts.tabsLabel"
                (valueChange)="viewChange.emit($event)"
            />
        </section>

        <ng-template #usageBar>
            <div class="flex flex-col gap-gutter-xs">
                <div
                    class="flex items-center justify-between gap-gutter-sm font-label text-label-md text-on-primary-container tabular-nums"
                >
                    <span>{{ texts.totalLimit(limit()) }}</span>
                    <span class="font-mono">{{ cardTexts.usageValue(usage()) }}</span>
                </div>
                <div
                    role="progressbar"
                    class="h-2 w-full overflow-hidden rounded-full bg-surface"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    [attr.aria-valuenow]="usage()"
                    [attr.aria-label]="texts.usageLabel"
                    [attr.aria-valuetext]="texts.usage(usage())"
                    data-testid="usage-track"
                >
                    <div
                        class="zx-bar-fill h-full rounded-full transition-[width] duration-state-change motion-reduce:transition-none"
                        [class]="usageFill()"
                        [style.width.%]="usage()"
                    ></div>
                </div>
            </div>
        </ng-template>
    `,
})
export class CardHeaderComponent {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly data = input.required<AccountSummary>();
    readonly statement = input<StatementView | null>(null);
    readonly cycleOwed = input<CycleOwed | null>(null);
    readonly canWrite = input(false);
    readonly view = input.required<string>();
    readonly installmentsCount = input(0);
    readonly viewChange = output<string>();
    readonly remove = output();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly cardTexts = CARD_TEXTS;
    protected readonly focus = FOCUS;
    protected readonly compactAction = COMPACT_ACTION;
    protected readonly typeLabel = TYPE_LABELS.CREDIT;
    protected readonly typeIcon = TYPE_ICONS.CREDIT;
    protected readonly editClasses = `${ICON_ACTION} text-on-surface-variant hover:bg-surface-container hover:text-on-surface`;
    protected readonly removeClasses = `${ICON_ACTION} text-error hover:bg-error-container`;
    protected readonly panelClass = paneClass("forward");
    protected readonly detailsOpen = signal(false);

    protected readonly charged = computed(() => chargedDebt(this.data().balanceInCents));
    protected readonly usage = computed(() =>
        usagePercent(this.data().creditLimitInCents, this.data().availableCreditInCents),
    );
    protected readonly overdrawn = computed(() => (this.data().availableCreditInCents ?? 0) < 0);
    protected readonly usageFill = computed(() => {
        const percent = this.usage();
        return percent >= 100 ? "bg-error" : percent >= WARNING_PERCENT ? "bg-warning" : "bg-primary";
    });
    protected readonly owed = computed(() => owedOf(this.data().owedToMeInCents));
    protected readonly nextInstallments = computed(() => this.data().nextInstallmentsTotalInCents);
    protected readonly own = computed(() => {
        const owed = this.cycleOwed();
        return owed === null ? null : ownCycleShare(this.data().balanceInCents, owed);
    });
    // Pagar se ofrece con por pagar del estado cerrado o con deuda cargada del ciclo abierto; el aviso de vencimiento sigue solo con por pagar.
    protected readonly canPay = computed(() => this.statement()?.owes === true || this.charged() > 0);
    protected readonly limit = computed(() => formatMoney(this.data().creditLimitInCents ?? 0));
    protected readonly installments = computed(() => formatMoney(this.data().installmentDebtInCents));
    protected readonly installmentsShort = computed(() => plainMoney(this.data().installmentDebtInCents));
    protected readonly totalDebt = computed(() => formatMoney(this.data().totalDebtInCents));
    protected readonly editLink = computed(() => modalLink("cuenta", this.data().accountId, "editar"));
    protected readonly registerLink = computed(() =>
        modalLink("movimiento", "nuevo", { cuenta: this.data().accountId, fija: "1" }),
    );
    protected readonly payLink = computed(() => modalLink("tarjeta", this.data().accountId, "pagar"));
    protected readonly chip = computed(() => {
        const days = this.data().daysUntilCutOff;
        return days === null ? null : cutOffChip(days);
    });
    protected readonly compactCutOff = computed(() => {
        const { daysUntilCutOff, nextCutOffDate } = this.data();
        if (daysUntilCutOff === null || nextCutOffDate === null) {
            return null;
        }
        const day = formatDate(nextCutOffDate, { now: this.now(), timeZone: this.timeZone }, "day");
        return CARD_TEXTS.cutOffCompact(daysUntilCutOff, day);
    });
    protected readonly limitDays = computed(() => {
        const due = this.data().nextPaymentDueDate;
        return due === null ? 0 : civilDaysBetween(todayCivil(this.now(), this.timeZone), due);
    });
    protected readonly tabOptions = computed<TabOption[]>(() => [
        { value: "ciclo", label: CARD_TEXTS.tabCycle, controls: "card-panel-ciclo" },
        { value: "plazos", label: CARD_TEXTS.tabInstallments(this.installmentsCount()), controls: "card-panel-plazos" },
        { value: "pagos", label: CARD_TEXTS.tabPayments, controls: "card-panel-pagos" },
    ]);

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
