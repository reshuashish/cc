/**
 * Sahayak (सहायक) — Frontend Application
 * State Machine: IDLE → LISTENING → PROCESSING → SPEAKING → IDLE
 */

// ─── Constants ────────────────────────────────────────────────────────────
const STATES = { IDLE: 'idle', LISTENING: 'listening', PROCESSING: 'processing', SPEAKING: 'speaking' };

const STATE_LABELS = {
  idle:       "Say 'Sahayak' to begin  /  बोलें 'सहायक' शुरू करने के लिए",
  listening:  'Listening...  /  सुन रही हूँ...',
  processing: 'Processing...  /  सोच रही हूँ...',
  speaking:   'Speaking...  /  बोल रही हूँ...',
};

// Client-side safety pre-check (short list — full list on server)
const CLIENT_BLOCKLIST = [
  'fuck', 'shit', 'bitch', 'asshole', 'cock', 'dick', 'pussy', 'cunt',
  'rape', 'porn', 'naked', 'sex',
  'madarchod', 'bhenchod', 'chutiya', 'gaandu', 'randi',
  'मादरचोद', 'भेनचोद', 'चुतिया', 'गांडू', 'रंडी',
];

// Offline keyword map
const OFFLINE_KEYWORDS = {
  admissions:   ['admission', 'admissions', 'दाखिला', 'daakhila', 'enrol', 'enroll'],
  fees:         ['fee', 'fees', 'फीस', 'fees', 'payment', 'paisa', 'पैसा'],
  timing:       ['timing', 'time', 'timings', 'समय', 'samay', 'hours', 'schedule', 'when'],
  transport:    ['bus', 'transport', 'बस', 'vehicle', 'van', 'route'],
  exams:        ['exam', 'exams', 'test', 'परीक्षा', 'pariksha', 'examination'],
  holidays:     ['holiday', 'holidays', 'छुट्टी', 'chutti', 'vacation', 'break'],
  principal:    ['principal', 'प्रिंसिपल', 'head', 'headmaster', 'headmistress', 'director'],
  results:      ['result', 'results', 'रिजल्ट', 'rijalt', 'marks', 'grade', 'score'],
  uniform:      ['uniform', 'यूनिफॉर्म', 'dress', 'clothes', 'kit'],
  library:      ['library', 'पुस्तकालय', 'pustakaalay', 'book', 'books', 'reading'],
};

const MAX_EXCHANGES = 5;
const SILENCE_THRESHOLD_RMS = 0.012;
const SILENCE_DURATION_MS = 2500;
const MAX_RECORDING_MS = 30000;
const API_FAIL_THRESHOLD = 3;

// ─── State ────────────────────────────────────────────────────────────────
let currentState = STATES.IDLE;
let exchangeCount = 0;
let lastThreeTranscripts = [];
let conversationHistory = [];
let apiFailCount = 0;
let isOffline = false;
let didSessionId = null;
let peerConnection = null;
let mediaRecorder = null;
let audioStream = null;
let audioContext = null;
let analyserNode = null;
let silenceTimer = null;
let recordingTimer = null;
let audioChunks = [];
let porcupineInstance = null;
let porcupineActive = false;
let picovoiceAccessKey = '';
let lastDetectedLanguage = 'en';

// ─── DOM References ───────────────────────────────────────────────────────
const avatarRing      = document.getElementById('avatarRing');
const avatarVideo     = document.getElementById('avatarVideo');
const avatarFallback  = document.getElementById('avatarFallback');
const stateLabel      = document.getElementById('stateLabel');
const stateLabelText  = document.getElementById('stateLabelText');
const subtitleText    = document.getElementById('subtitleText');
const subtitleBar     = document.getElementById('subtitleBar');
const micIndicator    = document.getElementById('micIndicator');
const offlineBadge    = document.getElementById('offlineBadge');
const statusDot       = document.getElementById('statusDot');
const schoolNameEl    = document.getElementById('schoolName');

// ─── Initialization ───────────────────────────────────────────────────────
async function init() {
  try {
    const health = await fetch('/api/health').then(r => r.json());
    if (health.schoolName) {
      schoolNameEl.textContent = health.schoolName;
      document.title = `Sahayak — ${health.schoolName}`;
    }
    if (health.picovoiceKey) {
      picovoiceAccessKey = health.picovoiceKey;
    }
  } catch (e) {
    console.warn('[Init] Could not fetch /api/health:', e.message);
  }

  await initDID();
  await initPorcupine();
}

// ─── State Machine ────────────────────────────────────────────────────────
function setState(newState) {
  currentState = newState;

  // Update ring class
  avatarRing.className = `state-${newState}`;

  // Update state label
  stateLabel.className = `state-${newState}`;
  stateLabelText.textContent = STATE_LABELS[newState] || '';

  // Mic indicator
  if (newState === STATES.LISTENING) {
    micIndicator.classList.add('active');
  } else {
    micIndicator.classList.remove('active');
  }

  // Subtitle highlight for speaking/processing
  if (newState === STATES.SPEAKING || newState === STATES.PROCESSING) {
    subtitleBar.classList.add('highlight');
  } else {
    subtitleBar.classList.remove('highlight');
  }
}

function showSubtitle(text) {
  subtitleText.textContent = text || '';
}

function clearSubtitle() {
  subtitleText.textContent = '';
}

// ─── Safety: Client-side pre-check ───────────────────────────────────────
function clientSafetyCheck(text) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return CLIENT_BLOCKLIST.some(word => lower.includes(word));
}

// ─── Porcupine Wake Word ──────────────────────────────────────────────────
async function initPorcupine() {
  if (!picovoiceAccessKey) {
    console.warn('[Porcupine] No access key. Wake word disabled — click avatar to start manually.');
    setupManualActivation();
    return;
  }

  // Check if Porcupine SDK loaded
  if (typeof PorcupineWeb === 'undefined') {
    console.warn('[Porcupine] SDK not loaded. Falling back to manual activation.');
    setupManualActivation();
    return;
  }

  try {
    // Use built-in keywords available in Porcupine free tier
    // "computer" = Sahayak placeholder, "hey google"/"alexa" for Hello/Hey
    const keywords = [
      { builtin: 'COMPUTER',    sensitivity: 0.7 },  // Sahayak placeholder
      { builtin: 'ALEXA',       sensitivity: 0.6 },  // "Hello" equivalent
      { builtin: 'HEY_GOOGLE',  sensitivity: 0.6 },  // "Hey" equivalent
      { builtin: 'PORCUPINE',   sensitivity: 0.6 },  // Additional trigger
    ];

    porcupineInstance = await PorcupineWeb.PorcupineWorker.create(
      picovoiceAccessKey,
      keywords,
      onWakeWord,
      { processErrorCallback: (err) => console.error('[Porcupine] Error:', err) }
    );

    await WebVoiceProcessor.WebVoiceProcessor.subscribe(porcupineInstance);
    porcupineActive = true;
    console.log('[Porcupine] Wake word detection active.');
  } catch (err) {
    console.error('[Porcupine] Init failed:', err.message);
    setupManualActivation();
  }
}

function onWakeWord(keywordIndex) {
  if (currentState !== STATES.IDLE) return;
  console.log('[Porcupine] Wake word detected, index:', keywordIndex);
  activateListening();
}

function setupManualActivation() {
  // Allow clicking the avatar ring to trigger manually
  avatarRing.style.cursor = 'pointer';
  avatarRing.title = 'Click to speak / बोलने के लिए क्लिक करें';
  avatarRing.addEventListener('click', () => {
    if (currentState === STATES.IDLE) {
      activateListening();
    }
  });

  // Also show hint in subtitle
  showSubtitle('Click avatar or say wake word  /  अवतार पर क्लिक करें');
}

// ─── Listening ────────────────────────────────────────────────────────────
async function activateListening() {
  // Reset session exchange count on new wake-word activation
  exchangeCount = 0;
  conversationHistory = [];
  lastThreeTranscripts = [];

  try {
    await fetch('/api/session-reset', { method: 'POST' });
  } catch (e) { /* non-critical */ }

  setState(STATES.LISTENING);
  clearSubtitle();
  await startRecording();
}

async function startRecording() {
  try {
    audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  } catch (err) {
    console.error('[Mic] Cannot access microphone:', err.message);
    showSubtitle('Microphone access denied  /  माइक्रोफ़ोन अनुमति दें');
    setState(STATES.IDLE);
    return;
  }

  // Set up AudioContext for silence detection
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const source = audioContext.createMediaStreamSource(audioStream);
  analyserNode = audioContext.createAnalyser();
  analyserNode.fftSize = 512;
  source.connect(analyserNode);

  // Choose best codec
  const mimeType = getSupportedMimeType();
  audioChunks = [];

  mediaRecorder = new MediaRecorder(audioStream, { mimeType });
  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) audioChunks.push(e.data);
  };
  mediaRecorder.onstop = onRecordingStop;
  mediaRecorder.start(200); // collect chunks every 200ms

  // Silence detection loop
  startSilenceDetection();

  // Hard cutoff at 30s
  recordingTimer = setTimeout(() => {
    if (currentState === STATES.LISTENING) {
      console.log('[Mic] Max recording length reached.');
      stopRecording();
    }
  }, MAX_RECORDING_MS);
}

function getSupportedMimeType() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  for (const type of types) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function startSilenceDetection() {
  const bufferLength = analyserNode.fftSize;
  const dataArray = new Float32Array(bufferLength);

  let silenceStart = null;

  function checkSilence() {
    if (currentState !== STATES.LISTENING) return;

    analyserNode.getFloatTimeDomainData(dataArray);
    let rms = 0;
    for (let i = 0; i < bufferLength; i++) rms += dataArray[i] * dataArray[i];
    rms = Math.sqrt(rms / bufferLength);

    if (rms < SILENCE_THRESHOLD_RMS) {
      if (!silenceStart) silenceStart = Date.now();
      if (Date.now() - silenceStart >= SILENCE_DURATION_MS) {
        console.log('[Mic] Silence detected, stopping recording.');
        stopRecording();
        return;
      }
    } else {
      silenceStart = null;
    }

    requestAnimationFrame(checkSilence);
  }

  requestAnimationFrame(checkSilence);
}

function stopRecording() {
  clearTimeout(recordingTimer);
  clearTimeout(silenceTimer);

  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  }
  if (audioStream) {
    audioStream.getTracks().forEach(t => t.stop());
    audioStream = null;
  }
  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }
}

async function onRecordingStop() {
  if (currentState !== STATES.LISTENING) return;
  setState(STATES.PROCESSING);

  const audioBlob = new Blob(audioChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
  audioChunks = [];

  if (audioBlob.size < 1000) {
    // Too small — probably nothing was said
    console.log('[STT] Audio too short, returning to IDLE.');
    setState(STATES.IDLE);
    return;
  }

  await processAudio(audioBlob, mediaRecorder.mimeType || 'audio/webm');
}

// ─── Processing ───────────────────────────────────────────────────────────
async function processAudio(audioBlob, mimeType) {
  // Convert to base64
  const audioBase64 = await blobToBase64(audioBlob);

  // STT
  let transcript = '';
  let detectedLanguage = 'en';

  try {
    const sttResponse = await fetchWithTimeout('/api/stt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, mimeType }),
    }, 30000);

    if (!sttResponse.ok) {
      throw new Error(`STT HTTP ${sttResponse.status}`);
    }

    const sttData = await sttResponse.json();
    transcript = (sttData.transcript || '').trim();
    detectedLanguage = sttData.detectedLanguage || 'en';
    lastDetectedLanguage = detectedLanguage;
    apiFailCount = 0;
  } catch (err) {
    console.error('[STT] Failed:', err.message);
    apiFailCount++;
    if (apiFailCount >= API_FAIL_THRESHOLD) enterOfflineMode();
    if (isOffline) {
      await handleOfflineFallback(transcript || '');
    } else {
      showSubtitle('Could not hear clearly. Please try again  /  फिर से बोलें');
      setTimeout(() => { clearSubtitle(); setState(STATES.IDLE); }, 2500);
    }
    return;
  }

  if (!transcript) {
    showSubtitle('Could not hear clearly. Please try again  /  फिर से बोलें');
    setTimeout(() => { clearSubtitle(); setState(STATES.IDLE); }, 2500);
    return;
  }

  showSubtitle(transcript);

  // Client-side safety check
  if (clientSafetyCheck(transcript)) {
    const msg = detectedLanguage === 'hi'
      ? 'कृपया स्कूल से संबंधित प्रश्न पूछें।'
      : 'Please ask about school matters only.';
    showSubtitle(msg);
    playChime();
    setTimeout(() => { clearSubtitle(); setState(STATES.IDLE); }, 3000);
    return;
  }

  // Repeat detection
  if (
    lastThreeTranscripts.length >= 3 &&
    lastThreeTranscripts[lastThreeTranscripts.length - 1] === transcript &&
    lastThreeTranscripts[lastThreeTranscripts.length - 2] === transcript &&
    lastThreeTranscripts[lastThreeTranscripts.length - 3] === transcript
  ) {
    setState(STATES.IDLE);
    clearSubtitle();
    return;
  }

  lastThreeTranscripts.push(transcript);
  if (lastThreeTranscripts.length > 3) lastThreeTranscripts.shift();

  // Exchange limit
  if (exchangeCount >= MAX_EXCHANGES) {
    const msg = detectedLanguage === 'hi'
      ? 'धन्यवाद, नमस्ते! / Thank you, goodbye!'
      : 'Thank you, goodbye! / धन्यवाद, नमस्ते!';
    showSubtitle(msg);
    await speakText(msg, detectedLanguage);
    return;
  }

  // Call Claude
  conversationHistory.push({ role: 'user', content: transcript });

  let reply = '';
  let replyLanguage = detectedLanguage;

  try {
    const chatResponse = await fetchWithTimeout('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: conversationHistory,
        language: detectedLanguage,
        transcript,
      }),
    }, 30000);

    if (!chatResponse.ok) {
      const errData = await chatResponse.json().catch(() => ({}));
      if (errData.blocked) {
        // Safety blocked on server side
        showSubtitle(errData.reply || '');
        setState(STATES.SPEAKING);
        await speakText(errData.reply || '', detectedLanguage);
        return;
      }
      throw new Error(`Chat HTTP ${chatResponse.status}`);
    }

    const chatData = await chatResponse.json();

    if (chatData.blocked) {
      showSubtitle(chatData.reply || '');
      setState(STATES.SPEAKING);
      await speakText(chatData.reply || '', detectedLanguage);
      return;
    }

    reply = chatData.reply || '';
    replyLanguage = chatData.language || detectedLanguage;
    apiFailCount = 0;
    exchangeCount++;
  } catch (err) {
    console.error('[Chat] Failed:', err.message);
    apiFailCount++;
    if (apiFailCount >= API_FAIL_THRESHOLD) enterOfflineMode();
    if (isOffline) {
      await handleOfflineFallback(transcript);
    } else {
      showSubtitle('Service unavailable. Please try again  /  सेवा उपलब्ध नहीं');
      setTimeout(() => { clearSubtitle(); setState(STATES.IDLE); }, 3000);
    }
    return;
  }

  if (reply) {
    conversationHistory.push({ role: 'assistant', content: reply });
    showSubtitle(reply);
    await speakText(reply, replyLanguage);
  } else {
    setState(STATES.IDLE);
  }
}

// ─── Speaking ─────────────────────────────────────────────────────────────
async function speakText(text, language) {
  setState(STATES.SPEAKING);

  // Try D-ID avatar first
  if (didSessionId && peerConnection && peerConnection.connectionState === 'connected') {
    const success = await speakViaDID(text, language);
    if (success) return;
    console.warn('[Speaking] D-ID failed, falling back to direct TTS');
  }

  // Fallback: direct TTS audio playback
  await speakViaTTS(text, language);
}

async function speakViaDID(text, language) {
  try {
    const response = await fetchWithTimeout('/api/did-speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: didSessionId, text, language }),
    }, 30000);

    if (!response.ok) {
      return false;
    }

    // Wait for D-ID stream_complete event (handled via onDIDStreamComplete)
    // Timeout safety: if no event in 30s, transition to IDLE
    return true;
  } catch (err) {
    console.error('[D-ID Speak] Failed:', err.message);
    return false;
  }
}

async function speakViaTTS(text, language) {
  try {
    const response = await fetchWithTimeout('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language }),
    }, 30000);

    if (!response.ok) {
      throw new Error(`TTS HTTP ${response.status}`);
    }

    const audioBlob = await response.blob();
    const audioUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(audioUrl);

    await new Promise((resolve) => {
      audio.onended = resolve;
      audio.onerror = resolve;
      audio.play().catch(resolve);
    });

    URL.revokeObjectURL(audioUrl);
    apiFailCount = 0;
  } catch (err) {
    console.error('[TTS] Failed:', err.message);
    apiFailCount++;
    if (apiFailCount >= API_FAIL_THRESHOLD) enterOfflineMode();
  } finally {
    clearSubtitle();
    setState(STATES.IDLE);
  }
}

function onDIDStreamComplete() {
  clearSubtitle();
  setState(STATES.IDLE);
}

// ─── D-ID WebRTC Integration ──────────────────────────────────────────────
async function initDID() {
  try {
    const tokenRes = await fetchWithTimeout('/api/did-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }, 30000);

    if (!tokenRes.ok) {
      const err = await tokenRes.json().catch(() => ({}));
      throw new Error(err.error || `D-ID token HTTP ${tokenRes.status}`);
    }

    const { id, offer, iceServers } = await tokenRes.json();
    didSessionId = id;

    // Create RTCPeerConnection
    const rtcConfig = {
      iceServers: iceServers || [{ urls: 'stun:stun.l.google.com:19302' }],
    };

    peerConnection = new RTCPeerConnection(rtcConfig);

    // Handle incoming stream
    peerConnection.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        avatarVideo.srcObject = event.streams[0];
        avatarVideo.classList.add('active');
        avatarFallback.style.display = 'none';
        console.log('[D-ID] Video stream connected.');
      }
    };

    // ICE candidates
    peerConnection.onicecandidate = async (event) => {
      if (event.candidate) {
        try {
          await fetch('/api/did-ice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: didSessionId, candidate: event.candidate }),
          });
        } catch (e) { /* non-critical */ }
      }
    };

    peerConnection.onconnectionstatechange = () => {
      const state = peerConnection.connectionState;
      console.log('[D-ID] Connection state:', state);
      if (state === 'disconnected' || state === 'failed') {
        handleDIDDisconnect();
      }
    };

    // Set remote description from D-ID offer
    await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));

    // Create answer
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);

    // Send answer to server
    const answerRes = await fetchWithTimeout('/api/did-answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: didSessionId, answer }),
    }, 15000);

    if (!answerRes.ok) {
      throw new Error(`D-ID answer HTTP ${answerRes.status}`);
    }

    console.log('[D-ID] WebRTC handshake complete. Session:', didSessionId);

    // Listen for D-ID data channel stream events
    peerConnection.ondatachannel = (event) => {
      const dc = event.channel;
      dc.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data);
          if (data.status === 'stream/done' || data.event === 'stream/done') {
            onDIDStreamComplete();
          }
        } catch (e) { /* ignore non-JSON */ }
      };
    };

    // Session keepalive — D-ID sessions expire after ~5 min idle
    scheduleDIDKeepalive();
  } catch (err) {
    console.warn('[D-ID] Init failed, using static avatar + TTS fallback:', err.message);
    // Graceful degradation: static avatar stays visible, TTS will be used
    didSessionId = null;
    peerConnection = null;
  }
}

let didKeepaliveTimer = null;

function scheduleDIDKeepalive() {
  clearTimeout(didKeepaliveTimer);
  // D-ID sessions last ~5 min; reconnect after 4.5 min of inactivity
  didKeepaliveTimer = setTimeout(async () => {
    if (currentState === STATES.IDLE) {
      console.log('[D-ID] Session approaching expiry, reconnecting...');
      cleanupDID();
      await initDID();
    } else {
      scheduleDIDKeepalive();
    }
  }, 4.5 * 60 * 1000);
}

function handleDIDDisconnect() {
  console.warn('[D-ID] Disconnected. Will reconnect on next IDLE.');
  cleanupDID();
  // Reconnect silently after a short delay
  setTimeout(() => {
    if (currentState === STATES.IDLE) {
      initDID();
    }
  }, 3000);
}

function cleanupDID() {
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  didSessionId = null;
  avatarVideo.srcObject = null;
  avatarVideo.classList.remove('active');
  avatarFallback.style.display = 'flex';
  clearTimeout(didKeepaliveTimer);
}

// ─── Offline Mode ─────────────────────────────────────────────────────────
function enterOfflineMode() {
  if (isOffline) return;
  isOffline = true;
  offlineBadge.classList.add('visible');
  statusDot.classList.add('offline');
  console.warn('[Offline] Entering offline mode.');
}

function exitOfflineMode() {
  isOffline = false;
  offlineBadge.classList.remove('visible');
  statusDot.classList.remove('offline');
}

async function handleOfflineFallback(transcript) {
  setState(STATES.SPEAKING);

  const lower = transcript.toLowerCase();
  let matched = null;

  for (const [topic, keywords] of Object.entries(OFFLINE_KEYWORDS)) {
    if (keywords.some(kw => lower.includes(kw))) {
      matched = topic;
      break;
    }
  }

  const file = matched ? `/fallback/${matched}.mp3` : '/fallback/generic.mp3';
  console.log('[Offline] Playing fallback:', file);

  const audio = new Audio(file);
  showSubtitle(matched
    ? `[Offline] Playing info about: ${matched}`
    : '[Offline] Please visit the office / कार्यालय में पधारें');

  await new Promise((resolve) => {
    audio.onended = resolve;
    audio.onerror = () => {
      console.warn('[Offline] MP3 not found:', file);
      resolve();
    };
    audio.play().catch(resolve);
  });

  clearSubtitle();
  setState(STATES.IDLE);
}

// ─── Utilities ────────────────────────────────────────────────────────────
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      // Remove data URL prefix (e.g., "data:audio/webm;base64,")
      const base64 = dataUrl.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

function playChime() {
  // Gentle 440Hz sine wave chime using Web Audio API
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 440;
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.8);
    osc.onended = () => ctx.close();
  } catch (e) { /* ignore audio context errors */ }
}

// ─── Start App ────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  setState(STATES.IDLE);
  init().catch(err => console.error('[Init] Fatal error:', err));
});
