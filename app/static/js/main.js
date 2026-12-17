const statusElement = document.querySelector("#phase-status");
const sendButton = document.querySelector("#send-button");
const receiveButton = document.querySelector("#receive-button");

async function checkBackend() {
    try {
        const response = await fetch("/api/status");
        if (!response.ok) {
            throw new Error(`Status request failed (${response.status})`);
        }

        const status = await response.json();
        statusElement.textContent = `NearDrop is ready — Phase ${status.phase} foundation active.`;
        statusElement.classList.add("ok");
    } catch (error) {
        statusElement.textContent = "Cannot reach the NearDrop service.";
        statusElement.classList.add("error");
        console.error(error);
    }
}

sendButton.addEventListener("click", () => {
    window.location.href = "/send";
});

receiveButton.addEventListener("click", () => {
    window.location.href = "/receive";
});

checkBackend();
