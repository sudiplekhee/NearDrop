(() => {
    "use strict";

    const panel = document.querySelector("#qr-scanner-panel");
    if (!panel) return;

    const openButton = document.querySelector("#open-qr-scanner");
    const cancelButton = document.querySelector("#cancel-qr-scanner");
    const startButton = document.querySelector("#start-qr-scanner");
    const stopButton = document.querySelector("#stop-qr-scanner");
    const cameraSelect = document.querySelector("#camera-select");
    const status = document.querySelector("#qr-scanner-status");
    const sessionInput = document.querySelector("#session-code");

    let scanner = null;
    let isStarting = false;
    let isStopping = false;
    let hasScanned = false;

    function setStatus(message, isError = false) {
        status.textContent = message;
        status.classList.toggle("error", isError);
    }

    async function stopScanner() {
        if (!scanner || isStopping) return;
        isStopping = true;
        try {
            await scanner.stop();
        } catch (_) {}
        try {
            scanner.clear();
        } catch (_) {}
        stopButton.disabled = true;
        startButton.disabled = false;
        cameraSelect.disabled = false;
        isStopping = false;
    }

    function validPairingValue(value) {
        const text = value.trim();
        if (!text) return null;

        try {
            const url = new URL(text);
            const sessionId = url.searchParams.get("session");
            const token = url.searchParams.get("token");
            if (sessionId && token) return { sessionId, token, value: text };
        } catch (_) {}

        const separator = text.includes("|") ? "|" : text.includes(" ") ? " " : null;
        if (separator) {
            const parts = text.split(separator).map(part => part.trim()).filter(Boolean);
            if (parts.length === 2) return { sessionId: parts[0], token: parts[1], value: text };
        }
        return null;
    }

    async function handleScan(decodedText) {
        if (hasScanned) return;
        const pairing = validPairingValue(decodedText);
        if (!pairing) {
            setStatus("The QR code is not a valid NearDrop pairing link.", true);
            return;
        }

        hasScanned = true;
        setStatus("QR code decoded. Joining the existing session…");
        await stopScanner();
        if (sessionInput) sessionInput.value = decodedText;
        document.dispatchEvent(new CustomEvent("neardrop-join-session", {
            detail: { code: decodedText },
        }));
    }

    async function loadCameras() {
        if (!window.Html5Qrcode) {
            setStatus("QR scanner library could not load.", true);
            return;
        }
        try {
            const cameras = await Html5Qrcode.getCameras();
            cameraSelect.replaceChildren();
            if (!cameras.length) {
                cameraSelect.disabled = true;
                setStatus("No camera was found. Use the manual pairing-link fallback.", true);
                return;
            }
            cameras.forEach((camera, index) => {
                const option = document.createElement("option");
                option.value = camera.id;
                option.textContent = camera.label || `Camera ${index + 1}`;
                cameraSelect.append(option);
            });
            cameraSelect.disabled = false;
            setStatus("Camera ready. Choose a camera and start scanning.");
        } catch (error) {
            const denied = /permission|notallowed|denied/i.test(error?.message || "");
            setStatus(
                denied
                    ? "Camera permission was denied. Allow camera access in browser settings and try again."
                    : "Camera is unavailable or could not be accessed. Use manual entry.",
                true,
            );
        }
    }

    async function startScanner() {
        if (isStarting || hasScanned) return;
        isStarting = true;
        startButton.disabled = true;
        stopButton.disabled = false;
        setStatus("Requesting camera permission…");

        try {
            if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
                throw new Error("QR scanning requires HTTPS or localhost.");
            }
            if (!window.Html5Qrcode) throw new Error("QR scanner library could not load.");

            if (!scanner) scanner = new Html5Qrcode("qr-reader");
            if (!cameraSelect.options.length) await loadCameras();
            if (!cameraSelect.options.length) {
                startButton.disabled = false;
                stopButton.disabled = true;
                return;
            }

            await scanner.start(
                cameraSelect.value,
                { fps: 10, qrbox: { width: 260, height: 260 } },
                handleScan,
                () => {},
            );
            setStatus("Scanning… point the camera at the sender QR code.");
        } catch (error) {
            const text = String(error?.message || error);
            if (/permission|notallowed|denied/i.test(text)) {
                setStatus("Camera permission was denied. Allow camera access and try again.", true);
            } else if (/not found|no camera|devicesnotfound/i.test(text)) {
                setStatus("No camera was found. Use manual pairing entry.", true);
            } else {
                setStatus(text || "Unable to start the camera.", true);
            }
            stopButton.disabled = true;
            startButton.disabled = false;
        } finally {
            isStarting = false;
        }
    }

    openButton?.addEventListener("click", () => {
        panel.hidden = false;
        hasScanned = false;
        panel.scrollIntoView({ behavior: "smooth", block: "center" });
        loadCameras();
    });
    cancelButton?.addEventListener("click", async () => {
        await stopScanner();
        panel.hidden = true;
        hasScanned = false;
    });
    startButton?.addEventListener("click", startScanner);
    stopButton?.addEventListener("click", async () => {
        await stopScanner();
        setStatus("Camera stopped.");
    });
    cameraSelect?.addEventListener("change", async () => {
        if (stopButton && !stopButton.disabled) {
            await stopScanner();
            await startScanner();
        }
    });

    window.addEventListener("beforeunload", () => {
        if (scanner) {
            try { scanner.stop(); } catch (_) {}
        }
    });
})();
