import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import type { DirectBalance } from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import { pairVerdict, type ActionContext } from "@app/core/settlements";
import {
    AvatarComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { personOf, plainName, type Person } from "./people";
import { settleLink } from "./settlements-params";
import { SettlementsSkeletonComponent } from "./settlements-skeleton.component";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const MAX_STAGGER = 8;

interface PairView {
    key: string;
    debtor: Person;
    creditor: Person;
    avatarName: string;
    amount: number;
    sentence: string;
    sentenceMobile: string;
    verdict: ReturnType<typeof pairVerdict>;
    query: { de: string; a: string };
}

@Component({
    selector: "zx-pair-balances",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RouterLink,
        SettlementsSkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block min-w-0" },
    template: `
        <section
            id="saldos-por-pares"
            class="flex scroll-mt-gutter-lg flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-lg"
            [attr.aria-label]="texts.pairsTitle"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 id="pairs-heading" tabindex="-1" class="font-headline text-title-lg text-on-surface focus:outline-none">
                {{ texts.pairsTitle }}
            </h2>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data) {
                @if (rows().length === 0) {
                    <zx-empty-state
                        icon="balance"
                        [title]="texts.pairsEmptyTitle"
                        [message]="texts.pairsEmptyMessage"
                    />
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.pairsRegion">
                        @for (row of rows(); track row.key; let index = $index) {
                            <li
                                class="zx-item-in grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-gutter-sm gap-y-0 rounded-md border border-outline-variant bg-surface-container-low p-gutter-md md:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
                                data-testid="pair-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <zx-avatar
                                    class="row-span-2 md:row-span-1"
                                    size="pair"
                                    tone="muted"
                                    [name]="row.avatarName"
                                />
                                <span
                                    class="min-w-0 font-label text-label-lg text-on-surface [overflow-wrap:anywhere] max-md:hidden"
                                    data-testid="pair-sentence"
                                    >{{ row.sentence }}</span
                                >
                                <span
                                    class="min-w-0 truncate font-label text-label-lg text-on-surface md:hidden"
                                    data-testid="pair-sentence-mobile"
                                    >{{ row.sentenceMobile }}</span
                                >
                                <span
                                    class="col-start-2 whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-on-surface md:col-start-3 md:ml-gutter-sm md:justify-self-end"
                                    data-testid="pair-amount"
                                    [zxValueFlash]="row.amount"
                                    >{{ money(row.amount) }}</span
                                >
                                @if (row.verdict === "settle") {
                                    <a
                                        class="col-start-3 row-span-2 row-start-1 inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-primary px-gutter-md font-label text-label-md text-on-primary transition duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:col-start-4 md:row-span-1 md:row-start-auto md:min-h-9"
                                        data-testid="pair-settle"
                                        [routerLink]="settleLink(row.query)"
                                        [relativeTo]="null"
                                        queryParamsHandling="preserve"
                                        [attr.aria-label]="settleAria(row)"
                                        >{{ texts.settle }}</a
                                    >
                                } @else if (row.verdict === "creditor_waits") {
                                    <span
                                        class="col-start-3 row-span-2 row-start-1 max-w-32 font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere] md:col-start-4 md:row-span-1 md:row-start-auto md:max-w-none"
                                        data-testid="pair-waits"
                                        >{{ texts.registeredBy(row.debtor.name) }}</span
                                    >
                                }
                            </li>
                        }
                    </ul>
                }
            } @else {
                <zx-settlements-skeleton kind="pairs" />
            }
        </section>
    `,
})
export class PairBalancesComponent {
    protected readonly settleLink = settleLink;
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly state = input.required<BlockState<DirectBalance[]>>();
    readonly ctx = input.required<ActionContext>();
    readonly retry = output();

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly rows = computed<PairView[]>(() => {
        const me = this.auth.user()?.id ?? null;
        return (this.state().data ?? []).map((pair) => {
            const debtor = personOf(pair.debtorId, me, this.directory);
            const creditor = personOf(pair.creditorId, me, this.directory);
            return {
                key: `${pair.debtorId}|${pair.creditorId}`,
                debtor,
                creditor,
                avatarName: plainName(pair.debtorId, this.directory),
                amount: pair.amountInCents,
                sentence: this.texts.owes(debtor, creditor),
                sentenceMobile: this.texts.owesMobile(debtor, creditor),
                verdict: pairVerdict(pair, this.ctx()),
                query: { de: pair.debtorId, a: pair.creditorId },
            };
        });
    });

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected settleAria(row: PairView): string {
        return this.texts.settleAria(row.debtor, row.creditor, formatMoney(row.amount));
    }
}
