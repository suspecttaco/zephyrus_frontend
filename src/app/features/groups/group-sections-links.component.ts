import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { GROUP_TEXTS } from "./groups-texts";
import { HouseholdActivation } from "./household-activation.service";

interface SectionLink {
    testId: string;
    icon: string;
    label: string;
    path: string;
    // «query» además lleva el hogar en `?hogar=`; en ambos casos abrir el enlace activa este hogar.
    carries: "query" | "active";
}

const PILL =
    "inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface font-label text-label-md text-on-surface whitespace-nowrap";
const DESKTOP = `${PILL} min-h-9 px-gutter-sm transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`;
const COMPACT = `${PILL} min-h-11 shrink-0 px-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`;

// Los ocho enlaces del mockup, en su orden; los dos últimos («Ver reportes» y «Ver categorías») se agregan por orden del humano para que esas vistas sigan teniendo entrada en escritorio.
export const SECTION_LINKS: readonly SectionLink[] = [
    {
        testId: "view-expenses",
        icon: "receipt_long",
        label: GROUP_TEXTS.viewExpenses,
        path: "/gastos-grupo",
        carries: "active",
    },
    { testId: "view-balances", icon: "balance", label: GROUP_TEXTS.viewBalances, path: "/balances", carries: "active" },
    { testId: "view-debts", icon: "home", label: GROUP_TEXTS.viewDebts, path: "/deudas", carries: "active" },
    { testId: "view-loans", icon: "trending_up", label: GROUP_TEXTS.viewLoans, path: "/prestamos", carries: "query" },
    {
        testId: "view-investments",
        icon: "savings",
        label: GROUP_TEXTS.viewInvestments,
        path: "/inversiones",
        carries: "query",
    },
    {
        testId: "view-budgets",
        icon: "pie_chart",
        label: GROUP_TEXTS.viewBudgets,
        path: "/presupuestos",
        carries: "active",
    },
    { testId: "view-lists", icon: "shopping_cart", label: GROUP_TEXTS.viewLists, path: "/listas", carries: "active" },
    {
        testId: "view-activity",
        icon: "history",
        label: GROUP_TEXTS.viewActivity,
        path: "/actividad",
        carries: "active",
    },
    { testId: "view-reports", icon: "bar_chart", label: GROUP_TEXTS.viewReports, path: "/reportes", carries: "active" },
    {
        testId: "view-categories",
        icon: "category",
        label: GROUP_TEXTS.viewCategories,
        path: "/categorias",
        carries: "active",
    },
];

@Component({
    selector: "zx-group-sections-links",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NgTemplateOutlet, RouterLink],
    // Escritorio: los enlaces son hermanos de la fila de metadatos; el contenedor no pinta caja.
    host: { "[class]": "compact() ? 'block' : 'contents'" },
    template: `
        <ng-template #links>
            @for (link of sections; track link.testId) {
                <a
                    [class]="compact() ? compactClass : desktopClass"
                    [routerLink]="link.path"
                    [queryParams]="link.carries === 'query' ? { hogar: groupId() } : null"
                    [attr.data-testid]="link.testId"
                    (click)="select()"
                >
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">{{ link.icon }}</span>
                    <span>{{ link.label }}</span>
                </a>
            }
        </ng-template>
        @if (compact()) {
            <section
                class="flex items-center gap-gutter-sm overflow-x-auto pb-1"
                [attr.aria-label]="texts.sectionsLabel"
            >
                <ng-container [ngTemplateOutlet]="links" />
            </section>
        } @else {
            <ng-container [ngTemplateOutlet]="links" />
        }
    `,
})
export class GroupSectionsLinksComponent {
    readonly groupId = input.required<string>();
    readonly groupName = input.required<string>();
    readonly compact = input(false);

    private readonly activation = inject(HouseholdActivation);

    protected readonly texts = GROUP_TEXTS;
    protected readonly sections = SECTION_LINKS;
    protected readonly desktopClass = DESKTOP;
    protected readonly compactClass = COMPACT;

    protected select(): void {
        this.activation.activate({ id: this.groupId(), name: this.groupName() });
    }
}
