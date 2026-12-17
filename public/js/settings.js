(function () {
    "use strict";
    const input = document.querySelector("#api-base-url");
    const status = document.querySelector("#settings-status");
    input.value = window.NearDropConfig.apiBaseUrl;
    document.querySelector("#save-api-base-url").addEventListener("click", () => {
        let value = input.value.trim();
        if (value) {
            try {
                const parsed = new URL(value);
                if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
                value = parsed.origin + (parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, ""));
            } catch (_) {
                status.textContent = "Enter a valid http:// or https:// URL.";
                status.className = "status-line error";
                return;
            }
        }
        window.NearDropConfig.setApiBaseUrl(value);
    });
})();
