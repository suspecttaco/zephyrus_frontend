(function () {
    var colors = {
        bosque: ["#F8F6F1", "#121412"],
        marino: ["#F8F9FF", "#031427"],
        arcilla: ["#FFF8F5", "#17130F"],
        ciruela: ["#FBF8FF", "#121319"],
    };
    try {
        var dark = localStorage.getItem("zx.theme") === "dark";
        var palette = localStorage.getItem("zx.palette");
        if (!Object.prototype.hasOwnProperty.call(colors, palette)) {
            palette = "bosque";
        }
        if (dark) {
            document.documentElement.setAttribute("data-theme", "dark");
        }
        if (palette !== "bosque") {
            document.documentElement.setAttribute("data-palette", palette);
        }
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute("content", colors[palette][dark ? 1 : 0]);
        }
    } catch (error) {}
})();
