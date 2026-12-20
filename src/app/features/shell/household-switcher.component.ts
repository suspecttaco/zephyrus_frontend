import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { ActiveGroup } from "@app/core/groups";
import { ValueFlashDirective } from "@app/shared";
import { SHELL_TEXTS } from "./shell-texts";

let nextId = 0;

@Component({
    selector: "zx-household-switcher",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ValueFlashDirective],
    host: { class: "block min-w-0" },
    template: `
        @if (loading()) {
            <div
                class="zx-skeleton-block pointer-events-none h-11 w-40 rounded-full bg-surface-container-high"
                role="status"
                [attr.aria-label]="texts.householdLoading"
            ></div>
        } @else if (groups().length > 0) {
            <div
                class="flex min-w-0 gap-gutter-sm"
                [class]="variant() === 'sheet' ? 'flex-col items-stretch' : 'max-w-[12rem] items-center'"
            >
                <label
                    [for]="id"
                    class="font-label text-label-md text-on-surface-variant"
                    [class.sr-only]="variant() === 'header'"
                    >{{ texts.householdLabel }}</label
                >
                <div class="relative min-w-0 flex-1">
                    <select
                        [id]="id"
                        class="min-h-11 w-full min-w-0 max-w-full cursor-pointer appearance-none truncate rounded-full border border-outline-variant bg-surface py-gutter-sm pl-gutter-md pr-10 font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [zxValueFlash]="activeId()"
                        (change)="onChange($event)"
                    >
                        @for (group of groups(); track group.id) {
                            <option [value]="group.id" [selected]="group.id === activeId()">{{ group.name }}</option>
                        }
                    </select>
                    <span
                        class="material-symbols-outlined pointer-events-none absolute inset-y-0 right-gutter-sm flex items-center text-title-md text-on-surface-variant"
                        aria-hidden="true"
                        >expand_more</span
                    >
                </div>
            </div>
        }
    `,
})
export class HouseholdSwitcherComponent {
    private readonly active = inject(ActiveGroup);

    readonly variant = input<"header" | "sheet">("header");

    protected readonly texts = SHELL_TEXTS;
    protected readonly id = `household-switcher-${String(nextId++)}`;
    protected readonly groups = computed(() => this.active.groups() ?? []);
    protected readonly activeId = this.active.activeId;
    protected readonly loading = computed(() => this.active.status() === "loading" && this.active.groups() === null);

    protected onChange(event: Event): void {
        this.active.select((event.target as HTMLSelectElement).value);
    }
}
