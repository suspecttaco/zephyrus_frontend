import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { SHARED_TEXTS } from "../texts";

export type SkeletonKind = "card" | "list" | "table";

@Component({
    selector: "zx-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        role: "status",
        "aria-busy": "true",
        class: "block",
    },
    template: `
        <span class="sr-only">{{ label() }}</span>
        @switch (kind()) {
            @case ("card") {
                <div
                    class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-lg"
                    aria-hidden="true"
                >
                    <div class="zx-skeleton-block h-5 w-1/3 rounded-sm bg-surface-container-high"></div>
                    @for (row of rowList(); track row) {
                        <div class="zx-skeleton-block h-4 w-full rounded-sm bg-surface-container"></div>
                    }
                </div>
            }
            @case ("list") {
                <div class="flex flex-col gap-gutter-md" aria-hidden="true">
                    @for (row of rowList(); track row) {
                        <div class="flex items-center gap-gutter-md">
                            <div
                                class="zx-skeleton-block h-8 w-8 shrink-0 rounded-full bg-surface-container-high"
                            ></div>
                            <div class="flex flex-1 flex-col gap-gutter-xs">
                                <div class="zx-skeleton-block h-4 w-2/3 rounded-sm bg-surface-container-high"></div>
                                <div class="zx-skeleton-block h-3 w-1/3 rounded-sm bg-surface-container"></div>
                            </div>
                        </div>
                    }
                </div>
            }
            @case ("table") {
                <div class="flex flex-col gap-gutter-sm" aria-hidden="true">
                    <div class="zx-skeleton-block h-8 w-full rounded-sm bg-surface-container-high"></div>
                    @for (row of rowList(); track row) {
                        <div class="zx-skeleton-block h-6 w-full rounded-sm bg-surface-container"></div>
                    }
                </div>
            }
        }
    `,
})
export class SkeletonComponent {
    readonly kind = input<SkeletonKind>("card");
    readonly rows = input(3);
    readonly label = input<string>(SHARED_TEXTS.loading);

    protected readonly rowList = computed(() => Array.from({ length: Math.max(0, this.rows()) }, (_, index) => index));
}
