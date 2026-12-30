import { ChangeDetectionStrategy, Component, computed, inject, viewChild, type ElementRef } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { Categories, type CategoryScope } from "@app/core/categories";
import { PreferenceCatalogs, PreferencesService } from "@app/core/preferences";
import { CategoryManagerComponent } from "@app/shared/category-manager/category-manager.component";
import { revealSectionOnFragment } from "@app/shared/category-manager/reveal-section";
import { PROFILE_TEXTS } from "./profile-texts";

export const PROFILE_CATEGORIES_FRAGMENT = "categorias";

const PERSONAL: CategoryScope = { kind: "personal" };

@Component({
    selector: "zx-profile-categories",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CategoryManagerComponent],
    host: { class: "block" },
    template: `
        <div #anchor [id]="fragment" style="scroll-margin-top: 5rem">
            <zx-category-manager
                look="profile"
                [scope]="scope"
                [canWrite]="canWrite()"
                [regionLabel]="texts.categoriesRegion"
                [description]="texts.categoriesNote"
            />
        </div>
    `,
})
export class ProfileCategoriesComponent {
    private readonly auth = inject(AuthService);
    private readonly categories = inject(Categories);
    private readonly preferences = inject(PreferencesService);
    private readonly catalogs = inject(PreferenceCatalogs);
    private readonly anchor = viewChild.required<ElementRef<HTMLElement>>("anchor");

    protected readonly texts = PROFILE_TEXTS;
    protected readonly fragment = PROFILE_CATEGORIES_FRAGMENT;
    protected readonly scope = PERSONAL;
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");

    constructor() {
        revealSectionOnFragment(
            PROFILE_CATEGORIES_FRAGMENT,
            () => this.settled(),
            () => this.anchor().nativeElement,
        );
    }

    // Lo de encima (preferencias y recordatorios) cambia de alto al cargar.
    private settled(): boolean {
        const list = this.categories.state(PERSONAL).status;
        if (list !== "ready" && list !== "error") {
            return false;
        }
        const preferences = this.preferences.status();
        if (preferences === "failed") {
            return true;
        }
        return (
            preferences === "ready" &&
            [this.catalogs.currencies(), this.catalogs.locales(), this.catalogs.timeZones()].every(
                (catalog) => catalog.status === "ready" || catalog.status === "error",
            )
        );
    }
}
