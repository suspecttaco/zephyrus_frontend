import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import type { AnimationCallbackEvent } from "@angular/core";
import { RouterLink } from "@angular/router";
import { netState, ORIGIN_ICONS, ORIGIN_LABELS, type MyShare } from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    AvatarComponent,
    ErrorStateComponent,
    formatMoney,
    leaveItem,
    ValueFlashDirective,
} from "@app/shared";
import { BalancesSkeletonComponent } from "./balances-skeleton.component";
import type { BlockState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";

const MAX_STAGGER = 8;
const ROW_LINK =
    "flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-md transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary md:gap-gutter-md md:px-gutter-lg";
const ORIGIN_LINK = `${ROW_LINK} md:items-center max-md:items-start`;
const SECTION = "min-w-0 overflow-hidden rounded-lg border border-outline-variant bg-surface";
const SECTION_HEAD = "border-b border-outline-variant px-gutter-md py-gutter-md md:px-gutter-lg";
const SECTION_TITLE = "font-headline text-title-lg text-on-surface";

// Los pagos y un neto en cero no son ni a favor ni en contra: van en el color del texto, no en verde ni en rojo.
function originClass(origin: string, net: number): string {
    const state = netState(net);
    if (origin === "PAYMENT" || state === "even") {
        return "text-on-surface";
    }
    return state === "debit" ? "text-error" : "text-success";
}

@Component({
    selector: "zx-my-share-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        BalancesSkeletonComponent,
        ErrorStateComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "flex min-w-0 flex-col gap-gutter-lg" },
    template: `
        @if (state().status === "error") {
            <zx-error-state [error]="state().error" (retry)="retry.emit()" />
        } @else if (share(); as data) {
            @if (!data.reconciled) {
                <div class="zx-item-in" (animate.leave)="leave($event)">
                    <zx-alert variant="warning" icon="sync">{{ texts.notReconciled }}</zx-alert>
                </div>
            }
            <section
                class="zx-content-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-lg"
                [attr.aria-label]="texts.myShareTitle"
                [attr.aria-busy]="state().status === 'loading'"
            >
                <div class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.myShareTitle }}</span>
                    <span
                        class="whitespace-nowrap font-headline text-display-lg-mobile tabular-nums md:text-headline-lg"
                        [class]="headlineClass()"
                        data-testid="my-share-headline"
                        [zxValueFlash]="headline()"
                    >
                        {{ headline() }}
                    </span>
                </div>
                <div class="grid grid-cols-2 gap-gutter-md border-t border-outline-variant pt-gutter-sm">
                    <div class="flex flex-col gap-0.5">
                        <span class="font-label text-label-sm text-on-surface-variant">{{ texts.youAreOwed }}</span>
                        <span
                            class="whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-success"
                            data-testid="owed-to-me"
                            [zxValueFlash]="owedText()"
                        >
                            {{ owedText() }}
                        </span>
                    </div>
                    <div class="flex flex-col gap-0.5">
                        <span class="font-label text-label-sm text-on-surface-variant">{{ texts.youOwe }}</span>
                        <span
                            class="whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-error"
                            data-testid="i-owe"
                            [zxValueFlash]="oweText()"
                        >
                            {{ oweText() }}
                        </span>
                    </div>
                </div>
            </section>

            <div class="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-2">
                <section [class]="sectionClasses" [attr.aria-label]="texts.byPersonTitle">
                    <div [class]="headClasses">
                        <h2 id="by-person-heading" [class]="titleClasses">{{ texts.byPersonTitle }}</h2>
                    </div>
                    @if (people().length === 0) {
                        <p
                            class="m-0 px-gutter-md py-gutter-md font-body text-body-md text-on-surface-variant md:px-gutter-lg"
                            data-testid="by-person-empty"
                        >
                            {{ texts.byPersonEmpty }}
                        </p>
                    } @else {
                        <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                            @for (row of people(); track row.id; let index = $index) {
                                <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                    <a
                                        [class]="rowLink"
                                        data-testid="person-link"
                                        [routerLink]="[]"
                                        [queryParams]="{ persona: row.id, pagina: null }"
                                        queryParamsHandling="merge"
                                        [attr.aria-label]="row.aria"
                                    >
                                        <span class="flex min-w-0 items-center gap-gutter-sm">
                                            <zx-avatar size="md" [name]="row.name" tone="muted" />
                                            <span
                                                class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                                >{{ row.sentence }}</span
                                            >
                                        </span>
                                        <span
                                            class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                                            aria-hidden="true"
                                            >chevron_right</span
                                        >
                                    </a>
                                </li>
                            }
                        </ul>
                    }
                </section>

                <section [class]="sectionClasses" [attr.aria-label]="texts.pendingTitle">
                    <div [class]="headClasses">
                        <h2 id="pending-heading" [class]="titleClasses">{{ texts.pendingTitle }}</h2>
                    </div>
                    @if (pending().length === 0) {
                        <p
                            class="m-0 px-gutter-md py-gutter-md font-body text-body-md text-on-surface-variant md:px-gutter-lg"
                            data-testid="pending-empty"
                        >
                            {{ texts.pendingEmpty }}
                        </p>
                    } @else {
                        <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                            @for (row of pending(); track row.key; let index = $index) {
                                <li
                                    class="zx-item-in flex items-center gap-gutter-sm px-gutter-md py-gutter-md md:px-gutter-lg"
                                    data-testid="pending-row"
                                    [style.--zx-index]="stagger(index)"
                                >
                                    <zx-avatar size="md" [name]="row.name" tone="muted" />
                                    <span
                                        class="font-label text-label-lg tabular-nums text-on-surface [overflow-wrap:anywhere]"
                                        >{{ row.sentence }}</span
                                    >
                                </li>
                            }
                        </ul>
                        <div
                            class="border-t border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm md:px-gutter-lg"
                        >
                            <span class="font-label text-label-sm text-on-surface-variant">{{
                                texts.pendingNote
                            }}</span>
                        </div>
                    }
                </section>
            </div>

            <section [class]="sectionClasses" [attr.aria-label]="texts.byOriginTitle">
                <div [class]="headClasses">
                    <h2 id="by-origin-heading" [class]="titleClasses">{{ texts.byOriginTitle }}</h2>
                </div>
                @if (origins().length === 0) {
                    <p
                        class="m-0 px-gutter-md py-gutter-md font-body text-body-md text-on-surface-variant md:px-gutter-lg"
                        data-testid="by-origin-empty"
                    >
                        {{ texts.byOriginEmpty }}
                    </p>
                } @else {
                    <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                        @for (row of origins(); track row.origin; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                <a
                                    [class]="originLink"
                                    data-testid="origin-link"
                                    [routerLink]="[]"
                                    [queryParams]="{ origen: row.origin, pagina: null }"
                                    queryParamsHandling="merge"
                                    [attr.aria-label]="row.aria"
                                >
                                    <span class="flex min-w-0 items-start gap-gutter-sm md:items-center">
                                        <span
                                            class="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-on-surface-variant md:mt-0"
                                            aria-hidden="true"
                                            >{{ row.icon }}</span
                                        >
                                        <span class="flex min-w-0 flex-col">
                                            <span class="font-label text-label-lg text-on-surface">{{
                                                row.label
                                            }}</span>
                                            <span class="font-label text-label-sm text-on-surface-variant">{{
                                                row.count
                                            }}</span>
                                            <span
                                                class="font-label text-label-sm tabular-nums text-on-surface-variant md:hidden"
                                                data-testid="origin-split-mobile"
                                                >{{ row.split }}</span
                                            >
                                        </span>
                                    </span>
                                    <span class="flex shrink-0 flex-col items-end">
                                        <span
                                            class="whitespace-nowrap font-mono text-body-md font-medium tabular-nums md:font-normal"
                                            [class]="row.netClass"
                                            >{{ row.net }}</span
                                        >
                                        <span
                                            class="hidden font-label text-label-sm tabular-nums text-on-surface-variant md:block"
                                            data-testid="origin-split"
                                            >{{ row.split }}</span
                                        >
                                    </span>
                                </a>
                            </li>
                        }
                    </ul>
                }
            </section>
        } @else {
            <zx-balances-skeleton kind="share" />
        }
    `,
})
export class MyShareSummaryComponent {
    private readonly directory = inject(MemberDirectory);

    readonly state = input.required<BlockState<MyShare>>();
    readonly retry = output();

    protected readonly texts = BALANCE_TEXTS;
    protected readonly rowLink = ROW_LINK;
    protected readonly originLink = ORIGIN_LINK;
    protected readonly sectionClasses = SECTION;
    protected readonly headClasses = SECTION_HEAD;
    protected readonly titleClasses = SECTION_TITLE;
    protected readonly share = computed(() => (this.state().status === "error" ? null : this.state().data));
    protected readonly headline = computed(() => {
        const net = this.share()?.netInCents ?? 0;
        const state = netState(net);
        if (state === "credit") {
            return this.texts.owedToMe(formatMoney(net));
        }
        return state === "debit" ? this.texts.iOwe(formatMoney(-net)) : this.texts.evenTitle;
    });
    protected readonly headlineClass = computed(() => {
        const state = netState(this.share()?.netInCents ?? 0);
        if (state === "credit") {
            return "text-success";
        }
        return state === "debit" ? "text-error" : "text-on-surface";
    });
    protected readonly owedText = computed(() => formatMoney(this.share()?.owedToMeInCents ?? 0));
    protected readonly oweText = computed(() => formatMoney(this.share()?.iOweInCents ?? 0));
    protected readonly people = computed(() =>
        (this.share()?.counterparties ?? []).map((entry) => {
            const name = this.directory.nameOf(entry.userId);
            const sentence =
                entry.netInCents > 0
                    ? this.texts.theyOweYou(name, formatMoney(entry.netInCents))
                    : this.texts.youOweThem(name, formatMoney(-entry.netInCents));
            return {
                id: entry.userId,
                name,
                sentence,
                aria: `${sentence}. ${this.texts.filterByPerson(name)}`,
            };
        }),
    );
    protected readonly origins = computed(() =>
        (this.share()?.byOrigin ?? [])
            .filter((entry) => entry.lineCount > 0)
            .map((entry) => {
                const label = ORIGIN_LABELS[entry.origin];
                return {
                    origin: entry.origin,
                    label,
                    icon: ORIGIN_ICONS[entry.origin],
                    count:
                        entry.origin === "PAYMENT"
                            ? this.texts.originCountWithNote(
                                  this.texts.movementCount(entry.lineCount),
                                  this.texts.paymentOriginNote,
                              )
                            : this.texts.movementCount(entry.lineCount),
                    net: formatMoney(entry.netInCents, { sign: "always" }),
                    netClass: originClass(entry.origin, entry.netInCents),
                    split: this.texts.originSplit(formatMoney(entry.owedToMeInCents), formatMoney(entry.iOweInCents)),
                    aria: `${label}. ${this.texts.filterByOrigin(label)}`,
                };
            }),
    );
    protected readonly pending = computed(() =>
        (this.share()?.pendingPayments ?? []).map((payment) => {
            const otherId = payment.role === "debtor" ? payment.creditorId : payment.debtorId;
            const name = this.directory.nameOf(otherId);
            const amount = formatMoney(payment.amountInCents);
            return {
                key: `${payment.debtorId}|${payment.creditorId}`,
                name,
                sentence:
                    payment.role === "debtor"
                        ? this.texts.youMustPay(amount, name)
                        : this.texts.theyMustPay(name, amount),
            };
        }),
    );

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }
}
