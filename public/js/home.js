(async function () {
    "use strict";
    const status = document.querySelector("#backend-status");
    try {
        const response = await fetch(window.NearDropConfig.apiUrl("/api/status"));
        if (!response.ok) throw new Error(`Backend returned ${response.status}`);
        const data = await response.json();
        status.textContent = `Backend ready — ${data.app || "NearDrop"}`;
        status.classList.add("ok");
    } catch (error) {
        status.textContent = "Backend unavailable. Configure the API base URL in Settings.";
        status.classList.add("error");
        console.error(error);
    }
})();
