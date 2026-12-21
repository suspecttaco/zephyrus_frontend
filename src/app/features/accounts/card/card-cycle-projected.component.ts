import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { BadgeComponent, DatePipe, MoneyPipe } from "@app/shared";
import { owedOf } from "../own-vs-owed";
import { projectedMeta, type ProjectedItem } from "../cutoffs/cutoff-model";
import { CUTOFF_TEXTS } from "../cutoffs/cutoffs-texts";

@Component({
    selector: "zx-card-cycle-projected",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, DatePipe, MoneyPipe, RouterLink],
    host: { class: "block" },
    template: `
        @if (items().length > 0) {
            <section
                class="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md md:px-gutter-lg"
                aria-labelledby="cycle-projected-title"
            >
                <div class="flex flex-col gap-gutter-xs">
                    <h2 id="cycle-projected-title" class="font-title text-title-lg text-on-surface">
                        {{ texts.projectedTitle }}
                    </h2>
                    <p class="text-body-md text-on-surface-variant">{{ texts.projectedNote }}</p>
                </div>
                <ul
                    role="list"
                    class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                    [attr.aria-label]="texts.projectedRegion"
                >
                    @for (item of items(); track item.kind + item.sourceId + item.date; let i = $index) {
                        @let meta = metaOf(item);
                        <li
                            class="zx-item-in flex items-start gap-gutter-md py-gutter-md"
                            [style.--zx-index]="stagger(i)"
                        >
                            <span
                                class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                                aria-hidden="true"
                            >
                                <span class="material-symbols-outlined text-title-md">{{ meta.icon }}</span>
                            </span>
                            <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                                <span class="font-title text-title-md text-on-surface break-words">{{
                                    item.description
                                }}</span>
                                <span class="flex flex-wrap items-center gap-gutter-xs">
                                    <span class="font-label text-label-md text-on-surface-variant"
                                        >{{ meta.label }} · {{ item.date | zxDate: "medium" }}</span
                                    >
                                    @if (meta.badge; as badge) {
                                        <zx-badge [tone]="badge.tone">{{ badge.text }}</zx-badge>
                                    }
                                    @if (rowOwed(item) > 0) {
                                        <zx-badge tone="neutral" icon="group" data-testid="row-owed">{{
                                            texts.owedInRow(rowOwed(item) | zxMoney)
                                        }}</zx-badge>
                                    }
                                </span>
                                @if (meta.link; as link) {
                                    <a
                                        class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        [routerLink]="link"
                                        >{{ meta.linkText }}<span class="sr-only"> {{ item.description }}</span></a
                                    >
                                }
                            </div>
                            <span class="shrink-0 text-right font-mono text-mono-md tabular-nums text-on-surface">{{
                                item.amountInCents | zxMoney
                            }}</span>
                        </li>
                    }
                </ul>
            </section>
        }
    `,
})
export class CardCycleProjectedComponent {
    readonly items = input.required<readonly ProjectedItem[]>();

    protected readonly texts = CUTOFF_TEXTS;

    protected rowOwed(item: ProjectedItem): number {
        return owedOf(item.owedToMeInCents);
    }

    protected metaOf(item: ProjectedItem) {
        return projectedMeta(item);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
