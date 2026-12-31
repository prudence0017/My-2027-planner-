/* Voice journal entries. Audio is too large for localStorage, so it lives in IndexedDB
   and is added to the backup file on export. */
const MAX_RECORDING_SECONDS = 600;
let recorder = null;
let recordingTimer = null;
let recordingStarting = false;
const audioUrls = new Map();

function audioStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("thesteward.audio", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("recordings");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction("recordings", mode);
      const request = run(transaction.objectStore("recordings"));
      transaction.oncomplete = () => { open.result.close(); resolve(request.result); };
      transaction.onabort = () => { open.result.close(); reject(transaction.error); };
    };
  });
}

const saveAudio = (id, blob) => audioStore("readwrite", (store) => store.put(blob, id));
const readAudio = (id) => audioStore("readonly", (store) => store.get(id));
const deleteAudio = (id) => audioStore("readwrite", (store) => store.delete(id));

function loadRecordings() {
  document.querySelectorAll("audio[data-audio]").forEach(async (player) => {
    const id = player.dataset.audio;
    try {
      if (!audioUrls.has(id)) {
        const blob = await readAudio(id);
        if (!blob) {
          player.replaceWith("The recording is not on this device.");
          return;
        }
        audioUrls.set(id, URL.createObjectURL(blob));
      }
      player.src = audioUrls.get(id);
    } catch (error) {
      console.error("Could not open a recording.", error);
    }
  });
}

async function recordingsForBackup() {
  const recordings = {};
  for (const entry of data.journal.filter((item) => item.audioId)) {
    const blob = await readAudio(entry.audioId);
    if (!blob) continue;
    recordings[entry.audioId] = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  return recordings;
}

async function restoreRecordings(recordings = {}) {
  for (const [id, url] of Object.entries(recordings)) {
    if (typeof url !== "string" || !url.startsWith("data:")) continue;
    await saveAudio(id, await (await fetch(url)).blob());
  }
}

function paintRecorder(seconds) {
  const recording = recorder?.state === "recording";
  el("recordButton").textContent = recording
    ? `■ Stop and save · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
    : "🎙 Record voice entry";
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast("This browser cannot record audio");
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    console.error("Microphone unavailable.", error);
    toast("Allow the microphone to record");
    return;
  }
  const chunks = [];
  const started = Date.now();
  recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
  recorder.ondataavailable = (event) => chunks.push(event.data);
  recorder.onstop = async () => {
    window.clearInterval(recordingTimer);
    stream.getTracks().forEach((track) => track.stop());
    const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    const type = recorder.mimeType;
    recorder = null;
    paintRecorder(0);
    const id = createId();
    try {
      await saveAudio(id, new Blob(chunks, { type }));
    } catch (error) {
      console.error("Could not save the recording.", error);
      toast("Could not save. Check your device storage.");
      return;
    }
    data.journal.push({
      id: createId(),
      type: el("journalType").value,
      title: el("journalTitle").value.trim() || "Voice entry",
      body: el("journalBody").value,
      date: selectedDate,
      audioId: id,
      seconds
    });
    el("journalTitle").value = "";
    el("journalBody").value = "";
    persist();
    renderJournal();
    toast("Voice entry saved");
  };
  recorder.start(1000);
  paintRecorder(0);
  recordingTimer = window.setInterval(() => {
    const seconds = Math.round((Date.now() - started) / 1000);
    paintRecorder(seconds);
    if (seconds >= MAX_RECORDING_SECONDS && recorder?.state === "recording") recorder.stop();
  }, 500);
}

el("recordButton").addEventListener("click", async () => {
  if (recorder) {
    if (recorder.state === "recording") recorder.stop();
    return;
  }
  if (recordingStarting) return;
  recordingStarting = true;
  await startRecording();
  recordingStarting = false;
});
