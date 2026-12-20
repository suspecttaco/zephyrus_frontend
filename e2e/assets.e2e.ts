import { expect, test } from "@playwright/test";

const TEXT_FAMILIES = ["Plus Jakarta Sans Variable", "Fraunces Variable", "JetBrains Mono Variable"];
const ICON_FAMILY = "Material Symbols Outlined Variable";

test.describe("fuentes e iconos alojados", () => {
    test("las cuatro familias (Fraunces, Plus Jakarta Sans, JetBrains Mono e iconos) se cargan desde el proyecto", async ({
        page,
    }) => {
        await page.goto("/acceso");
        const loaded = await page.evaluate(
            async ({ text, icon }) => {
                await Promise.all([
                    ...text.map((family) => document.fonts.load(`600 16px "${family}"`, "Zephyrus")),
                    document.fonts.load(`16px "${icon}"`, "account_balance_wallet"),
                ]);
                return [...text, icon].map((family) => ({
                    family,
                    check: document.fonts.check(`16px "${family}"`),
                    faces: [...document.fonts].filter(
                        (face) => face.family.includes(family) && face.status === "loaded",
                    ).length,
                }));
            },
            { text: TEXT_FAMILIES, icon: ICON_FAMILY },
        );
        for (const item of loaded) {
            expect(item.check, item.family).toBe(true);
            expect(item.faces, item.family).toBeGreaterThan(0);
        }
    });

    test("ninguna petición sale de localhost durante la carga", async ({ page }) => {
        const hosts = new Set<string>();
        page.on("request", (request) => {
            const url = new URL(request.url());
            if (url.protocol.startsWith("http")) {
                hosts.add(url.hostname);
            }
        });
        await page.goto("/acceso", { waitUntil: "networkidle" });
        await page.evaluate(() => document.fonts.ready);
        expect([...hosts]).toEqual(["localhost"]);
    });

    test("el icono se pinta con la fuente de iconos y no como texto en ligadura", async ({ page }) => {
        await page.goto("/acceso");
        const icon = page.getByTestId("brand-icon");
        await expect(icon).toBeVisible();
        await page.evaluate(() =>
            document.fonts.load('16px "Material Symbols Outlined Variable"', "account_balance_wallet"),
        );
        const metrics = await icon.evaluate((el) => ({
            fontSize: parseFloat(getComputedStyle(el).fontSize),
            offsetWidth: el.getBoundingClientRect().width,
            scrollWidth: el.scrollWidth,
            family: getComputedStyle(el).fontFamily,
        }));
        expect(metrics.family).toContain("Material Symbols Outlined Variable");
        expect(metrics.offsetWidth).toBeCloseTo(metrics.fontSize, 0);
        expect(metrics.scrollWidth).toBeLessThanOrEqual(Math.ceil(metrics.fontSize * 1.2));
    });
});
