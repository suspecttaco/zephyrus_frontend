import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SkeletonComponent } from "@app/shared";

@Component({
    selector: "zx-dashboard-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SkeletonComponent],
    host: { class: "block", "aria-busy": "true" },
    template: `
        <div class="flex flex-col gap-gutter-md md:grid md:grid-cols-12">
            <zx-skeleton class="md:col-span-12 xl:col-span-7" kind="card" [rows]="2" />
            <zx-skeleton class="md:col-span-12 xl:col-span-5" kind="list" [rows]="2" />
            <div class="flex flex-col gap-gutter-md md:col-span-7 2xl:col-span-5">
                <zx-skeleton kind="card" [rows]="4" />
                <zx-skeleton kind="list" [rows]="4" />
            </div>
            <div class="flex flex-col gap-gutter-md md:col-span-5 2xl:col-span-7">
                <zx-skeleton kind="card" [rows]="3" />
                <zx-skeleton kind="list" [rows]="3" />
            </div>
        </div>
    `,
})
export class DashboardSkeletonComponent {}
