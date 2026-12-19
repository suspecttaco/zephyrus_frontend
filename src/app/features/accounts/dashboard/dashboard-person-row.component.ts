import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AvatarComponent, BadgeComponent, DisclosureComponent, formatMoney, MoneyPipe } from "@app/shared";
import { DashboardBreakdownComponent } from "./dashboard-breakdown.component";
import { conceptsToShow, type DashboardPerson, type Direction } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-person-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        BadgeComponent,
        DashboardBreakdownComponent,
        DisclosureComponent,
        MoneyPipe,
        NgTemplateOutlet,
        RouterLink,
    ],
    host: { class: "flex flex-col" },
    template: `
        <div class="flex items-center justify-between gap-gutter-sm">
            <span class="flex min-w-0 items-center gap-gutter-sm">
                <zx-avatar [name]="person().name" tone="neutral" />
                <span class="min-w-0 break-words font-title text-title-md text-on-surface">{{
                    person().name ?? texts.exMember
                }}</span>
                @if (person().kind === "CONTACT") {
                    <zx-badge icon="contacts">{{ texts.contact }}</zx-badge>
                }
            </span>
            <span class="shrink-0 font-mono text-mono-md tabular-nums">{{ amount() | zxMoney }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-x-gutter-md">
            @if (person().kind === "CONTACT") {
                <a
                    class="inline-flex min-h-11 items-center rounded font-label text-label-md text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [routerLink]="['/personas', person().id]"
                    [attr.aria-label]="texts.viewPersonOf(person().name ?? texts.exMember)"
                    data-testid="person-link"
                    >{{ texts.viewPerson }}</a
                >
            }
            @if (inline()) {
                <ng-container [ngTemplateOutlet]="detail" />
            } @else {
                <zx-disclosure [label]="texts.viewBreakdown">
                    <ng-container [ngTemplateOutlet]="detail" />
                </zx-disclosure>
            }
        </div>
        <ng-template #detail>
            <div class="flex flex-col gap-gutter-xs">
                <zx-dashboard-breakdown [concepts]="concepts()" />
                @if (direction() === "owes" && person().owedToMeInCents > 0) {
                    <p class="m-0 font-label text-label-md text-on-surface-variant">
                        {{ texts.alsoOwesYou(money(person().owedToMeInCents)) }}
                    </p>
                }
                @if (direction() === "owed" && person().kind === "CONTACT" && person().dueNowInCents !== null) {
                    <p class="m-0 font-label text-label-md text-on-surface-variant">
                        {{ texts.dueNow(money(person().dueNowInCents ?? 0)) }}
                    </p>
                }
            </div>
        </ng-template>
    `,
})
export class DashboardPersonRowComponent {
    readonly person = input.required<DashboardPerson>();
    readonly direction = input.required<Direction>();
    readonly inline = input(false);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly amount = computed(() =>
        this.direction() === "owes" ? this.person().iOweInCents : this.person().owedToMeInCents,
    );
    protected readonly concepts = computed(() => conceptsToShow(this.person().byConcept, this.direction()));

    protected money(cents: number): string {
        return formatMoney(cents);
    }
}
