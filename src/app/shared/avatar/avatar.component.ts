import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type AvatarSize = "sm" | "md" | "lg" | "xl" | "pair" | "row" | "mid" | "hero" | "profile";
export type AvatarTone = "primary" | "neutral" | "muted" | "container";

const ANONYMOUS = /^Miembro ·([0-9a-f]{2})/i;

export function initials(name: string | null | undefined): string {
    const trimmed = (name ?? "").trim();
    const letters =
        ANONYMOUS.exec(trimmed)?.[1] ??
        trimmed
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((word) => Array.from(word)[0] ?? "")
            .join("");
    return letters === "" ? "?" : letters.toLocaleUpperCase("es-MX");
}

const SIZES: Record<AvatarSize, string> = {
    sm: "w-7 h-7 text-label-sm",
    md: "w-8 h-8 text-label-md",
    lg: "w-11 h-11 text-label-lg",
    xl: "w-10 h-10 text-label-md",
    pair: "w-8 h-8 text-label-sm",
    row: "w-9 h-9 text-label-sm",
    mid: "w-9 h-9 text-label-md",
    hero: "w-12 h-12 text-title-md",
    profile: "w-14 h-14 text-title-lg",
};

const TONES: Record<AvatarTone, string> = {
    primary: "bg-primary text-on-primary",
    neutral: "bg-surface-container text-on-surface",
    muted: "bg-surface-container text-on-surface-variant",
    container: "bg-primary-container text-on-primary-container",
};

@Component({
    selector: "zx-avatar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        "[class]": "classes()",
        "[attr.aria-hidden]": "'true'",
    },
    template: `{{ text() }}`,
})
export class AvatarComponent {
    readonly name = input<string | null>();
    readonly size = input<AvatarSize>("md");
    readonly tone = input<AvatarTone>("primary");

    protected readonly text = computed(() => initials(this.name()));
    protected readonly classes = computed(
        () =>
            `inline-flex shrink-0 select-none items-center justify-center rounded-full font-label ${SIZES[this.size()]} ${TONES[this.tone()]}`,
    );
}
