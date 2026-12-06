import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { EmptyStateComponent, formatDate, NOW, PageHeaderComponent, TIME_ZONE } from "@app/shared";
import { HOME_TEXTS } from "./home-texts";

@Component({
    selector: "zx-home-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [EmptyStateComponent, PageHeaderComponent],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="subtitle()" />
        <zx-empty-state icon="dashboard" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
    `,
})
export class HomePageComponent {
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = HOME_TEXTS;
    protected readonly title = computed(() => HOME_TEXTS.greeting(this.auth.user()?.name ?? ""));
    protected readonly subtitle = computed(() => {
        const now = this.now();
        return formatDate(now, { now, timeZone: this.timeZone }, "long");
    });
}
