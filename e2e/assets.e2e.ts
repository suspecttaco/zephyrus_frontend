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
                    ...text.map((family) => document.fonts.load(`600 16px "${family}"`, "Zaldeo")),
                    document.fonts.load(`16px "${icon}"`, "lock"),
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
        const icon = page.getByTestId("feature-icon").first();
        await expect(icon).toBeVisible();
        await page.evaluate(() => document.fonts.load('16px "Material Symbols Outlined Variable"', "lock"));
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

test.describe("marca Zaldeo", () => {
    const fills = ["rgb(20, 61, 43)", "rgb(180, 83, 9)"];
    const invertedFills = ["rgb(255, 255, 255)", "rgb(251, 191, 36)"];

    for (const [theme, expected] of [
        ["light", fills],
        ["dark", invertedFills],
    ] as const) {
        test(`el isotipo de la cabecera usa los colores del manual en tema ${theme}`, async ({ page }) => {
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            await page.goto("/acceso");
            const paths = page.locator("zx-public-header zx-brand-mark path");
            await expect(paths).toHaveCount(2);
            await expect
                .poll(() => paths.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fill)))
                .toEqual(expected);
        });
    }

    test("el documento se titula Zaldeo y sirve el favicon del manual en SVG y en ICO de 16, 32 y 48 px", async ({
        page,
    }) => {
        const index = await (await page.request.get("/")).text();
        expect(index).toContain("<title>Zaldeo</title>");
        expect(index).toContain('<link rel="icon" type="image/x-icon" href="favicon.ico" sizes="48x48"');
        expect(index).toContain('<link rel="icon" type="image/svg+xml" href="favicon.svg"');

        const svg = await page.request.get("/favicon.svg");
        expect(svg.headers()["content-type"]).toContain("image/svg+xml");
        const source = await svg.text();
        expect(source).toContain('rx="14" fill="#143D2B"');
        expect(source).toContain('d="M14 16H46L18 44H14V16Z" fill="#FFFFFF"');
        expect(source).toContain('d="M50 48H18L46 20H50V48Z" fill="#FBBF24"');

        const ico = await (await page.request.get("/favicon.ico")).body();
        const count = ico.readUInt16LE(4);
        expect(Array.from({ length: count }, (_, entry) => ico.readUInt8(6 + entry * 16))).toEqual([16, 32, 48]);
    });

    test("la política de privacidad explica el acceso con Google y su cookie", async ({ page }) => {
        await page.goto("/privacidad.html");
        const body = page.locator("body");
        await expect(body).toContainText(
            "Si entras con Google, Zaldeo recibe de Google tu nombre, tu correo, si está verificado y un identificador de tu cuenta de Google. Solo se usan para crear o abrir tu cuenta: no se pide acceso a tu correo, contactos ni archivos, y Zaldeo no guarda claves de Google. Puedes desvincularlo desde tu Perfil y se borra al eliminar tu cuenta.",
        );
        await expect(body).toContainText("Al entrar con Google se usa además una cookie temporal de 10 minutos.");
    });

    test("la política de privacidad explica lo que ve el administrador del sistema", async ({ page }) => {
        await page.goto("/privacidad.html");
        await expect(page.locator("body")).toContainText(
            "El administrador del sistema ve en la aplicación la lista de cuentas (nombre y correo) y la bitácora de seguridad y cambios, que puede incluir direcciones IP, y gestiona roles. No ve tus cuentas ni tus movimientos, ni entra en grupos de los que no es miembro. Quien administra el servicio tiene acceso técnico a la base de datos.",
        );
    });

    test("la política de privacidad dice quién ve las categorías propias y cuáles se borran", async ({ page }) => {
        await page.goto("/privacidad.html");
        const body = page.locator("body");
        await expect(body).toContainText("presupuestos, categorías propias, listas y datos de tus grupos.");
        await expect(body).toContainText("lo ven los miembros de ese grupo, incluidas las categorías del hogar.");
        await expect(body).toContainText("pagos recurrentes, categorías personales, contactos");
        await expect(body).toContainText("presupuestos, categorías y listas compartidos en tus hogares se conservan");
    });

    test("la política de privacidad explica los comentarios: qué se guarda, quién los lee y que se borran", async ({
        page,
    }) => {
        await page.goto("/privacidad.html");
        const body = page.locator("body");
        await expect(body).toContainText(
            "Si nos envías un comentario o reportas un problema, se guarda tu texto, el tipo, la pantalla desde la que lo envías, la versión de la app, tu navegador, el tamaño de la ventana y la fecha, asociado a tu cuenta.",
        );
        await expect(body).toContainText(
            "Tus comentarios y esos datos los lee quien administra el servicio, junto con tu nombre y tu correo. No incluyas contraseñas ni datos bancarios.",
        );
        await expect(body).toContainText("notificaciones, comentarios enviados, solicitudes de soporte y sesiones");
    });

    test("la política de privacidad dice que se guarda hasta qué novedad se ha visto", async ({ page }) => {
        await page.goto("/privacidad.html");
        await expect(page.locator("li", { hasText: "Hasta qué novedad has visto." })).toHaveCount(1);
    });

    test("la política de privacidad dice lo que guarda la instalación en el dispositivo", async ({ page }) => {
        await page.goto("/privacidad.html");
        await expect(page.locator("body")).toContainText(
            "Instalar o usar Zaldeo puede guardar en tu dispositivo una página «sin conexión» y los iconos de la app, sin datos tuyos.",
        );
    });

    for (const [path, title, updated] of [
        ["/privacidad.html", "Política de privacidad · Zaldeo", "1 de enero de 2027"],
        ["/terminos.html", "Condiciones del servicio · Zaldeo", "26 de diciembre de 2026"],
    ] as const) {
        test(`${path} lleva la marca y la fecha de la última actualización`, async ({ page }) => {
            await page.goto(path);
            await expect(page).toHaveTitle(title);
            const body = page.locator("body");
            await expect(body).toContainText(`Última actualización: ${updated}.`);
            await expect(body).toContainText("Volver a Zaldeo");
            await expect(body).not.toContainText("Zephyrus");
        });
    }
});
