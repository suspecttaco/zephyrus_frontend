import { ChangeDetectionStrategy, Component, computed, inject, input, viewChild, type ElementRef } from "@angular/core";
import { Categories, type CategoryScope } from "@app/core/categories";
import { CategoryManagerComponent } from "@app/shared/category-manager/category-manager.component";
import { revealSectionOnFragment } from "@app/shared/category-manager/reveal-section";

export const CATEGORIES_FRAGMENT = "categorias";

export const GROUP_CATEGORY_TEXTS = {
    region: "Categorías del hogar",
    readOnly: "Solo quien administra el hogar puede cambiar las categorías.",
} as const;

@Component({
    selector: "zx-group-categories",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CategoryManagerComponent],
    host: { class: "block" },
    template: `
        <div
            #anchor
            [id]="fragment"
            class="zx-item-in flex flex-col gap-gutter-lg"
            style="--zx-index: 2; scroll-margin-top: 5rem"
        >
            <zx-category-manager [scope]="scope()" [canWrite]="canWrite() === true" [regionLabel]="texts.region" />
            @if (canWrite() === false) {
                <div
                    class="zx-content-in flex items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm"
                    data-testid="admin-note"
                >
                    <span
                        class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                        aria-hidden="true"
                        >lock</span
                    >
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.readOnly }}</span>
                </div>
            }
        </div>
    `,
})
export class GroupCategoriesComponent {
    private readonly categories = inject(Categories);
    private readonly anchor = viewChild.required<ElementRef<HTMLElement>>("anchor");

    readonly groupId = input.required<string>();
    // Nulo mientras no se conoce el rol: ni acciones ni aviso.
    readonly canWrite = input<boolean | null>(null);
    // Lo que va encima de la sección ya tiene su alto definitivo.
    readonly contentAboveSettled = input(false);

    protected readonly texts = GROUP_CATEGORY_TEXTS;
    protected readonly fragment = CATEGORIES_FRAGMENT;
    protected readonly scope = computed<CategoryScope>(() => ({ kind: "household", groupId: this.groupId() }));

    constructor() {
        revealSectionOnFragment(
            CATEGORIES_FRAGMENT,
            () => {
                const { status } = this.categories.state(this.scope());
                return this.contentAboveSettled() && (status === "ready" || status === "error");
            },
            () => this.anchor().nativeElement,
        );
    }
}
