import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import type { DebtSummary } from "@app/core/household-debts";
import {
    AlertComponent,
    AvatarComponent,
    BadgeComponent,
    CardDirective,
    ErrorStateComponent,
    formatMoney,
    MoneyPipe,
    SkeletonComponent,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf } from "./people";

const MAX_STAGGER = 6;

@Component({
    selector: "zx-debts-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        BadgeComponent,
        CardDirective,
        ErrorStateComponent,
        MoneyPipe,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md"
            [attr.aria-label]="texts.summaryRegion"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 class="font-headline text-title-lg text-on-surface">{{ texts.summaryTitle }}</h2>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data; as data) {
                @if (isEmpty()) {
                    <p
                        class="zx-content-in m-0 rounded bg-surface-container-low p-gutter-md text-body-md text-on-surface-variant"
                        data-testid="summary-empty"
                    >
                        {{ texts.summaryEmpty }}
                    </p>
                } @else {
                    <div class="zx-content-in grid grid-cols-1 gap-gutter-md md:grid-cols-3">
                        <div zxCard class="zx-item-in flex flex-col gap-gutter-xs" data-testid="card-owed">
                            <span class="font-label text-label-lg text-on-surface-variant">{{ texts.owedToMe }}</span>
                            <span
                                class="w-fit font-mono text-headline-md tabular-nums text-on-surface"
                                data-testid="owed-amount"
                                [zxValueFlash]="data.owedToMeInCents"
                                >{{ data.owedToMeInCents | zxMoney }}</span
                            >
                            <span class="font-label text-label-md text-on-surface-variant" data-testid="owed-count">{{
                                texts.openCount(data.owedToMeCount)
                            }}</span>
                        </div>
                        <div
                            zxCard
                            class="zx-item-in flex flex-col gap-gutter-xs"
                            style="--zx-index: 1"
                            data-testid="card-owe"
                        >
                            <span class="font-label text-label-lg text-on-surface-variant">{{ texts.iOwe }}</span>
                            <span
                                class="w-fit font-mono text-headline-md tabular-nums text-on-surface"
                                data-testid="owe-amount"
                                [zxValueFlash]="data.iOweInCents"
                                >{{ data.iOweInCents | zxMoney }}</span
                            >
                            <span class="font-label text-label-md text-on-surface-variant" data-testid="owe-count">{{
                                texts.openCount(data.iOweCount)
                            }}</span>
                        </div>
                        <div
                            zxCard
                            class="zx-item-in flex flex-col gap-gutter-xs"
                            style="--zx-index: 2"
                            data-testid="card-disputed"
                        >
                            <span class="font-label text-label-lg text-on-surface-variant">{{
                                texts.disputedTitle
                            }}</span>
                            <span
                                class="w-fit font-mono text-headline-md tabular-nums text-on-surface"
                                data-testid="disputed-amount"
                                [zxValueFlash]="data.disputedInCents"
                                >{{ data.disputedInCents | zxMoney }}</span
                            >
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.disputedHelp
                            }}</span>
                        </div>
                    </div>
                    @if (people().length > 0) {
                        <h3 class="font-title text-title-md text-on-surface">{{ texts.byPersonTitle }}</h3>
                        <ul
                            class="m-0 flex list-none flex-col gap-gutter-sm p-0"
                            [attr.aria-label]="texts.byPersonRegion"
                        >
                            @for (row of people(); track row.userId; let index = $index) {
                                <li
                                    class="zx-item-in flex flex-col gap-gutter-xs rounded border border-outline-variant bg-surface p-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                    [style.--zx-index]="stagger(index)"
                                    data-testid="person-row"
                                >
                                    <span class="flex min-w-0 items-center gap-gutter-sm">
                                        <zx-avatar
                                            size="md"
                                            [name]="row.person.known ? row.person.name : null"
                                            [tone]="row.person.known ? 'primary' : 'neutral'"
                                        />
                                        <span
                                            class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                            data-testid="person-name"
                                            >{{ row.person.name }}</span
                                        >
                                    </span>
                                    <span class="flex flex-wrap items-center gap-gutter-sm font-label text-label-lg">
                                        @if (row.owedToMe > 0) {
                                            <span class="text-on-surface" data-testid="person-owes-you">{{
                                                texts.theyOweYou(row.owedToMeText)
                                            }}</span>
                                        }
                                        @if (row.iOwe > 0) {
                                            <span class="text-on-surface" data-testid="person-you-owe">{{
                                                texts.youOweThem(row.iOweText)
                                            }}</span>
                                        }
                                        @if (row.disputed > 0) {
                                            <zx-badge tone="warning" icon="gavel" data-testid="person-disputed">{{
                                                texts.disputedBadge(row.disputedText)
                                            }}</zx-badge>
                                        }
                                    </span>
                                </li>
                            }
                        </ul>
                    }
                }
                <zx-alert variant="info" icon="info" data-testid="summary-note">{{ texts.summaryNote }}</zx-alert>
            } @else {
                <zx-skeleton kind="card" [rows]="2" />
            }
        </section>
    `,
})
export class DebtsSummaryComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly state = input.required<BlockState<DebtSummary>>();
    readonly retry = output();

    protected readonly texts = DEBT_TEXTS;
    protected readonly isEmpty = computed(() => {
        const data = this.state().data;
        return (
            data !== null &&
            data.owedToMeInCents === 0 &&
            data.iOweInCents === 0 &&
            data.disputedInCents === 0 &&
            data.byPerson.length === 0
        );
    });
    protected readonly people = computed(() =>
        (this.state().data?.byPerson ?? []).map((row) => ({
            userId: row.userId,
            person: personOf(row.userId, this.auth.user()?.id ?? null, this.directory),
            owedToMe: row.owedToMeInCents,
            iOwe: row.iOweInCents,
            disputed: row.disputedInCents,
            owedToMeText: formatMoney(row.owedToMeInCents),
            iOweText: formatMoney(row.iOweInCents),
            disputedText: formatMoney(row.disputedInCents),
        })),
    );

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
