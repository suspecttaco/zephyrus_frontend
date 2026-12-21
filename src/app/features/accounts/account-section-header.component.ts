import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { MoneyPipe, ValueFlashDirective, formatMoney } from "@app/shared";
import { TYPE_ICONS, TYPE_LABELS, type AccountType, type SectionFigure } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const PILL: Record<AccountType, string> = {
    CREDIT: "bg-secondary-container text-on-secondary-container",
    DEBIT: "bg-primary-container text-on-primary-container",
    CASH: "bg-surface-container text-on-surface",
};

@Component({
    selector: "zx-account-section-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: {
        class: "flex items-center justify-between gap-gutter-sm border-b border-outline-variant px-gutter-md py-gutter-md md:px-gutter-lg",
    },
    template: `
        <div class="flex min-w-0 items-center gap-gutter-sm">
            <span
                class="inline-flex shrink-0 items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-md"
                [class]="pill()"
            >
                <span class="material-symbols-outlined text-body-md" aria-hidden="true">{{ icon() }}</span>
                {{ label() }}
            </span>
            <h2 [id]="headingId()" class="font-title text-title-md text-on-surface">
                @if (type() === "CREDIT") {
                    <span class="md:hidden">{{ texts.creditTitleShort }}</span>
                    <span class="max-md:hidden" data-testid="section-title-long">{{ title() }}</span>
                } @else {
                    {{ title() }}
                }
            </h2>
        </div>
        <p
            class="m-0 flex items-baseline gap-x-gutter-xs whitespace-nowrap font-label text-label-md text-on-surface-variant"
        >
            @if (figure().kind === "limit") {
                <span class="max-md:hidden" data-testid="section-count">{{ countText() }} ·</span>
                <span class="tabular-nums md:hidden" data-testid="section-figure-short">{{ limitShort() }}</span>
                <span class="tabular-nums max-md:hidden" data-testid="section-figure">{{ limitText() }}</span>
            } @else {
                <span
                    class="rounded-sm font-mono text-mono-md tabular-nums"
                    [class]="figure().cents < 0 ? 'text-error' : 'text-success'"
                    [zxValueFlash]="figure().cents"
                    [zxValueFlashKey]="'accounts-section:' + type()"
                    data-testid="section-figure"
                    >{{ figure().cents | zxMoney }}</span
                >
            }
        </p>
    `,
})
export class AccountSectionHeaderComponent {
    readonly type = input.required<AccountType>();
    readonly count = input.required<number>();
    readonly figure = input.required<SectionFigure>();
    readonly headingId = input.required<string>();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly label = computed(() => TYPE_LABELS[this.type()]);
    protected readonly icon = computed(() => TYPE_ICONS[this.type()]);
    protected readonly pill = computed(() => PILL[this.type()]);
    protected readonly title = computed(() => ACCOUNT_TEXTS.sectionTitles[this.type()]);
    protected readonly countText = computed(() => ACCOUNT_TEXTS.typeCount(this.count()));
    protected readonly limitShort = computed(() => ACCOUNT_TEXTS.creditLimitShort(formatMoney(this.figure().cents)));
    protected readonly limitText = computed(() => ACCOUNT_TEXTS.creditLimitTotal(formatMoney(this.figure().cents)));
}
