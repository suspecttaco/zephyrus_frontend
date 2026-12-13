import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SkeletonComponent } from "@app/shared";

@Component({
    selector: "zx-dashboard-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SkeletonComponent],
    host: { class: "block", "aria-busy": "true" },
    template: `
        <div class="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
            <zx-skeleton class="lg:col-span-12" kind="card" [rows]="4" />
            <zx-skeleton class="lg:col-span-5" kind="card" [rows]="3" />
            <zx-skeleton class="lg:col-span-7" kind="card" [rows]="3" />
            <zx-skeleton class="lg:col-span-6" kind="list" [rows]="3" />
            <zx-skeleton class="lg:col-span-6" kind="list" [rows]="3" />
        </div>
    `,
})
export class DashboardSkeletonComponent {}
