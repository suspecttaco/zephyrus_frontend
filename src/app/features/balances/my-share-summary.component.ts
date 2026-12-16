import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import type { AnimationCallbackEvent } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { netState, ORIGIN_ICONS, ORIGIN_LABELS, type MyShare } from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    AvatarComponent,
    ErrorStateComponent,
    formatMoney,
    leaveItem,
    SkeletonComponent,
    ValueFlashDirective,
} from "@app/shared";
import type { BlockState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";

const MAX_STAGGER = 8;
const ROW_LINK =
    "flex min-h-11 items-center justify-between gap-gutter-sm rounded px-gutter-sm py-gutter-sm transition-colors duration-state-change " +
    "hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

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
    imports: [AlertComponent, AvatarComponent, ErrorStateComponent, RouterLink, SkeletonComponent, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-lg" },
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
                class="zx-content-in flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                aria-labelledby="my-share-heading"
                [attr.aria-busy]="state().status === 'loading'"
            >
                <h2 id="my-share-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.myShareTitle }}
                </h2>
                <p
                    class="font-headline text-headline-md tabular-nums"
                    [class]="headlineClass()"
                    data-testid="my-share-headline"
                    [zxValueFlash]="headline()"
                >
                    {{ headline() }}
                </p>
                <dl class="m-0 grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.youAreOwed }}</dt>
                        <dd
                            class="m-0 font-mono text-mono-md tabular-nums text-success"
                            data-testid="owed-to-me"
                            [zxValueFlash]="owedText()"
                        >
                            {{ owedText() }}
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.youOwe }}</dt>
                        <dd
                            class="m-0 font-mono text-mono-md tabular-nums text-error"
                            data-testid="i-owe"
                            [zxValueFlash]="oweText()"
                        >
                            {{ oweText() }}
                        </dd>
                    </div>
                </dl>
            </section>

            <section
                class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-lg"
                aria-labelledby="by-person-heading"
            >
                <h2 id="by-person-heading" class="font-title text-title-lg text-on-surface">
                    {{ texts.byPersonTitle }}
                </h2>
                @if (people().length === 0) {
                    <p class="text-body-md text-on-surface-variant" data-testid="by-person-empty">
                        {{ texts.byPersonEmpty }}
                    </p>
                } @else {
                    <ul class="m-0 flex list-none flex-col p-0">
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
                                        <zx-avatar
                                            size="sm"
                                            [name]="row.known ? row.name : null"
                                            [tone]="row.known ? 'primary' : 'neutral'"
                                        />
                                        <span
                                            class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                            >{{ row.sentence }}</span
                                        >
                                    </span>
                                    <span
                                        class="material-symbols-outlined text-title-md text-on-surface-variant"
                                        aria-hidden="true"
                                        >chevron_right</span
                                    >
                                </a>
                            </li>
                        }
                    </ul>
                }
            </section>

            <section
                class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-lg"
                aria-labelledby="by-origin-heading"
            >
                <h2 id="by-origin-heading" class="font-title text-title-lg text-on-surface">
                    {{ texts.byOriginTitle }}
                </h2>
                @if (origins().length === 0) {
                    <p class="text-body-md text-on-surface-variant" data-testid="by-origin-empty">
                        {{ texts.byOriginEmpty }}
                    </p>
                } @else {
                    <ul class="m-0 flex list-none flex-col p-0">
                        @for (row of origins(); track row.origin; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                <a
                                    [class]="rowLink"
                                    data-testid="origin-link"
                                    [routerLink]="[]"
                                    [queryParams]="{ origen: row.origin, pagina: null }"
                                    queryParamsHandling="merge"
                                    [attr.aria-label]="row.aria"
                                >
                                    <span class="flex min-w-0 items-center gap-gutter-sm">
                                        <span
                                            class="material-symbols-outlined text-title-md text-on-surface-variant"
                                            aria-hidden="true"
                                            >{{ row.icon }}</span
                                        >
                                        <span class="flex min-w-0 flex-col">
                                            <span class="font-label text-label-lg text-on-surface">{{
                                                row.label
                                            }}</span>
                                            <span class="font-label text-label-md text-on-surface-variant">{{
                                                row.count
                                            }}</span>
                                            @if (row.origin === "PAYMENT") {
                                                <span class="font-label text-label-md text-on-surface-variant">{{
                                                    texts.paymentOriginNote
                                                }}</span>
                                            }
                                        </span>
                                    </span>
                                    <span class="flex flex-col items-end gap-gutter-xs text-right">
                                        <span class="font-mono text-mono-md tabular-nums" [class]="row.netClass">{{
                                            row.net
                                        }}</span>
                                        <span class="font-label text-label-md text-on-surface-variant">{{
                                            row.split
                                        }}</span>
                                    </span>
                                </a>
                            </li>
                        }
                    </ul>
                }
            </section>

            <section
                class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-lg"
                aria-labelledby="pending-heading"
            >
                <h2 id="pending-heading" class="font-title text-title-lg text-on-surface">{{ texts.pendingTitle }}</h2>
                @if (pending().length === 0) {
                    <p class="text-body-md text-on-surface-variant" data-testid="pending-empty">
                        {{ texts.pendingEmpty }}
                    </p>
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0">
                        @for (row of pending(); track row.key; let index = $index) {
                            <li
                                class="zx-item-in flex items-center gap-gutter-sm"
                                data-testid="pending-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <zx-avatar
                                    size="sm"
                                    [name]="row.known ? row.name : null"
                                    [tone]="row.known ? 'primary' : 'neutral'"
                                />
                                <span class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]">{{
                                    row.sentence
                                }}</span>
                            </li>
                        }
                    </ul>
                    <p class="font-label text-label-md text-on-surface-variant">{{ texts.pendingNote }}</p>
                }
            </section>
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class MyShareSummaryComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly state = input.required<BlockState<MyShare>>();
    readonly retry = output();

    protected readonly texts = BALANCE_TEXTS;
    protected readonly rowLink = ROW_LINK;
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
                known: this.directory.knownName(entry.userId) !== null,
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
                    count: this.texts.movementCount(entry.lineCount),
                    net: formatMoney(entry.netInCents, { sign: "always" }),
                    netClass: originClass(entry.origin, entry.netInCents),
                    split: `${this.texts.youAreOwed} ${formatMoney(entry.owedToMeInCents)} · ${this.texts.youOwe} ${formatMoney(entry.iOweInCents)}`,
                    aria: `${label}. ${this.texts.filterByOrigin(label)}`,
                };
            }),
    );
    protected readonly pending = computed(() =>
        (this.share()?.pendingPayments ?? []).map((payment) => {
            const me = this.auth.user()?.id;
            const otherId = payment.role === "debtor" ? payment.creditorId : payment.debtorId;
            const name = this.directory.nameOf(otherId);
            const amount = formatMoney(payment.amountInCents);
            return {
                key: `${payment.debtorId}|${payment.creditorId}`,
                name,
                known: this.directory.knownName(otherId) !== null && otherId !== me,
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
