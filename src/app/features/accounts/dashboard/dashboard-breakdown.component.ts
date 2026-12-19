import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { BadgeComponent, MoneyPipe } from "@app/shared";
import type { ConceptView, DashboardHousehold } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-breakdown",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, MoneyPipe],
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        @if (members().length > 0) {
            <ul role="list" class="m-0 flex list-none flex-col gap-gutter-xs p-0">
                @for (member of members(); track member.userId) {
                    <li
                        class="flex items-center justify-between gap-gutter-sm font-label text-label-md text-on-surface-variant"
                    >
                        <span class="min-w-0 break-words">{{ member.name ?? texts.exMember }}</span>
                        <span class="shrink-0">
                            {{ member.netInCents > 0 ? texts.memberOwesYou : texts.youOweMember }}
                            {{ abs(member.netInCents) | zxMoney }}
                        </span>
                    </li>
                }
            </ul>
        }
        @if (concepts().length > 0) {
            <ul role="list" class="m-0 flex list-none flex-wrap gap-gutter-xs p-0">
                @for (concept of concepts(); track concept.concept) {
                    <li>
                        <zx-badge tone="info">
                            {{ concept.label }} {{ concept.cents | zxMoney }}
                            <span class="sr-only">({{ lines(concept) }})</span>
                        </zx-badge>
                    </li>
                }
            </ul>
        }
    `,
})
export class DashboardBreakdownComponent {
    readonly members = input<DashboardHousehold["members"]>([]);
    readonly concepts = input<readonly ConceptView[]>([]);

    protected readonly texts = DASHBOARD_TEXTS;

    protected lines(concept: ConceptView): string {
        return concept.concept === "PERSONAL_DEBT"
            ? DASHBOARD_TEXTS.debts(concept.lineCount)
            : DASHBOARD_TEXTS.lines(concept.lineCount);
    }

    protected abs(cents: number): number {
        return Math.abs(cents);
    }
}
