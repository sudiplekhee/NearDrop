(function () {
    "use strict";

    const savedBaseUrl = window.localStorage.getItem("neardrop-api-base-url");
    const configuredBaseUrl =
        savedBaseUrl ||
        window.NEARDROP_API_BASE_URL ||
        (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
            ? "http://127.0.0.1:8001"
            : "");

    const normalizedBaseUrl = configuredBaseUrl
        ? String(configuredBaseUrl).trim().replace(/\/+$/, "")
        : "";

    window.NearDropConfig = {
        apiBaseUrl: normalizedBaseUrl,
        apiUrl(path) {
            return `${normalizedBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
        },
        websocketUrl(path) {
            const httpProtocol = window.location.protocol === "https:" ? "https:" : "http:";
            const source = normalizedBaseUrl
                ? new URL(normalizedBaseUrl, `${httpProtocol}//${window.location.host}`)
                : new URL(path, `${httpProtocol}//${window.location.host}`);
            const protocol = source.protocol === "https:" ? "wss:" : "ws:";
            return `${protocol}//${source.host}${source.pathname === "/" ? "" : source.pathname.replace(/\/+$/, "")}${path}`;
        },
        setApiBaseUrl(value) {
            window.localStorage.setItem("neardrop-api-base-url", String(value).trim().replace(/\/+$/, ""));
            window.location.reload();
        },
    };
})();
