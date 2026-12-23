import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { ActiveGroup } from "@app/core/groups";
import { SectionTabsComponent, type SectionTab } from "@app/shared";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-budgets-opening",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink, SectionTabsComponent],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <div>
            <a
                class="inline-flex min-h-11 items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                [routerLink]="groupLink()"
                data-testid="back-to-group"
            >
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                <span>{{ texts.backToGroup }}</span>
            </a>
        </div>
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
        >
            <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    @if (kicker(); as text) {
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="kicker"
                            >{{ text }}</span
                        >
                    }
                    <h1 class="font-headline text-headline-lg text-balance text-on-surface">{{ title() }}</h1>
                    <p class="font-body text-body-md text-pretty text-on-surface-variant" data-testid="help">
                        {{ help() }}
                    </p>
                </div>
                <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm empty:hidden">
                    <ng-content />
                </div>
            </div>
            <zx-section-tabs
                shape="segmented"
                idPrefix="rp-tab"
                [active]="tab()"
                [items]="tabs"
                [ariaLabel]="tabsLabel()"
            />
        </section>
    `,
})
export class BudgetsOpeningComponent {
    private readonly active = inject(ActiveGroup);

    readonly tab = input.required<"budgets" | "reports" | "categories">();
    readonly title = input.required<string>();
    readonly help = input.required<string>();
    readonly tabsLabel = input.required<string>();

    protected readonly texts = REPORTS_TEXTS;
    protected readonly tabs: readonly SectionTab[] = [
        { key: "budgets", label: REPORTS_TEXTS.frame.tabBudgets, path: "/presupuestos" },
        { key: "reports", label: REPORTS_TEXTS.frame.tabReports, path: "/reportes" },
        { key: "categories", label: REPORTS_TEXTS.frame.tabCategories, path: "/categorias" },
    ];
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? null : REPORTS_TEXTS.kicker(name);
    });
    protected readonly groupLink = computed(() => {
        const id = this.active.activeId();
        return id === null ? ["/grupo"] : ["/grupo", id];
    });
}
