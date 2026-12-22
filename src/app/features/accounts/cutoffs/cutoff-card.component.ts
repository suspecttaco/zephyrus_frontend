import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { formatDate, formatMoney, MoneyPipe, NOW, TIME_ZONE, ValueFlashDirective } from "@app/shared";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import { canPayRow, cutOffBadge, datePairs, type CutoffRow, type DatePair } from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";
import { PayLinkComponent } from "./pay-link.component";

const BADGE =
    "inline-flex shrink-0 items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-md tabular-nums";
const SECONDARY =
    "inline-flex min-h-11 items-center justify-center rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-cutoff-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, PayLinkComponent, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <article
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
        >
            <div class="flex items-start justify-between gap-gutter-md">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h3 class="font-headline text-title-lg text-on-surface [overflow-wrap:anywhere]">
                        {{ row().name }}
                    </h3>
                    @for (line of lines(); track line.key) {
                        <p
                            class="m-0 font-body text-body-md tabular-nums"
                            [class]="line.overdue ? 'text-error' : 'text-on-surface-variant'"
                            [attr.data-testid]="'cutoff-pair-' + line.key"
                        >
                            {{ line.text }}
                        </p>
                    }
                </div>
                <span [class]="badgeClass()" data-testid="cutoff-badge">
                    <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ badge().icon }}</span>
                    {{ badge().text }}
                </span>
            </div>

            <div class="flex flex-col gap-gutter-xs">
                <span
                    class="w-fit rounded-sm font-mono text-headline-lg tabular-nums text-on-surface"
                    [zxValueFlash]="row().chargedInCents"
                    [zxValueFlashKey]="row().id + ':debt'"
                    >{{ row().chargedInCents | zxMoney }}</span
                >
                <span class="font-label text-label-md text-on-surface-variant">{{ texts.chargedDebt }}</span>
                <span class="font-label text-label-sm tabular-nums text-on-surface-variant">{{
                    texts.installmentsAtCutOff(money(row().installmentsDueInCents))
                }}</span>
            </div>

            <div
                class="h-2 w-full overflow-hidden rounded-full bg-surface-container"
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                [attr.aria-valuenow]="row().usage"
                [attr.aria-label]="texts.usageLabel(row().usage)"
            >
                <div
                    class="zx-bar-fill h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                    [style.width.%]="row().usage"
                ></div>
            </div>

            <div class="flex flex-col gap-gutter-xs">
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <a [class]="secondary" [routerLink]="['/cuentas', row().id]"
                        >{{ texts.viewCycle }}<span class="sr-only"> de {{ row().name }}</span></a
                    >
                    @if (canWrite()) {
                        <zx-pay-link
                            [cardId]="row().id"
                            [cardName]="row().name"
                            [enabled]="canPay()"
                            [legendId]="legendId()"
                        />
                    }
                </div>
                @if (canWrite() && !canPay()) {
                    <span
                        [id]="legendId()"
                        class="zx-content-in self-end text-right font-label text-label-lg text-on-surface-variant"
                        >{{ texts.noDebtLegend }}</span
                    >
                }
            </div>
        </article>
    `,
})
export class CutoffCardComponent {
    readonly row = input.required<CutoffRow>();
    readonly canWrite = input(false);

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly secondary = SECONDARY;
    protected readonly badge = computed(() => cutOffBadge(this.row().daysUntilCutOff));
    protected readonly badgeClass = computed(
        () =>
            `${BADGE} ${
                this.badge().tone === "warning"
                    ? "bg-warning-container text-on-warning-container"
                    : "bg-surface-container text-on-surface-variant"
            }`,
    );
    protected readonly legendId = computed(() => `cutoff-legend-${this.row().id}`);
    protected readonly canPay = computed(() => canPayRow(this.row()));
    protected readonly lines = computed(() => {
        const row = this.row();
        const pairs = datePairs(row.dates);
        if (pairs.length === 0) {
            return [
                {
                    key: "open",
                    text: CUTOFF_TEXTS.cutOffNoDeadline(this.day(row.nextCutOffDate)),
                    overdue: false,
                },
            ];
        }
        return pairs.map((pair) => ({
            key: pair.kind,
            text: this.pairText(pair),
            overdue: pair.due?.tone === "error",
        }));
    });

    private pairText(pair: DatePair): string {
        const cutOff = this.day(pair.cutOff);
        const due = this.day(pair.dueDate);
        const base =
            pair.kind === "closed" ? CARD_DATE_TEXTS.closedPair(cutOff, due) : CARD_DATE_TEXTS.openPair(cutOff, due);
        return pair.due === null ? base : `${base} · ${pair.due.text}`;
    }

    private day(iso: string): string {
        return formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }
}
