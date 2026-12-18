(() => {
    "use strict";

    const CHUNK_SIZE = 64 * 1024;
    const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024;
    const isSender = Boolean(document.querySelector("#continue-send"));
    let session = null;
    let roleToken = null;
    let socket = null;
    let peerConnection = null;
    let dataChannel = null;
    let iceServers = [];
    let joining = false;
    let joinedSessionId = null;

    function inferredDeviceName() {
        const ua = navigator.userAgent;
        const platform = navigator.platform || "";
        let type = "Unknown Device";
        if (/iPhone/i.test(ua)) type = "iPhone";
        else if (/iPad/i.test(ua)) type = "iPad";
        else if (/Android/i.test(ua)) type = "Android Phone";
        else if (/Macintosh/i.test(platform)) type = "Mac";
        else if (/Windows/i.test(platform)) type = "Windows Device";
        let browser = "";
        if (/Edg\//.test(ua)) browser = "Edge";
        else if (/CriOS\//.test(ua) || /Chrome\//.test(ua)) browser = "Chrome";
        else if (/FxiOS\//.test(ua) || /Firefox\//.test(ua)) browser = "Firefox";
        else if (/Safari\//.test(ua)) browser = "Safari";
        return browser ? `${type} · ${browser}` : type;
    }

    const deviceInput = document.querySelector("#device-name");
    if (deviceInput) {
        const saved = localStorage.getItem("neardrop-device-name");
        deviceInput.value = saved || inferredDeviceName();
        deviceInput.addEventListener("change", () => {
            const name = deviceInput.value.trim();
            if (name) localStorage.setItem("neardrop-device-name", name);
        });
    }

    async function loadIceServers() {
        const response = await fetch("/api/webrtc-config");
        if (!response.ok) throw new Error("Unable to load WebRTC configuration");
        const config = await response.json();
        iceServers = config.iceServers || [];
    }

    function wsUrl(sessionId, role, token) {
        const protocol = location.protocol === "https:" ? "wss:" : "ws:";
        return `${protocol}//${location.host}/ws/signaling/${encodeURIComponent(sessionId)}?role=${role}&token=${encodeURIComponent(token)}`;
    }

    const SHA256_K = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];

    class Sha256 {
        constructor() {
            this.h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
            this.buffer = new Uint8Array(64);
            this.bufferLength = 0;
            this.bytes = 0;
        }
        update(data) {
            this.bytes += data.length;
            let offset = 0;
            if (this.bufferLength) {
                const needed = 64 - this.bufferLength;
                const take = Math.min(needed, data.length);
                this.buffer.set(data.subarray(0, take), this.bufferLength);
                this.bufferLength += take;
                offset += take;
                if (this.bufferLength === 64) {
                    this.process(this.buffer);
                    this.bufferLength = 0;
                }
            }
            while (offset + 64 <= data.length) {
                this.process(data.subarray(offset, offset + 64));
                offset += 64;
            }
            if (offset < data.length) {
                this.buffer.set(data.subarray(offset));
                this.bufferLength = data.length - offset;
            }
        }
        process(block) {
            const w = new Uint32Array(64);
            for (let i = 0; i < 16; i++) {
                w[i] = (block[i*4]<<24) | (block[i*4+1]<<16) | (block[i*4+2]<<8) | block[i*4+3];
            }
            for (let i = 16; i < 64; i++) {
                const s0 = this.rotr(w[i-15],7) ^ this.rotr(w[i-15],18) ^ (w[i-15]>>>3);
                const s1 = this.rotr(w[i-2],17) ^ this.rotr(w[i-2],19) ^ (w[i-2]>>>10);
                w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
            }
            let [a,b,c,d,e,f,g,h] = this.h;
            for (let i=0;i<64;i++) {
                const S1 = this.rotr(e,6) ^ this.rotr(e,11) ^ this.rotr(e,25);
                const ch = (e & f) ^ (~e & g);
                const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
                const S0 = this.rotr(a,2) ^ this.rotr(a,13) ^ this.rotr(a,22);
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const t2 = (S0 + maj) >>> 0;
                h=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
            }
            this.h = this.h.map((value,index) => (value + [a,b,c,d,e,f,g,h][index]) >>> 0);
        }
        rotr(value, count) { return (value>>>count) | (value<<(32-count)); }
        digest() {
            const zeros = (56 - ((this.bufferLength + 1) % 64) + 64) % 64;
            const final = new Uint8Array(this.bufferLength + 1 + zeros + 8);
            final.set(this.buffer.subarray(0, this.bufferLength));
            final[this.bufferLength] = 0x80;
            const view = new DataView(final.buffer);
            const bits = this.bytes * 8;
            view.setUint32(final.length-4, bits >>> 0, false);
            view.setUint32(final.length-8, Math.floor(bits / 0x100000000) >>> 0, false);
            for (let offset = 0; offset < final.length; offset += 64) {
                this.process(final.subarray(offset, offset + 64));
            }
            return this.h.map(value => value.toString(16).padStart(8,"0")).join("");
        }
    }

    async function sha256File(file, progress) {
        const hasher = new Sha256();
        for (let offset = 0; offset < file.size; offset += CHUNK_SIZE * 16) {
            const chunk = new Uint8Array(await file.slice(offset, offset + CHUNK_SIZE * 16).arrayBuffer());
            hasher.update(chunk);
            if (progress) progress(offset / file.size);
        }
        return hasher.digest();
    }

    function createPeerConnection() {
        const pc = new RTCPeerConnection({ iceServers });
        pc.onicecandidate = event => {
            if (event.candidate) {
                socket.send(JSON.stringify({
                    type: "ice-candidate",
                    payload: event.candidate.toJSON(),
                }));
            }
        };
        pc.onconnectionstatechange = () => {
            const status = document.querySelector("#connection-status") || document.querySelector("#receiver-status");
            if (status) status.textContent = `Connection: ${pc.connectionState}`;
        };
        pc.ondatachannel = event => {
            dataChannel = event.channel;
            configureReceiverDataChannel(dataChannel);
        };
        return pc;
    }

    function waitForBufferedAmount(channel, threshold = 8 * 1024 * 1024) {
        if (channel.bufferedAmount <= threshold) return Promise.resolve();
        return new Promise(resolve => {
            const onBufferedAmountLow = () => {
                channel.removeEventListener("bufferedamountlow", onBufferedAmountLow);
                resolve();
            };
            channel.addEventListener("bufferedamountlow", onBufferedAmountLow);
            channel.bufferedAmountLowThreshold = threshold;
            setTimeout(() => {
                channel.removeEventListener("bufferedamountlow", onBufferedAmountLow);
                resolve();
            }, 100);
        });
    }

    async function sendFiles(channel, files) {
        const prepared = [];
        for (const file of files) {
            if (file.size > MAX_FILE_SIZE) throw new Error(`${file.name} exceeds 5 GB`);
            const hash = await sha256File(file);
            prepared.push({ id: crypto.randomUUID(), name: file.name, size: file.size, type: file.type, sha256: hash, file });
        }

        channel.send(JSON.stringify({ type: "files", files: prepared.map(({ file, ...metadata }) => metadata) }));

        for (const item of prepared) {
            channel.send(JSON.stringify({ type: "file-start", fileId: item.id, name: item.name, size: item.size }));
            let offset = 0;
            while (offset < item.size) {
                if (channel.readyState !== "open") throw new Error("DataChannel closed");
                const slice = item.file.slice(offset, Math.min(offset + CHUNK_SIZE, item.size));
                const buffer = await slice.arrayBuffer();
                channel.send(JSON.stringify({ type: "chunk-start", fileId: item.id, offset, size: buffer.byteLength }));
                channel.send(buffer);
                await waitForBufferedAmount(channel);
                offset += buffer.byteLength;
                document.querySelector("#transfer-progress").textContent =
                    `${item.name}: ${((offset / item.size) * 100).toFixed(1)}%`;
            }
            channel.send(JSON.stringify({ type: "file-end", fileId: item.id, sha256: item.sha256 }));
        }
        channel.send(JSON.stringify({ type: "transfer-end" }));
    }

    function createOpfsPath(name) {
        if (!navigator.storage?.getDirectory) return null;
        return navigator.storage.getDirectory().then(async root => {
            const handle = await root.getFileHandle(name.replace(/[\\/]/g, "_"), { create: true });
            return handle;
        });
    }

    let receiving = null;

    async function configureReceiverDataChannel(channel) {
        channel.binaryType = "arraybuffer";
        channel.onmessage = async event => {
            if (typeof event.data === "string") {
                const message = JSON.parse(event.data);
                if (message.type === "files") {
                    receiving = new Map(message.files.map(file => [file.id, file]));
                    document.querySelector("#receiver-progress").textContent =
                        `${message.files.length} file(s) ready`;
                    channel.send(JSON.stringify({ type: "receiver-ready" }));
                    return;
                }
                if (message.type === "file-start") {
                    const file = receiving?.get(message.fileId);
                    if (!file) return;
                    let writable = null;
                    if (navigator.storage?.getDirectory) {
                        const handle = await createOpfsPath(file.name);
                        writable = await handle.createWritable();
                        file.handle = handle;
                    } else {
                        file.parts = [];
                    }
                    file.writable = writable;
                    file.received = 0;
                    return;
                }
                if (message.type === "chunk-start") {
                    const file = receiving?.get(message.fileId);
                    if (file) file.pendingChunk = message;
                    return;
                }
                if (message.type === "file-end") {
                    const file = receiving?.get(message.fileId);
                    if (file?.writable) await file.writable.close();
                    let receivedFile = null;
                    if (file?.handle) {
                        receivedFile = await file.handle.getFile();
                        const actualHash = await sha256File(receivedFile);
                        if (actualHash !== message.sha256) {
                            document.querySelector("#receiver-progress").textContent =
                                `${file.name}: SHA-256 mismatch`;
                            return;
                        }
                    } else if (file?.parts) {
                        receivedFile = new Blob(file.parts, { type: file.type });
                    }
                    document.querySelector("#receiver-progress").textContent =
                        `${file?.name || "File"} received and verified`;
                    if (receivedFile) {
                        const download = document.createElement("a");
                        download.textContent = `Download ${file.name}`;
                        download.href = URL.createObjectURL(receivedFile);
                        download.download = file.name;
                        download.dataset.neardropDownload = "true";
                        document.querySelector("#receiver-progress").append(document.createElement("br"), download);
                    }
                    return;
                }
                if (message.type === "transfer-end") {
                    const progress = document.querySelector("#receiver-progress");
                    progress.append(document.createElement("br"));
                    const downloadAll = document.createElement("button");
                    downloadAll.type = "button";
                    downloadAll.className = "button primary-button";
                    downloadAll.textContent = "Download All";
                    downloadAll.addEventListener("click", () => {
                        progress.querySelectorAll("[data-neardrop-download]")
                            .forEach(link => link.click());
                    });
                    progress.append(downloadAll);
                    return;
                }
            } else if (receiving) {
                const pendingFile = [...receiving.values()].find(file => file.pendingChunk);
                if (!pendingFile) return;
                const pending = pendingFile.pendingChunk;
                if (pendingFile.writable) {
                    await pendingFile.writable.seek(pending.offset);
                    await pendingFile.writable.write(new Uint8Array(event.data));
                } else {
                    pendingFile.parts.push(new Uint8Array(event.data));
                }
                pendingFile.received = (pendingFile.received || 0) + event.data.byteLength;
                pendingFile.pendingChunk = null;
                document.querySelector("#receiver-progress").textContent =
                    `${pendingFile.name}: ${((pendingFile.received / pendingFile.size) * 100).toFixed(1)}%`;
            }
        };
    }

    function signalSocket(role, token) {
        socket = new WebSocket(wsUrl(session.id, role, token));
        socket.onopen = () => {
            if (role === "sender") {
                sendFileManifest();
            }
        };
        socket.onmessage = async event => {
            const message = JSON.parse(event.data);
            if (message.type === "peer-status" && role === "sender" && message.role === "receiver" && message.connected) {
                sendFileManifest();
                const panel = document.querySelector("#transfer-panel");
                if (panel) panel.hidden = false;
            } else if (message.type === "file-manifest" && role === "receiver") {
                renderAvailableFiles(message.payload || []);
            } else if (message.type === "offer") {
                peerConnection = peerConnection || createPeerConnection();
                await peerConnection.setRemoteDescription(message.payload);
                const answer = await peerConnection.createAnswer();
                await peerConnection.setLocalDescription(answer);
                socket.send(JSON.stringify({ type: "answer", payload: answer }));
            } else if (message.type === "answer") {
                await peerConnection?.setRemoteDescription(message.payload);
            } else if (message.type === "ice-candidate") {
                await peerConnection?.addIceCandidate(message.payload);
            } else if (message.type === "transfer-request" && isSender) {
                const sessionResponse = await fetch(`/api/sessions/${encodeURIComponent(session.id)}`);
                if (sessionResponse.ok) {
                    session = await sessionResponse.json();
                }
                const request = document.querySelector("#receiver-request");
                if (request) request.hidden = false;
                document.querySelector("#receiver-request-name").textContent =
                    `${session.receiver_name || "Receiver"} wants to connect`;
                document.querySelector("#connection-status").textContent = "Connection requested";
            } else if (message.type === "transfer-approved" && isSender) {
                peerConnection = createPeerConnection();
                dataChannel = peerConnection.createDataChannel("neardrop-files", {
                    ordered: true,
                });
                dataChannel.onopen = () => sendFiles(dataChannel, window.NearDropSelectedFiles || []);
                configureSenderDataChannel(dataChannel);
                const offer = await peerConnection.createOffer();
                await peerConnection.setLocalDescription(offer);
                socket.send(JSON.stringify({ type: "offer", payload: offer }));
            } else if (message.type === "transfer-approved" && !isSender) {
                const incoming = document.querySelector("#incoming");
                if (incoming) incoming.hidden = false;
                document.querySelector("#receiver-status").textContent = "Sender approved";
                document.querySelector("#receiver-transfer-panel").hidden = false;
            }
        };
        socket.onerror = () => {
            const status = document.querySelector("#connection-status") || document.querySelector("#receiver-status");
            if (status) status.textContent = "Signaling connection failed";
        };
        return socket;
    }

    function sendFileManifest() {
        if (!socket || socket.readyState !== WebSocket.OPEN || !isSender) return;
        const files = (window.NearDropSelectedFiles || []).map(file => ({
            name: file.name,
            size: file.size,
            type: file.type || "application/octet-stream",
        }));
        socket.send(JSON.stringify({ type: "file-manifest", payload: files }));
    }

    function formatBytes(bytes) {
        if (!bytes) return "0 B";
        const units = ["B", "KB", "MB", "GB"];
        const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
        return `${(bytes / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
    }

    function renderAvailableFiles(files) {
        const container = document.querySelector("#available-files");
        if (!container) return;
        container.replaceChildren();
        const total = files.reduce((sum, file) => sum + (file.size || 0), 0);
        const heading = document.createElement("strong");
        heading.textContent = `Available files · ${formatBytes(total)} total`;
        container.append(heading);
        files.forEach(file => {
            const row = document.createElement("div");
            row.className = "incoming-file";
            row.textContent = `${file.name} — ${formatBytes(file.size)} — ${file.type || "File"}`;
            container.append(row);
        });
    }

    function configureSenderDataChannel(channel) {
        channel.onclose = () => {
            const status = document.querySelector("#connection-status");
            if (status) status.textContent = "DataChannel closed";
        };
    }

    document.addEventListener("neardrop-create-session", async () => {
        try {
            await loadIceServers();
            const senderName = document.querySelector("#device-name")?.value.trim() || "Sender";
            const response = await fetch("/api/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sender_name: senderName, ttl_seconds: 600 }),
            });
            if (!response.ok) throw new Error(await response.text());
            const created = await response.json();
            session = created.session;
            roleToken = created.pairing_token;
            document.querySelector("#connection-code").textContent = session.connection_code;
            document.querySelector("#session-expiry").textContent =
                `Expires ${new Date(session.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
            const pairingLink = `${location.origin}/receive?session=${encodeURIComponent(session.id)}&token=${encodeURIComponent(roleToken)}`;
            document.querySelector("#pairing-panel").hidden = false;
            document.querySelector("#pairing-status").textContent = "Waiting for receiver approval";
            document.querySelector("#pairing-link").href = pairingLink;
            document.querySelector("#pairing-qr").src =
                `/api/sessions/${encodeURIComponent(session.id)}/qr?base_url=${encodeURIComponent(location.origin)}`;
            signalSocket("sender", roleToken);
        } catch (error) {
            document.querySelector("#pairing-status").textContent = error.message;
        }
    });

    document.addEventListener("neardrop-join-session", async event => {
        await joinFromCode(event.detail.code);
    });

    async function joinFromCode(code) {
        if (joining || joinedSessionId) return;
        try {
            await loadIceServers();
            const cleanCode = code.trim().toUpperCase();
            const isConnectionCode = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(cleanCode);
            let sessionId = code;
            let token = "";
            if (isConnectionCode) {
                joining = true;
                const receiverName = deviceInput?.value.trim() || "Receiver";
                const response = await fetch("/api/sessions/join-by-code", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ connection_code: cleanCode, receiver_name: receiverName }),
                });
                if (!response.ok) throw new Error("Invalid, expired, or already-used connection code");
                session = await response.json();
                joinedSessionId = session.id;
                roleToken = session.receiver_token;
                document.querySelector("#incoming").hidden = false;
                document.querySelector("#sender-name").textContent = session.sender_name || "Sender";
                signalSocket("receiver", roleToken);
                return;
            }
            try {
                const url = new URL(code, location.origin);
                sessionId = url.searchParams.get("session") || "";
                token = url.searchParams.get("token") || "";
            } catch (_) {}

            if (!token) {
                const separator = code.includes("|") ? "|" : code.includes(" ") ? " " : null;
                if (separator) {
                    const parts = code.split(separator).map(part => part.trim()).filter(Boolean);
                    if (parts.length === 2) {
                        sessionId = parts[0];
                        token = parts[1];
                    }
                }
            }

            if (!token) {
                const url = new URL(location.href);
                sessionId = url.searchParams.get("session") || sessionId;
                token = url.searchParams.get("token") || "";
            }
            if (!sessionId || !token) throw new Error("Pairing link or session code is missing");
            joining = true;

            const receiverName = deviceInput?.value.trim() || "Receiver";
            const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/join`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ pairing_token: token, receiver_name: receiverName }),
            });
            if (!response.ok) throw new Error("Invalid or expired pairing code");
            session = await response.json();
            joinedSessionId = sessionId;
            roleToken = session.receiver_token;
            document.querySelector("#incoming").hidden = false;
            document.querySelector("#sender-name").textContent = session.sender_name || "Sender";
            signalSocket("receiver", roleToken);
        } catch (error) {
            window.alert(error.message);
        } finally {
            joining = false;
        }
    }

    document.querySelector("#accept-transfer")?.addEventListener("click", async () => {
        if (!session) return;
        socket.send(JSON.stringify({ type: "transfer-request", payload: {} }));
        document.querySelector("#receiver-transfer-panel").hidden = false;
        document.querySelector("#receiver-status").textContent = "Waiting for sender approval";
    });

    document.querySelector("#reject-transfer")?.addEventListener("click", async () => {
        if (!session) return;
        await fetch(`/api/sessions/${encodeURIComponent(session.id)}/reject`, { method: "POST" });
        socket.send(JSON.stringify({ type: "transfer-rejected", payload: {} }));
        document.querySelector("#incoming").hidden = true;
    });

    document.querySelector("#sender-approve")?.addEventListener("click", async () => {
        if (!session) return;
        const response = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/approve`, { method: "POST" });
        if (!response.ok) {
            window.alert("Unable to approve transfer");
            return;
        }
        socket.send(JSON.stringify({ type: "transfer-approved", payload: {} }));
        document.querySelector("#receiver-request").hidden = true;
        document.querySelector("#connection-status").textContent = "Approved · Connecting";
    });

    document.querySelector("#sender-reject")?.addEventListener("click", async () => {
        if (!session) return;
        await fetch(`/api/sessions/${encodeURIComponent(session.id)}/reject`, { method: "POST" });
        socket.send(JSON.stringify({ type: "transfer-rejected", payload: {} }));
        document.querySelector("#receiver-request").hidden = true;
        document.querySelector("#connection-status").textContent = "Receiver rejected";
    });

    const url = new URL(location.href);
    if (!isSender && url.searchParams.get("session") && url.searchParams.get("token")) {
        joinFromCode(location.href);
    }
})();
