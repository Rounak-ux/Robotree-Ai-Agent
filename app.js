/* ============================================================
   Robotree AI Agent — app.js
   ============================================================ */

const GROQ_API_KEY     = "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";
const VOICERSS_API_KEY = "a757acccffe5471fbb5a59a2f06ed829";
const GROQ_CHAT_URL    = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_WHISPER_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_MODEL       = "llama-3.1-8b-instant";
const GROQ_VISION      = "meta-llama/llama-4-scout-17b-16e-instruct";

const ROBOTREE_ANSWER = `Robotree Robotics LLP is a leading skill development organization bridging academia and industry through hands-on training in Robotics, IoT, and AI technologies.

Core Services: Practical project-based courses and workshops in robotics, AI, and IoT. School lab setups. Robotics store with hardware components, microcontrollers like Raspberry Pi and Arduino.

Address: Unit No. 404, 3rd Floor, Plot No. 33, Asansol Sentrum, Senraleigh Road, Shristinagar, Phase 1B, Kanyapur, Asansol, West Bengal 713305, near HLG Hospital.

Hours: Monday to Saturday, 9 AM to 6 PM. Closed on Sundays.`;

// ── DOM ────────────────────────────────────────────────────
const micBtn          = document.getElementById("micBtn");
const micIcon         = document.getElementById("micIcon");
const stopIcon        = document.getElementById("stopIcon");
const micLabel        = document.getElementById("micLabel");
const clearBtn        = document.getElementById("clearBtn");
const cameraBtn       = document.getElementById("cameraBtn");
const imageUpload     = document.getElementById("imageUpload");
const calcBtn         = document.getElementById("calcBtn");
const chatHistory     = document.getElementById("chatHistory");
const assistantSub    = document.getElementById("assistantSubtitle");
const avatarRing      = document.getElementById("avatarRing");
const soundBars       = document.getElementById("soundBars");
const loadingOverlay  = document.getElementById("loadingOverlay");
const loadingText     = document.getElementById("loadingText");
const textInput       = document.getElementById("textInput");
const sendBtn         = document.getElementById("sendBtn");
const connStatus      = document.getElementById("connectionStatus");
const imgPreviewRow   = document.getElementById("imgPreviewRow");
const imgPreviewThumb = document.getElementById("imgPreviewThumb");
const removeImgBtn    = document.getElementById("removeImgBtn");
const cameraModal     = document.getElementById("cameraModal");
const cameraClose     = document.getElementById("cameraClose");
const cameraVideo     = document.getElementById("cameraVideo");
const cameraCanvas    = document.getElementById("cameraCanvas");
const snapBtn         = document.getElementById("snapBtn");
const analyzeModal    = document.getElementById("analyzeModal");
const analyzeClose    = document.getElementById("analyzeClose");
const analyzePreview  = document.getElementById("analyzePreview");
const analyzeQuestion = document.getElementById("analyzeQuestion");
const analyzeSubmit   = document.getElementById("analyzeSubmit");
const floatCalc       = document.getElementById("floatCalc");
const fcHandle        = document.getElementById("fcHandle");
const fcClose         = document.getElementById("fcClose");
const calcResult      = document.getElementById("calcResult");
const calcExpEl       = document.getElementById("calcExpression");

// ── State ──────────────────────────────────────────────────
let micStream      = null;
let mediaRecorder  = null;
let audioChunks    = [];
let isRecording    = false;
let autoStopTimer  = null;
let chatMessages   = [];
let currentAudio   = null;
let isSpeaking     = false;
let pendingB64     = null;
let pendingMime    = null;
let cameraStream   = null;

// Calculator
let cVal = "0", pVal = "", op = null, doReset = false;
const OPS = {"+":"+","-":"−","*":"×","/":"÷"};

/* ============================================================
   MIC  — simplest possible: click ON → 5s → auto OFF
   ============================================================ */
micBtn.addEventListener("click", async () => {

  // If AI is speaking, stop it
  if (isSpeaking) { stopSpeaking(); return; }

  // If already recording → manual stop
  if (isRecording) {
    clearTimeout(autoStopTimer);
    finishRecording();
    return;
  }

  // ── Start recording ────────────────────────────────────
  try {
    // Get mic permission once; reuse stream forever
    if (!micStream) {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }

    audioChunks = [];
    mediaRecorder = new MediaRecorder(micStream);

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      // Reset UI
      micBtn.classList.remove("recording");
      micIcon.style.display  = "block";
      stopIcon.style.display = "none";
      soundBars.classList.remove("active");
      micLabel.textContent = "Tap to speak";
      assistantSub.textContent = "Processing your voice…";
      textInput.value = "";

      if (audioChunks.length === 0) {
        assistantSub.textContent = "Click the mic button and start talking";
        setStatus("Ready", "#27AE60");
        return;
      }

      // Send to Whisper
      const blob = new Blob(audioChunks, { type: "audio/webm" });
      await transcribe(blob);
    };

    mediaRecorder.start();
    isRecording = true;

    // UI → recording
    micBtn.classList.add("recording");
    micIcon.style.display  = "none";
    stopIcon.style.display = "block";
    soundBars.classList.add("active");
    setStatus("Listening…", "#E74C3C");

    // Countdown 5 → 0
    let secs = 5;
    assistantSub.textContent = `🔴 Recording… stops in ${secs}s`;
    const tick = setInterval(() => {
      secs--;
      if (secs > 0 && isRecording) {
        assistantSub.textContent = `🔴 Recording… stops in ${secs}s`;
      } else {
        clearInterval(tick);
      }
    }, 1000);

    // Auto-stop at 5 seconds
    autoStopTimer = setTimeout(() => {
      clearInterval(tick);
      finishRecording();
    }, 5000);

  } catch (err) {
    addBubble("assistant", "⚠️ Microphone error: " + err.message + ". Please allow mic access and refresh.");
    setStatus("Error", "#E74C3C");
  }
});

function finishRecording() {
  if (!isRecording) return;
  isRecording = false;
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    mediaRecorder.stop(); // triggers onstop
  }
}

/* ============================================================
   GROQ WHISPER — voice → text
   ============================================================ */
async function transcribe(blob) {
  showLoading("Transcribing…");
  setStatus("Transcribing", "#8E44AD");
  try {
    const fd = new FormData();
    fd.append("file", blob, "voice.webm");
    fd.append("model", "whisper-large-v3-turbo");
    fd.append("response_format", "json");

    const r = await fetch(GROQ_WHISPER_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
      body: fd
    });

    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || "Whisper error");

    const text = (d.text || "").trim();
    hideLoading();

    if (!text) {
      assistantSub.textContent = "Didn't catch that — try again.";
      setStatus("Ready", "#27AE60");
      return;
    }

    assistantSub.textContent = "Click the mic button and start talking";
    await handleInput(text);

  } catch (err) {
    hideLoading();
    addBubble("assistant", "⚠️ " + err.message);
    setStatus("Ready", "#27AE60");
  }
}

/* ============================================================
   TEXT INPUT
   ============================================================ */
sendBtn.addEventListener("click", doSend);
textInput.addEventListener("keydown", e => { if (e.key === "Enter") doSend(); });

function doSend() {
  const v = textInput.value.trim();
  if (!v && !pendingB64) return;
  if (pendingB64) {
    handleImageQ(pendingB64, pendingMime, v || "What is in this image? Describe everything in detail.");
    clearPreview();
    textInput.value = "";
  } else {
    handleInput(v);
    textInput.value = "";
  }
}

/* ============================================================
   HANDLE INPUT — routing
   ============================================================ */
async function handleInput(text) {
  if (!text) return;
  stopSpeaking();
  addBubble("user", text);
  const low = text.toLowerCase();

  if (low.includes("open calculator") || low.includes("show calculator") || low === "calculator") {
    openCalc();
    reply("Calculator is now open! You can drag it anywhere on screen."); return;
  }
  if (low.includes("close calculator") || low.includes("hide calculator")) {
    closeCalc(); reply("Calculator closed!"); return;
  }
  if (low.includes("open camera") || low.includes("take photo") || low.includes("take picture")) {
    openCamera(); reply("Camera is open! Click Capture to take a photo."); return;
  }
  if (low.includes("robotree robotics") || low.includes("tell me about robotree") ||
      low.includes("what is robotree") || low.includes("about robotree")) {
    addBubble("assistant", ROBOTREE_ANSWER);
    speak("Robotree Robotics LLP is a leading skill development organization in Asansol, West Bengal, offering hands-on training in Robotics, IoT, and AI."); return;
  }

  await askGroq(text);
}

function reply(text) { addBubble("assistant", text); speak(text); }

/* ============================================================
   GROQ CHAT
   ============================================================ */
async function askGroq(msg) {
  showLoading("Thinking…"); setStatus("Thinking", "#8E44AD");
  chatMessages.push({ role: "user", content: msg });
  try {
    const res = await fetch(GROQ_CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: "You are Robotree AI Agent, a helpful assistant by Robotree Robotics LLP. Respond in plain conversational text only, no markdown or symbols, as responses are spoken aloud." },
          ...chatMessages
        ],
        temperature: 0.7, max_tokens: 512
      })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error?.message || "Groq error");
    const ans = d.choices[0].message.content.trim();
    chatMessages.push({ role: "assistant", content: ans });
    hideLoading(); addBubble("assistant", ans); speak(ans); setStatus("Ready", "#27AE60");
  } catch (err) {
    hideLoading(); addBubble("assistant", "⚠️ " + err.message);
    setStatus("Error", "#E74C3C"); setTimeout(() => setStatus("Ready", "#27AE60"), 3000);
  }
}

/* ============================================================
   IMAGE ANALYSIS
   ============================================================ */
imageUpload.addEventListener("change", e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = "";
  const reader = new FileReader();
  reader.onload = ev => {
    const url = ev.target.result;
    pendingB64  = url.split(",")[1];
    pendingMime = f.type || "image/jpeg";
    imgPreviewThumb.src = url; imgPreviewRow.style.display = "flex";
    openAnalyze(url, pendingB64, pendingMime);
  };
  reader.readAsDataURL(f);
});

removeImgBtn.addEventListener("click", clearPreview);
function clearPreview() { pendingB64=null; pendingMime=null; imgPreviewRow.style.display="none"; imgPreviewThumb.src=""; }

function openAnalyze(url, b64, mime) {
  analyzePreview.src = url;
  analyzePreview.dataset.b64  = b64;
  analyzePreview.dataset.mime = mime;
  analyzeQuestion.value = "";
  analyzeModal.style.display = "flex";
}
analyzeClose.addEventListener("click", () => analyzeModal.style.display = "none");
analyzeModal.addEventListener("click", e => { if (e.target === analyzeModal) analyzeModal.style.display = "none"; });
analyzeSubmit.addEventListener("click", () => {
  const b64  = analyzePreview.dataset.b64;
  const mime = analyzePreview.dataset.mime;
  const q    = analyzeQuestion.value.trim() || "Analyze this image in full detail. What is it? History, creator, facts.";
  analyzeModal.style.display = "none";
  handleImageQ(b64, mime, q);
});

async function handleImageQ(b64, mime, q) {
  stopSpeaking();
  const wrap = document.createElement("div"); wrap.className = "chat-bubble user";
  const lbl = document.createElement("div"); lbl.className = "bubble-label"; lbl.textContent = "You";
  const img = document.createElement("img"); img.className = "bubble-img"; img.src = `data:${mime};base64,${b64}`;
  const txt = document.createElement("div"); txt.textContent = q;
  wrap.appendChild(lbl); wrap.appendChild(img); wrap.appendChild(txt);
  chatHistory.appendChild(wrap); chatHistory.scrollTop = chatHistory.scrollHeight;

  showLoading("Analyzing image…"); setStatus("Analyzing", "#8E44AD");
  try {
    const res = await fetch(GROQ_CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: GROQ_VISION,
        messages: [{ role: "user", content: [
          { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } },
          { type: "text", text: q }
        ]}],
        max_tokens: 1024, temperature: 0.5
      })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error?.message || "Vision error");
    const ans = d.choices[0].message.content.trim();
    chatMessages.push({ role: "assistant", content: ans });
    hideLoading(); addBubble("assistant", ans);
    speak(ans.length > 400 ? ans.slice(0, 400) + "…" : ans);
    setStatus("Ready", "#27AE60");
  } catch (err) {
    hideLoading(); addBubble("assistant", "⚠️ " + err.message);
    setStatus("Error", "#E74C3C"); setTimeout(() => setStatus("Ready", "#27AE60"), 3000);
  }
}

/* ============================================================
   CAMERA
   ============================================================ */
cameraBtn.addEventListener("click", openCamera);
cameraClose.addEventListener("click", closeCamera);
cameraModal.addEventListener("click", e => { if (e.target === cameraModal) closeCamera(); });

async function openCamera() {
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    cameraVideo.srcObject = cameraStream;
    cameraModal.style.display = "flex";
  } catch { addBubble("assistant", "⚠️ Camera access denied. Please allow camera permission."); }
}
function closeCamera() {
  if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
  cameraVideo.srcObject = null; cameraModal.style.display = "none";
}
snapBtn.addEventListener("click", () => {
  if (!cameraStream) return;
  cameraCanvas.width  = cameraVideo.videoWidth;
  cameraCanvas.height = cameraVideo.videoHeight;
  cameraCanvas.getContext("2d").drawImage(cameraVideo, 0, 0);
  const url = cameraCanvas.toDataURL("image/png");
  // Download
  const a = document.createElement("a"); a.download = `photo_${Date.now()}.png`; a.href = url; a.click();
  // Analyze
  const b64 = url.split(",")[1];
  closeCamera();
  openAnalyze(url, b64, "image/png");
  addBubble("assistant", "📸 Photo downloaded! Now you can ask me anything about it.");
});

/* ============================================================
   CLEAR
   ============================================================ */
clearBtn.addEventListener("click", () => {
  chatHistory.innerHTML = `<div class="welcome-card"><span class="welcome-emoji">👋</span><p>Hello! I'm <strong>Robotree AI Agent</strong>. Ask me anything — type, speak, or upload an image. Say <strong>"open calculator"</strong> to launch the calculator.</p></div>`;
  chatMessages = []; clearPreview(); setStatus("Ready", "#27AE60");
});

/* ============================================================
   VOICERSS TTS
   ============================================================ */
function speak(text) {
  if (!text) return; stopSpeaking();
  const p = new URLSearchParams({ key: VOICERSS_API_KEY, src: text, hl: "en-us", r: "0", c: "mp3", f: "44khz_16bit_stereo", ssml: "false", b64: "false" });
  currentAudio = new Audio(`https://api.voicerss.org/?${p}`);
  currentAudio.onplay  = () => { isSpeaking=true; avatarRing.classList.add("speaking"); soundBars.classList.add("active"); assistantSub.textContent="Speaking…"; setStatus("Speaking","#8E44AD"); };
  currentAudio.onended = () => { isSpeaking=false; avatarRing.classList.remove("speaking"); soundBars.classList.remove("active"); assistantSub.textContent="Click the mic button and start talking"; setStatus("Ready","#27AE60"); };
  currentAudio.onerror = () => { isSpeaking=false; avatarRing.classList.remove("speaking"); soundBars.classList.remove("active"); setStatus("Ready","#27AE60"); };
  currentAudio.play().catch(()=>{});
}
function stopSpeaking() {
  if (currentAudio) { currentAudio.pause(); currentAudio.src=""; currentAudio=null; }
  isSpeaking=false; avatarRing.classList.remove("speaking"); soundBars.classList.remove("active");
}

/* ============================================================
   UI HELPERS
   ============================================================ */
function addBubble(role, text) {
  const d = document.createElement("div"); d.className = `chat-bubble ${role}`;
  const l = document.createElement("div"); l.className = "bubble-label"; l.textContent = role==="user"?"You":"Robotree AI";
  const c = document.createElement("div"); c.textContent = text;
  d.appendChild(l); d.appendChild(c); chatHistory.appendChild(d);
  chatHistory.scrollTop = chatHistory.scrollHeight;
}
function showLoading(m) { loadingText.textContent=m; loadingOverlay.style.display="flex"; }
function hideLoading()  { loadingOverlay.style.display="none"; }
function setStatus(t, c) {
  const dot=connStatus.querySelector(".status-dot"), sp=connStatus.querySelector(".status-text");
  sp.textContent=t; dot.style.background=c; sp.style.color=c;
  connStatus.style.borderColor=c+"44"; connStatus.style.background=c+"14";
}

/* ============================================================
   FLOATING DRAGGABLE CALCULATOR
   ============================================================ */
calcBtn.addEventListener("click", () => floatCalc.style.display = floatCalc.style.display==="none" ? "block" : "none");
fcClose.addEventListener("click", () => floatCalc.style.display = "none");

function openCalc()  { floatCalc.style.display = "block"; }
function closeCalc() { floatCalc.style.display = "none"; }

let drag=false, ox=0, oy=0;
fcHandle.addEventListener("mousedown", e => { drag=true; const r=floatCalc.getBoundingClientRect(); ox=e.clientX-r.left; oy=e.clientY-r.top; e.preventDefault(); });
document.addEventListener("mousemove", e => { if(!drag) return; let x=e.clientX-ox, y=e.clientY-oy; x=Math.max(0,Math.min(x,innerWidth-floatCalc.offsetWidth)); y=Math.max(0,Math.min(y,innerHeight-floatCalc.offsetHeight)); floatCalc.style.left=x+"px"; floatCalc.style.top=y+"px"; floatCalc.style.right="auto"; floatCalc.style.bottom="auto"; });
document.addEventListener("mouseup", () => drag=false);
fcHandle.addEventListener("touchstart", e => { drag=true; const t=e.touches[0],r=floatCalc.getBoundingClientRect(); ox=t.clientX-r.left; oy=t.clientY-r.top; },{passive:true});
document.addEventListener("touchmove", e => { if(!drag) return; const t=e.touches[0]; let x=t.clientX-ox,y=t.clientY-oy; x=Math.max(0,Math.min(x,innerWidth-floatCalc.offsetWidth)); y=Math.max(0,Math.min(y,innerHeight-floatCalc.offsetHeight)); floatCalc.style.left=x+"px"; floatCalc.style.top=y+"px"; floatCalc.style.right="auto"; floatCalc.style.bottom="auto"; },{passive:true});
document.addEventListener("touchend", () => drag=false);

/* ============================================================
   CALCULATOR LOGIC
   ============================================================ */
function showCalc() { calcResult.style.fontSize=cVal.length>9?"1.5rem":cVal.length>6?"2rem":"2.2rem"; calcResult.textContent=cVal; }
function digit(d)   { if(doReset){cVal=d==="."?"0.":d;doReset=false;}else{if(d==="."&&cVal.includes("."))return;if(cVal==="0"&&d!==".")cVal=d;else{if(cVal.length>=15)return;cVal+=d;}}showCalc(); }
function operator(o){ if(op&&!doReset)equals();pVal=cVal;op=o;doReset=true;calcExpEl.textContent=`${pVal} ${OPS[o]||o}`; }
function equals()   { if(!op||!pVal)return;let a=parseFloat(pVal),b=parseFloat(cVal),r;if(op==="+")r=a+b;else if(op==="-")r=a-b;else if(op==="*")r=a*b;else if(op==="/"){if(b===0){cVal="Error";showCalc();op=null;pVal="";return;}r=a/b;}r=parseFloat(r.toPrecision(12));calcExpEl.textContent=`${pVal} ${OPS[op]||op} ${cVal} =`;cVal=String(r);op=null;pVal="";doReset=true;showCalc(); }
function clearCalc(){ cVal="0";pVal="";op=null;doReset=false;calcExpEl.textContent="";showCalc(); }
function signCalc() { if(cVal==="0"||cVal==="Error")return;cVal=cVal.startsWith("-")?cVal.slice(1):"-"+cVal;showCalc(); }
function pctCalc()  { cVal=String(parseFloat((parseFloat(cVal)/100).toPrecision(12)));showCalc(); }

document.querySelectorAll(".fc-btn").forEach(b => b.addEventListener("click", () => {
  const v=b.dataset.value, a=b.dataset.action;
  if(v!==undefined){if(["+","-","*","/"].includes(v))operator(v);else if(v==="%")pctCalc();else digit(v);}
  else if(a){if(a==="clear")clearCalc();else if(a==="sign")signCalc();else if(a==="equals")equals();}
}));
document.addEventListener("keydown", e => {
  if(floatCalc.style.display==="none")return;
  if(document.activeElement===textInput||document.activeElement===analyzeQuestion)return;
  if(e.key>="0"&&e.key<="9")digit(e.key);
  else if(e.key===".")digit(".");
  else if(e.key==="+")operator("+");
  else if(e.key==="-")operator("-");
  else if(e.key==="*")operator("*");
  else if(e.key==="/"){e.preventDefault();operator("/");}
  else if(e.key==="Enter"||e.key==="=")equals();
  else if(e.key==="Backspace"){cVal=cVal.length>1?cVal.slice(0,-1):"0";showCalc();}
  else if(e.key==="Escape")clearCalc();
});

/* ============================================================
   INIT
   ============================================================ */
showCalc();
setStatus("Ready", "#27AE60");
assistantSub.textContent = "Click the mic button and start talking";
