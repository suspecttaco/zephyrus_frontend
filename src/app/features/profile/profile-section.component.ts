import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { nextSectionId } from "./section-id";

@Component({
    selector: "zx-profile-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-5 sm:p-gutter-lg"
            [class.max-sm:gap-gutter-sm]="tight()"
            [attr.aria-labelledby]="headingId"
        >
            <h2 [id]="headingId" class="font-headline text-title-lg text-on-surface sm:font-title sm:text-title-md">
                {{ title() }}
            </h2>
            <ng-content />
        </section>
    `,
})
export class ProfileSectionComponent {
    readonly title = input.required<string>();
    readonly tight = input(false);
    protected readonly headingId = nextSectionId();
}
