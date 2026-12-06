import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CardDirective } from "@app/shared";
import { nextSectionId } from "./section-id";

@Component({
    selector: "zx-profile-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective],
    host: { class: "block" },
    template: `
        <section zxCard class="flex flex-col gap-gutter-md" [attr.aria-labelledby]="headingId">
            <h2 [id]="headingId" class="font-title text-title-lg text-on-surface">{{ title() }}</h2>
            <ng-content />
        </section>
    `,
})
export class ProfileSectionComponent {
    readonly title = input.required<string>();
    protected readonly headingId = nextSectionId();
}
