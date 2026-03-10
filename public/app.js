// ==========================================
// CONFIGURATION & API KEYS
// ==========================================
// Variables will be populated from the UI Modal to avoid hardcoding secrets.

let ANTHROPIC_API_KEY = sessionStorage.getItem("anthropic_key") || "";
let GITHUB_PAT = sessionStorage.getItem("github_pat") || "";
let GITHUB_REPO_OWNER = sessionStorage.getItem("github_owner") || "LukasPresti";
let GITHUB_REPO_NAME = sessionStorage.getItem("github_repo") || "is322midterm-1";
// The specific folder where the generated websites will be pushed. 
const GITHUB_TARGET_FOLDER = "projects";


// ==========================================
// UI ELEMENTS
// ==========================================
const recordBtn = document.getElementById("record-btn");
const stopBtn = document.getElementById("stop-btn");
const statusLog = document.getElementById("status-log");
const recordingPulse = document.getElementById("recording-pulse");
const successLinkContainer = document.getElementById("success-link-container");

// Modal Elements
const configModal = document.getElementById("config-modal");
const saveConfigBtn = document.getElementById("save-config-btn");

let mediaRecorder;
let audioChunks = [];
let currentEditSha = null;
let currentEditFilename = null;
let currentEditContent = null;

// ==========================================
// APP INITIALIZATION & CONFIGURATION
// ==========================================
// Ensure this script only runs if we are on the builder page
if (configModal) {
    window.addEventListener('DOMContentLoaded', async () => {
        // Pre-fill modal with session storage
        if (ANTHROPIC_API_KEY) document.getElementById('anthropic-key').value = ANTHROPIC_API_KEY;
        if (GITHUB_PAT) document.getElementById('github-pat').value = GITHUB_PAT;
        if (GITHUB_REPO_OWNER) document.getElementById('github-owner').value = GITHUB_REPO_OWNER;
        if (GITHUB_REPO_NAME) document.getElementById('github-repo').value = GITHUB_REPO_NAME;

        // Check if we are in "Edit Mode"
        const urlParams = new URLSearchParams(window.location.search);
        const editFile = urlParams.get('edit');

        if (editFile) {
            currentEditFilename = editFile;
            document.querySelector('.builder-header h1').innerHTML = `Updating: <span class="highlight">${editFile}</span>`;
            document.querySelector('.builder-header p').textContent = "Describe how the AI should modify this existing website.";

            // If we have API keys already, try to fetch the file immediately
            if (ANTHROPIC_API_KEY && GITHUB_PAT) {
                await loadExistingFile();
            } else {
                configModal.classList.add('active');
            }
        } else {
            if (!ANTHROPIC_API_KEY || !GITHUB_PAT) {
                configModal.classList.add('active');
            } else {
                logStatus("System ready. Waiting for instructions...");
            }
        }
    });

    saveConfigBtn.addEventListener('click', async () => {
        ANTHROPIC_API_KEY = document.getElementById('anthropic-key').value.trim();
        GITHUB_PAT = document.getElementById('github-pat').value.trim();
        GITHUB_REPO_OWNER = document.getElementById('github-owner').value.trim();
        GITHUB_REPO_NAME = document.getElementById('github-repo').value.trim();

        if (!ANTHROPIC_API_KEY || !GITHUB_PAT || !GITHUB_REPO_OWNER || !GITHUB_REPO_NAME) {
            alert("Please fill in all configuration fields to proceed.");
            return;
        }

        // Save to session 
        sessionStorage.setItem("anthropic_key", ANTHROPIC_API_KEY);
        sessionStorage.setItem("github_pat", GITHUB_PAT);
        sessionStorage.setItem("github_owner", GITHUB_REPO_OWNER);
        sessionStorage.setItem("github_repo", GITHUB_REPO_NAME);

        configModal.classList.remove('active');

        if (currentEditFilename) {
            await loadExistingFile();
        } else {
            logStatus("System ready. Waiting for instructions...");
        }
    });
}


// ==========================================
// UTILITY: FETCH EXISTING FILE
// ==========================================
async function loadExistingFile() {
    logStatus(`Fetching existing project: ${currentEditFilename}...`);
    try {
        const path = `${GITHUB_TARGET_FOLDER}/${currentEditFilename}`;
        const apiUrl = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/contents/${path}`;

        const response = await fetch(apiUrl, {
            headers: {
                "Authorization": `token ${GITHUB_PAT}`,
                "Accept": "application/vnd.github.v3+json"
            }
        });

        if (!response.ok) throw new Error("Failed to fetch existing file from GitHub.");

        const data = await response.json();
        currentEditSha = data.sha; // Save SHA needed for updating

        // Decode base64 content
        currentEditContent = decodeURIComponent(escape(atob(data.content)));

        // Render to preview
        const previewFrame = document.getElementById("preview-frame");
        previewFrame.srcdoc = currentEditContent;

        logStatus(`File loaded successfully. Awaiting modification instructions.`);

    } catch (err) {
        logStatus(`Error: ${err.message}`);
    }
}

// ==========================================
// UTILITY: LOGGING
// ==========================================
function logStatus(message) {
    if (!statusLog) return;
    const timestamp = new Date().toLocaleTimeString();
    statusLog.value += `[${timestamp}] ${message}\n`;
    statusLog.scrollTop = statusLog.scrollHeight;
    console.log(`[${timestamp}] ${message}`);
}


// ==========================================
// PIPELINE 1: AUDIO CAPTURE
// ==========================================
async function initAudioCapture() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);

        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) {
                audioChunks.push(event.data);
            }
        };

        mediaRecorder.onstop = async () => {
            const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
            audioChunks = []; // Clear chunks
            recordingPulse.style.display = "none";
            successLinkContainer.style.display = "none";

            logStatus("Recording received. Engaging AI Architect...");
            await processAudioPipeline(audioBlob);
        };

    } catch (err) {
        logStatus(`Error: Microphone access denied. ${err.message}`);
    }
}

if (recordBtn) {
    recordBtn.addEventListener("click", async () => {
        if (!mediaRecorder) await initAudioCapture();

        if (mediaRecorder && mediaRecorder.state === "inactive") {
            mediaRecorder.start();
            recordBtn.disabled = true;
            stopBtn.disabled = false;
            recordingPulse.style.display = "flex";
            logStatus("Listening to your instructions...");
        }
    });
}

if (stopBtn) {
    stopBtn.addEventListener("click", () => {
        if (mediaRecorder && mediaRecorder.state === "recording") {
            mediaRecorder.stop();
            recordBtn.disabled = false;
            stopBtn.disabled = true;
        }
    });
}

// ==========================================
// MAIN PROCESSING PIPELINE
// ==========================================
async function processAudioPipeline(audioBlob) {
    try {
        // 1. Transcription 
        logStatus("Step 1: Transcribing instructions via Whisper...");
        const transcript = await transcribeAudio(audioBlob);
        logStatus(`Instructions heard: "${transcript}"`);

        // 2. Backend MCP Agent Orchestration
        logStatus("Step 2: Engaging Next.js MCP Agent...");
        const reply = await callBuilderAPI(transcript);
        
        logStatus("Agent finished! Processing results...");

        // Try to extract the live URL from the agent's response
        const urlMatch = reply.match(/https:\/\/[^\s)\\]+/);
        const pagesUrl = urlMatch ? urlMatch[0] : null;

        let linkHtml = "";
        if (pagesUrl) {
            linkHtml = `
            <a href="${pagesUrl}" target="_blank" class="btn primary-btn mt-4">
                Open Live Website
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="margin-left:5px"><path d="M10 6H6C4.89543 6 4 6.89543 4 8V18C4 19.1046 4.89543 20 6 20H16C17.1046 20 18 19.1046 18 18V14M14 4H20M20 4V10M20 4L10 14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </a>
            <p style="font-size:0.8rem; margin-top:10px; color:var(--text-muted);">(Note: It may take 30-60 seconds for GitHub to deploy the URL)</p>
            `;
            logStatus(`Done! Live URL: ${pagesUrl}`);
        } else {
            logStatus("Agent finished, but no URL was found in the response.");
        }

        successLinkContainer.innerHTML = `
            <h3>✅ Deployment Complete</h3>
            <p style="white-space: pre-wrap; font-size: 0.95rem; margin-top: 1rem; color: #ccc;">${reply}</p>
            ${linkHtml}
        `;
        successLinkContainer.style.display = "block";

        if (currentEditFilename) {
            // Update the iframe to point to the live page if editing
            const previewFrame = document.getElementById("preview-frame");
            if (pagesUrl) previewFrame.src = pagesUrl;
        }

    } catch (error) {
        logStatus(`Build Failed: ${error.message}`);
    }
}


// ==========================================
// PIPELINE 2: TRANSCRIPTION (OpenAI Whisper)
// ==========================================
async function transcribeAudio(audioBlob) {
    const formData = new FormData();
    formData.append("file", audioBlob, "recording.webm");
    formData.append("model", "whisper-1");

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${OPENAI_API_KEY}` },
        body: formData
    });

    if (!response.ok) throw new Error(`Whisper API Error: ${response.statusText}`);
    const data = await response.json();
    return data.text;
}


// ==========================================
// PIPELINE 3: NEXT.JS MCP AGENT
// ==========================================
async function callBuilderAPI(transcriptText) {
    // Generate filename if we aren't editing one
    let filename = currentEditFilename;
    if (!filename) {
        const timestampId = Math.floor(Date.now() / 1000);
        filename = `project-${timestampId}.html`;
    }

    const payload = {
        transcript: transcriptText,
        editFilename: filename,
        editContent: currentEditContent,
        anthropicKey: ANTHROPIC_API_KEY, // Pass the Anthropic key to the backend
        authConfig: {
            pat: GITHUB_PAT,
            owner: GITHUB_REPO_OWNER,
            repo: GITHUB_REPO_NAME
        }
    };

    const response = await fetch("/api/builder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error ? errorData.error.message : response.statusText);
    }

    const data = await response.json();
    return data.reply;
}
