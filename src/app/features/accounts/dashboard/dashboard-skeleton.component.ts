import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SkeletonComponent } from "@app/shared";

@Component({
    selector: "zx-dashboard-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SkeletonComponent],
    host: { class: "block", "aria-busy": "true" },
    template: `
        <div class="flex flex-col gap-gutter-lg md:grid md:grid-cols-12 md:items-start">
            <zx-skeleton class="md:col-span-12" kind="card" [rows]="5" />
            <div class="flex flex-col gap-gutter-lg md:col-span-7">
                <zx-skeleton kind="card" [rows]="6" />
                <zx-skeleton kind="card" [rows]="5" />
            </div>
            <div class="flex flex-col gap-gutter-lg md:col-span-5">
                <zx-skeleton kind="card" [rows]="3" />
                <zx-skeleton kind="card" [rows]="5" />
                <zx-skeleton kind="card" [rows]="3" />
            </div>
        </div>
    `,
})
export class DashboardSkeletonComponent {}
