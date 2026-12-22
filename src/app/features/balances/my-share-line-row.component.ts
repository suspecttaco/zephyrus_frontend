import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    isSettlementLine,
    labelOf,
    lineSentence,
    ORIGIN_ICONS,
    statusBadge,
    TYPE_LABELS,
    type MyShareLine,
} from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import { DatePipe, formatMoney, ValueFlashDirective } from "@app/shared";
import { BALANCE_TEXTS } from "./balances-texts";

const ROW =
    "flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-md md:gap-gutter-md md:px-gutter-lg";
const LINK =
    "transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary";
const ANONYMOUS = /^Miembro (·[0-9a-f]{4})$/i;

@Component({
    selector: "zx-my-share-line-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, NgTemplateOutlet, RouterLink, ValueFlashDirective],
    host: { class: "block min-w-0" },
    template: `
        @if (isExpense()) {
            <a [class]="linkClasses" [routerLink]="['/gastos-grupo', line().refId]">
                <ng-container [ngTemplateOutlet]="content" />
            </a>
        } @else if (isDebt()) {
            <a [class]="linkClasses" [routerLink]="['/deudas', line().refId]" data-testid="debt-line-link">
                <ng-container [ngTemplateOutlet]="content" />
            </a>
        } @else if (isLoan()) {
            <a [class]="linkClasses" [routerLink]="['/prestamos', line().refId]" data-testid="loan-line-link">
                <ng-container [ngTemplateOutlet]="content" />
            </a>
        } @else {
            <div [class]="rowClasses">
                <ng-container [ngTemplateOutlet]="content" />
            </div>
        }

        <ng-template #content>
            <span class="flex min-w-0 items-center gap-gutter-sm md:gap-gutter-md">
                <span
                    class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-[18px]">{{ icon() }}</span>
                </span>
                <span class="flex min-w-0 flex-col gap-0.5">
                    <span
                        class="truncate font-label text-label-lg text-on-surface"
                        data-testid="line-description"
                        [title]="description()"
                        >{{ description() }}</span
                    >
                    <span class="truncate font-label text-label-sm text-on-surface-variant" data-testid="line-meta">
                        {{ typeLabel() }} · {{ line().date | zxDate: "short" }}
                        @if (statusLabel(); as status) {
                            · {{ status }}
                        }
                    </span>
                </span>
            </span>
            <span class="flex shrink-0 flex-col items-end">
                <span
                    class="whitespace-nowrap font-mono text-body-md font-medium tabular-nums md:font-normal"
                    [class]="amountClass()"
                    data-testid="line-amount"
                    [zxValueFlash]="amountText()"
                    >{{ amountText() }}</span
                >
                <span
                    class="hidden font-label text-label-sm text-on-surface-variant md:block"
                    data-testid="line-sentence"
                    >{{ sentence() }}</span
                >
                <span
                    class="font-label text-label-sm text-on-surface-variant md:hidden"
                    data-testid="line-sentence-mobile"
                    >{{ sentenceMobile() }}</span
                >
            </span>
        </ng-template>
    `,
})
export class MyShareLineRowComponent {
    private readonly directory = inject(MemberDirectory);

    readonly line = input.required<MyShareLine>();

    protected readonly texts = BALANCE_TEXTS;
    protected readonly rowClasses = ROW;
    protected readonly linkClasses = `${ROW} ${LINK}`;
    protected readonly isExpense = computed(() => this.line().type === "expense");
    protected readonly isLoan = computed(() => this.line().type === "loan");
    protected readonly isDebt = computed(() => this.line().type === "household_debt");
    protected readonly icon = computed(() => labelOf(ORIGIN_ICONS, this.line().origin, "sell"));
    protected readonly typeLabel = computed(() => labelOf(TYPE_LABELS, this.line().type));
    protected readonly description = computed(() => {
        const line = this.line();
        if (isSettlementLine(line)) {
            return this.texts.settlementDescription;
        }
        return line.description === "" ? this.typeLabel() : line.description;
    });
    private readonly name = computed(() => this.directory.nameOf(this.line().counterpartyUserId));
    private readonly tone = computed(() => lineSentence(this.line(), this.name()));
    protected readonly sentence = computed(() => {
        const { direction, origin } = this.line();
        if (origin === "PAYMENT") {
            return direction === "owed_to_me"
                ? this.texts.linePaidByMe(this.name())
                : this.texts.linePaidToMe(this.name());
        }
        return direction === "owed_to_me"
            ? this.texts.lineOwedDesktop(this.name())
            : this.texts.lineOweDesktop(this.name());
    });
    // En móvil el mockup acorta «Miembro ·6f85» a «·6f85» al decir quién debe o pagó, pero conserva «A Miembro ·30ad» al deber.
    protected readonly sentenceMobile = computed(() => {
        const { direction, origin } = this.line();
        const name = this.name();
        const short = ANONYMOUS.exec(name)?.[1] ?? name;
        if (origin === "PAYMENT") {
            return direction === "owed_to_me" ? this.texts.linePaidByMe(name) : this.texts.linePaidToMeMobile(short);
        }
        return direction === "owed_to_me" ? this.texts.lineOwedMobile(short) : this.texts.lineOweMobile(name);
    });
    protected readonly statusLabel = computed(() => {
        const { status } = this.line();
        return status === null ? null : statusBadge(status).label;
    });
    protected readonly amountText = computed(() => {
        const { amountInCents } = this.line();
        const { sign } = this.tone();
        if (sign === "") {
            return formatMoney(amountInCents);
        }
        return formatMoney(sign === "+" ? amountInCents : -amountInCents, { sign: "always" });
    });
    protected readonly amountClass = computed(() => {
        const { tone } = this.tone();
        if (tone === "neutral") {
            return "text-on-surface";
        }
        return tone === "credit" ? "text-success" : "text-error";
    });
}
