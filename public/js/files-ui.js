const fileInput = document.querySelector("#file-input");
const dropZone = document.querySelector("#drop-zone");
const fileList = document.querySelector("#file-list");
const fileToolbar = document.querySelector("#file-toolbar");
const fileSummary = document.querySelector("#file-summary");
const clearFilesButton = document.querySelector("#clear-files");
const continueButton = document.querySelector("#continue-send");

const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024;
let selectedFiles = [];

window.NearDropSelectedFiles = selectedFiles;

function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes === 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function fileType(file) {
    if (file.type) return file.type;
    const dot = file.name.lastIndexOf(".");
    return dot >= 0 ? file.name.slice(dot + 1).toUpperCase() : "File";
}

function renderFiles() {
    if (!fileList) return;

    fileList.replaceChildren();
    selectedFiles.forEach((file, index) => {
        const item = document.createElement("div");
        item.className = "file-row";

        const preview = document.createElement("div");
        preview.className = "file-preview";

        if (file.type.startsWith("image/") && URL.createObjectURL) {
            const image = document.createElement("img");
            image.src = URL.createObjectURL(file);
            image.alt = "";
            image.onload = () => URL.revokeObjectURL(image.src);
            preview.append(image);
        } else {
            preview.textContent = fileType(file).slice(0, 4);
        }

        const details = document.createElement("div");
        details.className = "file-details";
        const name = document.createElement("strong");
        name.textContent = file.name;
        const meta = document.createElement("small");
        meta.textContent = `${formatBytes(file.size)} · ${fileType(file)}`;
        details.append(name, meta);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-file";
        remove.textContent = "Remove";
        remove.addEventListener("click", () => {
            selectedFiles.splice(index, 1);
            renderFiles();
        });

        item.append(preview, details, remove);
        fileList.append(item);
    });

    const totalSize = selectedFiles.reduce((total, file) => total + file.size, 0);
    fileToolbar.hidden = selectedFiles.length === 0;
    fileSummary.textContent = `${selectedFiles.length} file${selectedFiles.length === 1 ? "" : "s"} · ${formatBytes(totalSize)}`;
    continueButton.disabled = selectedFiles.length === 0;
    window.NearDropSelectedFiles = selectedFiles;
    document.dispatchEvent(new CustomEvent("neardrop-files-changed", { detail: { files: selectedFiles } }));
}

function addFiles(files) {
    const rejected = [];
    for (const file of Array.from(files)) {
        if (file.size > MAX_FILE_SIZE) {
            rejected.push(file.name);
        } else {
            selectedFiles.push(file);
        }
    }
    if (rejected.length) {
        window.alert(`Skipped files larger than 5 GB:\n${rejected.join("\n")}`);
    }
    renderFiles();
}

if (dropZone) {
    dropZone.addEventListener("click", () => fileInput.click());
    dropZone.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            fileInput.click();
        }
    });
    dropZone.addEventListener("dragover", (event) => {
        event.preventDefault();
        dropZone.classList.add("dragging");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragging"));
    dropZone.addEventListener("drop", (event) => {
        event.preventDefault();
        dropZone.classList.remove("dragging");
        addFiles(event.dataTransfer.files);
    });
    fileInput.addEventListener("change", () => addFiles(fileInput.files));
}

clearFilesButton?.addEventListener("click", () => {
    selectedFiles = [];
    if (fileInput) fileInput.value = "";
    renderFiles();
});

continueButton?.addEventListener("click", () => {
    document.dispatchEvent(new CustomEvent("neardrop-create-session"));
});

const joinButton = document.querySelector("#join-session");
joinButton?.addEventListener("click", () => {
    const code = document.querySelector("#session-code").value.trim();
    if (!code) {
        window.alert("Enter a pairing link or session code.");
        return;
    }
    document.dispatchEvent(new CustomEvent("neardrop-join-session", { detail: { code: code } }));
});
