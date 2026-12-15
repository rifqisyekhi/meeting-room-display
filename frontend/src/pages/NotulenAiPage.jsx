import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { FaQrcode, FaUser } from "react-icons/fa";
import { showAppConfirm } from "../utils/appDialogs";
import NotulenQrModal from "../components/NotulenQrModal";
import "./NotulenAiPage.css";

const API = "/api/notulen";
const TIMESLICE_MS = 30000;
const POLL_MS = 3000;

const TAHAP = [
  ["reading_audio", "Membaca audio"],
  ["transcribing", "Transkripsi"],
  ["diarizing", "Pemisahan pembicara"],
  ["summarizing", "Menyusun notulen"],
];

function readCurrentUser() {
  try {
    const raw =
      sessionStorage.getItem("booking_currentUser") ||
      localStorage.getItem("booking_currentUser") ||
      sessionStorage.getItem("dashboard_currentUser") ||
      localStorage.getItem("dashboard_currentUser") ||
      sessionStorage.getItem("currentUser") ||
      localStorage.getItem("currentUser");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function escapeHtml(v) {
  return String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[c],
  );
}

function formatHMS(detik) {
  const s = Math.max(0, Math.floor(Number(detik) || 0));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function formatMS(detik) {
  const s = Math.max(0, Math.floor(Number(detik) || 0));
  return [Math.floor(s / 60), s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function formatEta(detik) {
  if (detik == null) return "";
  const s = Math.round(detik);
  if (s < 60) return "kurang dari 1 menit lagi";
  if (s < 3600) return `± ${Math.round(s / 60)} menit lagi`;
  return `± ${Math.floor(s / 3600)} jam ${Math.round((s % 3600) / 60)} menit lagi`;
}

function formatBytes(b) {
  const num = Number(b) || 0;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(0)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`;
  return `${(num / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatTimeFull(iso) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function formatTimeShort(iso) {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    const tgl = d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
    });
    const jamMnt = d.toLocaleTimeString("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${tgl}, ${jamMnt}`;
  } catch {
    return iso;
  }
}

/* Markdown sederhana → HTML yang sudah di-escape */
function renderMarkdown(md) {
  const baris = String(md || "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const inline = (t) =>
    escapeHtml(t)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  const out = [];
  let i = 0;
  while (i < baris.length) {
    const l = baris[i];
    if (!l.trim()) {
      i++;
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < baris.length && /^\s*\|.*\|\s*$/.test(baris[i])) rows.push(baris[i++]);
      const sel = (r) =>
        r
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      const isSep = (r) => /^\s*\|?\s*:?-{2,}/.test(r);
      let head = null;
      let body = rows;
      if (rows.length > 1 && isSep(rows[1])) {
        head = sel(rows[0]);
        body = rows.slice(2);
      }
      out.push(
        `<table>${
          head ? `<thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead>` : ""
        }<tbody>${body
          .map((r) => `<tr>${sel(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(l)) {
      const items = [];
      while (i < baris.length && /^\s*[-*]\s+/.test(baris[i]))
        items.push(baris[i++].replace(/^\s*[-*]\s+/, ""));
      out.push(`<ul>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</ul>`);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      const items = [];
      while (i < baris.length && /^\s*\d+[.)]\s+/.test(baris[i]))
        items.push(baris[i++].replace(/^\s*\d+[.)]\s+/, ""));
      out.push(`<ol>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</ol>`);
      continue;
    }
    if (/^\s*>/.test(l)) {
      const items = [];
      while (i < baris.length && /^\s*>/.test(baris[i]))
        items.push(baris[i++].replace(/^\s*>\s?/, ""));
      out.push(`<blockquote>${items.map(inline).join("<br>")}</blockquote>`);
      continue;
    }
    const para = [];
    while (
      i < baris.length &&
      baris[i].trim() &&
      !/^(#{1,4}\s|\s*[-*]\s|\s*\d+[.)]\s|\s*\||\s*>)/.test(baris[i])
    )
      para.push(baris[i++]);
    if (!para.length) {
      out.push(`<p>${inline(baris[i++])}</p>`);
      continue;
    }
    out.push(`<p>${para.map(inline).join("<br>")}</p>`);
  }
  return out.join("\n");
}

function pilihMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const kandidat = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  return kandidat.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}

function pesanMic(err) {
  if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
    return "Izin mikrofon ditolak. Izinkan akses mikrofon untuk situs ini di pengaturan browser, lalu coba lagi.";
  }
  if (err && err.name === "NotFoundError") {
    return "Mikrofon tidak ditemukan. Pastikan mikrofon perangkat tersedia.";
  }
  if (err && err.name === "NotReadableError") {
    return "Mikrofon sedang dipakai aplikasi lain (mis. Zoom/Telepon). Tutup aplikasi tersebut lalu coba lagi.";
  }
  return `Gagal mengakses mikrofon: ${err?.message || err}`;
}

function namaFileUnggah(file) {
  const raw = String(file?.name || "audio").trim() || "audio";
  if (/\.[a-z0-9]{2,5}$/i.test(raw)) return raw;
  const t = String(file?.type || "").toLowerCase();
  if (t.includes("mpeg") || t.includes("mp3")) return raw + ".mp3";
  if (t.includes("mp4") || t.includes("m4a")) return raw + ".m4a";
  if (t.includes("wav")) return raw + ".wav";
  if (t.includes("ogg") || t.includes("opus")) return raw + ".ogg";
  if (t.includes("webm")) return raw + ".webm";
  if (t.includes("aac")) return raw + ".aac";
  if (t.includes("flac")) return raw + ".flac";
  return raw;
}

export default function NotulenAiPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useMemo(() => readCurrentUser(), []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [errorStatus, setErrorStatus] = useState(null);
  const [data, setData] = useState(null); // { meeting, files, minutes }
  const [aiStatus, setAiStatus] = useState(null);
  const [tab, setTab] = useState("transkrip");
  const [searchQuery, setSearchQuery] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [playingFileId, setPlayingFileId] = useState(null);
  const [uploads, setUploads] = useState([]); // [{ id, name, size, progress, saving, error }]
  const [toast, setToast] = useState(null);
  const [showQrModal, setShowQrModal] = useState(false);

  // Microphone & recording states
  const [mics, setMics] = useState([]);
  const [selectedMic, setSelectedMic] = useState("");
  const [recUi, setRecUi] = useState({
    active: false,
    paused: false,
    stopping: false,
    timerText: "00:00:00",
    level: 0,
  });

  const recRef = useRef(null);
  const fileInputRef = useRef(null);
  const exportMenuRef = useRef(null);
  const pollTimerRef = useRef(null);
  const prevTranscriptBaruRef = useRef(false);

  const showToast = useCallback((msg, type = "info") => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3500);
  }, []);

  const apiCall = useCallback(async (path, opts = {}) => {
    let res;
    try {
      res = await fetch(API + path, { credentials: "same-origin", ...opts });
    } catch {
      throw new Error("Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda.");
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    if (!res.ok || (json && json.success === false)) {
      const pesan =
        (json && (json.error || json.message)) ||
        (res.status === 401
          ? "Sesi login Anda sudah berakhir. Silakan masuk kembali."
          : res.status === 403
            ? "Akun Anda tidak memiliki wewenang untuk tindakan ini."
            : `Permintaan gagal (kode ${res.status}).`);
      const err = new Error(pesan);
      err.status = res.status;
      throw err;
    }
    return json;
  }, []);

  const fetchAiStatus = useCallback(async () => {
    try {
      const res = await apiCall("/status-ai");
      setAiStatus(res.ai);
    } catch {
      setAiStatus({ reachable: false, error: "Status service AI tidak dapat dibaca." });
    }
  }, [apiCall]);

  const fetchMeetingData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await apiCall(`/meetings/${encodeURIComponent(id)}`);
        setData(res);
        prevTranscriptBaruRef.current = Boolean(res.minutes?.transcriptBaru);
        setError(null);
        setErrorStatus(null);
        return res;
      } catch (err) {
        setError(err.message);
        setErrorStatus(err.status || null);
        return null;
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [apiCall, id],
  );

  useEffect(() => {
    document.title = "Notulen AI Rapat — Kemnaker";
    fetchMeetingData();
    fetchAiStatus();
  }, [fetchMeetingData, fetchAiStatus]);

  // Background polling while PROCESSING
  useEffect(() => {
    const isProcessing = data?.minutes?.status === "PROCESSING";
    if (!isProcessing) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return undefined;
    }

    pollTimerRef.current = setInterval(async () => {
      try {
        const { minutes } = await apiCall(`/meetings/${encodeURIComponent(id)}/status`);
        if (!minutes || minutes.status !== "PROCESSING") {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
          await fetchMeetingData(true);
          fetchAiStatus();
          if (minutes?.status === "DONE") {
            showToast(
              minutes.minutesError
                ? "Transkrip selesai, namun ringkasan notulen belum berhasil dibuat."
                : "Konversi Transkrip & Notulen AI selesai!",
              minutes.minutesError ? "error" : "success",
            );
          } else if (minutes?.status === "FAILED") {
            showToast("Pemrosesan gagal. Periksa keterangan pada halaman.", "error");
          }
          return;
        }
        if (minutes.transcriptBaru && !prevTranscriptBaruRef.current) {
          prevTranscriptBaruRef.current = true;
          setTab("transkrip");
          await fetchMeetingData(true);
          showToast("Transkrip selesai dibuat. Ringkasan notulen sedang disusun AI.");
          return;
        }
        setData((prev) =>
          prev ? { ...prev, minutes: { ...prev.minutes, ...minutes } } : prev,
        );
      } catch (err) {
        if (err.status === 401 || err.status === 403) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
          showToast(err.message, "error");
        }
      }
    }, POLL_MS);

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [data?.minutes?.status, apiCall, id, fetchMeetingData, fetchAiStatus, showToast]);

  // Close export dropdown on outside click
  useEffect(() => {
    if (!exportOpen) return undefined;
    const onDocClick = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDocClick);
    return () => document.removeEventListener("pointerdown", onDocClick);
  }, [exportOpen]);

  // Cleanup active recording resources if component unmounts
  const releaseRecorder = useCallback((r) => {
    if (!r) return;
    if (r.timer) clearInterval(r.timer);
    if (r.raf) cancelAnimationFrame(r.raf);
    try {
      r.stream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    try {
      r.audioCtx?.close();
    } catch {
      /* ignore */
    }
    try {
      r.wakeLock?.release();
    } catch {
      /* ignore */
    }
    if (r.onVisible) document.removeEventListener("visibilitychange", r.onVisible);
    if (r.onBeforeUnload) window.removeEventListener("beforeunload", r.onBeforeUnload);
    recRef.current = null;
    setRecUi({
      active: false,
      paused: false,
      stopping: false,
      timerText: "00:00:00",
      level: 0,
    });
  }, []);

  useEffect(() => {
    return () => {
      if (recRef.current) releaseRecorder(recRef.current);
    };
  }, [releaseRecorder]);

  const canRecordLive =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    typeof MediaRecorder !== "undefined";

  useEffect(() => {
    document.documentElement.classList.remove("nv-open");
    document.body.classList.remove("nv-open", "booking-fitscreen-active");
    document.body.style.overflowY = "";
    document.documentElement.style.overflowY = "";
  }, []);

  const loadMics = async (force = false) => {
    if (!canRecordLive || !navigator.mediaDevices?.enumerateDevices) {
      if (force) {
        showToast(
          "Akses mikrofon langsung membutuhkan HTTPS. Gunakan fitur Unggah File Audio.",
          "error",
        );
      }
      return;
    }
    if (mics.length > 0 && !force) return;
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      if (
        force &&
        devices.filter((d) => d.kind === "audioinput").every((d) => !d.label)
      ) {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
        devices = await navigator.mediaDevices.enumerateDevices();
      }
      const audioInputs = devices
        .filter((d) => d.kind === "audioinput" && d.deviceId !== "default")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Mikrofon ${idx + 1}`,
        }));
      setMics(audioInputs);
    } catch (err) {
      showToast(pesanMic(err), "error");
    }
  };

  const handleStartRecord = async () => {
    if (recRef.current) return;
    if (!canRecordLive) {
      showToast(
        "Perekaman mikrofon langsung butuh koneksi HTTPS. Silakan rekam lewat HP lalu unggah di 'Unggah File Audio'.",
        "error",
      );
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedMic ? { deviceId: { exact: selectedMic } } : {}),
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      showToast(pesanMic(err), "error");
      return;
    }

    const mimeType = pilihMime();
    let sesi;
    try {
      sesi = await apiCall(`/meetings/${encodeURIComponent(id)}/recordings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mimeType: mimeType || "audio/webm" }),
      });
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      showToast(err.message, "error");
      return;
    }

    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: 32000,
    });

    const r = {
      fileId: sesi.file.id,
      stream,
      recorder,
      queue: [],
      nextSeq: 0,
      sending: false,
      stopped: false,
      paused: false,
      elapsedMs: 0,
      startedAt: Date.now(),
      wakeLock: null,
      audioCtx: null,
      raf: null,
      timer: null,
      gagalBeruntun: 0,
      errorTetap: "",
      onVisible: null,
      onBeforeUnload: (ev) => {
        ev.preventDefault();
        ev.returnValue = "Rekaman masih berjalan atau belum selesai terkirim.";
        return ev.returnValue;
      },
    };
    recRef.current = r;

    const finishRecording = async () => {
      try {
        await apiCall(
          `/meetings/${encodeURIComponent(id)}/recordings/${encodeURIComponent(r.fileId)}/finish`,
          { method: "POST" },
        );
      } catch {
        /* file tetap dapat diproses */
      }
      releaseRecorder(r);
      showToast("Rekaman suara berhasil disimpan di server!", "success");
      await fetchMeetingData(true);
    };

    const sendQueue = async () => {
      if (!recRef.current || r.sending) return;
      r.sending = true;
      try {
        while (r.queue.length) {
          const c = r.queue[0];
          try {
            const res = await fetch(
              `${API}/meetings/${encodeURIComponent(id)}/recordings/${encodeURIComponent(r.fileId)}/chunks/${c.seq}`,
              {
                method: "PUT",
                credentials: "same-origin",
                headers: { "Content-Type": "application/octet-stream" },
                body: c.blob,
              },
            );
            let json = null;
            try {
              json = await res.json();
            } catch {
              json = null;
            }
            if (res.ok || (res.status === 409 && json?.expectedSeq > c.seq)) {
              r.queue.shift();
              r.gagalBeruntun = 0;
            } else if (
              res.status === 401 ||
              res.status === 403 ||
              res.status === 404
            ) {
              r.errorTetap =
                json?.error ||
                "Sesi berakhir atau rapat tidak ditemukan. Rekaman tidak bisa dikirim.";
              break;
            } else {
              throw new Error(json?.error || `kode ${res.status}`);
            }
          } catch {
            r.gagalBeruntun += 1;
            await new Promise((ok) =>
              setTimeout(ok, Math.min(30000, 2000 * r.gagalBeruntun)),
            );
          }
        }
      } finally {
        r.sending = false;
      }
      if (r.stopped && !r.queue.length && !r.errorTetap) {
        await finishRecording();
      } else if (r.errorTetap) {
        showToast(r.errorTetap, "error");
        releaseRecorder(r);
      }
    };

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        r.queue.push({ seq: r.nextSeq++, blob: ev.data });
        sendQueue();
      }
    };
    recorder.onstop = () => {
      r.stopped = true;
      setRecUi((prev) => ({ ...prev, stopping: true }));
      sendQueue();
    };
    recorder.onerror = (ev) => {
      showToast(
        `Perekam berhenti karena error: ${ev.error?.message || "tidak diketahui"}`,
        "error",
      );
    };
    stream.getAudioTracks()[0].onended = () => {
      if (!r.stopped && r.recorder.state !== "inactive") {
        if (!r.paused) r.elapsedMs += Date.now() - r.startedAt;
        r.paused = false;
        r.recorder.stop();
        r.stream.getTracks().forEach((t) => t.stop());
        showToast("Mikrofon terputus. Bagian yang sudah terekam tetap disimpan.", "error");
      }
    };

    // Audio level meter
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      r.audioCtx = new Ctx();
      const src = r.audioCtx.createMediaStreamSource(stream);
      const an = r.audioCtx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const loop = () => {
        if (!recRef.current) return;
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        const level = r.paused ? 0 : Math.min(1, rms * 4);
        setRecUi((prev) => (prev.active ? { ...prev, level } : prev));
        r.raf = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      /* meter opsional */
    }

    // Wake lock
    if ("wakeLock" in navigator) {
      const reqWake = async () => {
        try {
          r.wakeLock = await navigator.wakeLock.request("screen");
        } catch {
          /* ignore */
        }
      };
      reqWake();
      r.onVisible = () => {
        if (document.visibilityState === "visible" && recRef.current === r) reqWake();
      };
      document.addEventListener("visibilitychange", r.onVisible);
    }

    window.addEventListener("beforeunload", r.onBeforeUnload);

    recorder.start(TIMESLICE_MS);
    setRecUi({
      active: true,
      paused: false,
      stopping: false,
      timerText: "00:00:00",
      level: 0,
    });

    r.timer = setInterval(() => {
      if (!recRef.current) return;
      const ms =
        r.elapsedMs + (r.paused || r.stopped ? 0 : Date.now() - r.startedAt);
      setRecUi((prev) => ({ ...prev, timerText: formatHMS(ms / 1000) }));
    }, 500);
  };

  const handlePauseResumeRecord = () => {
    const r = recRef.current;
    if (!r || r.stopped) return;
    if (r.paused) {
      r.recorder.resume();
      r.paused = false;
      r.startedAt = Date.now();
      setRecUi((prev) => ({ ...prev, paused: false }));
    } else {
      r.recorder.pause();
      r.paused = true;
      r.elapsedMs += Date.now() - r.startedAt;
      setRecUi((prev) => ({ ...prev, paused: true, level: 0 }));
    }
  };

  const handleStopRecord = async () => {
    const r = recRef.current;
    if (!r || r.recorder.state === "inactive") return;
    const ok = await showAppConfirm("Bagian rekaman yang tersisa akan dikirim dan disimpan ke server.", {
      title: "Selesai merekam?",
      confirmText: "Selesai & Simpan",
      cancelText: "Lanjut Merekam",
    });
    if (!ok || !recRef.current || r.recorder.state === "inactive") return;
    if (!r.paused) r.elapsedMs += Date.now() - r.startedAt;
    r.paused = false;
    setRecUi((prev) => ({ ...prev, paused: false, stopping: true }));
    r.recorder.stop();
    r.stream.getTracks().forEach((t) => t.stop());
  };

  const uploadSingleFile = (file, displayName, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API}/meetings/${encodeURIComponent(id)}/audio`);
      xhr.withCredentials = true;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.setRequestHeader("X-File-Name", encodeURIComponent(displayName || file.name));
      xhr.setRequestHeader("X-File-Type", file.type || "");
      xhr.upload.onprogress = (ev) =>
        ev.lengthComputable && onProgress(ev.loaded / ev.total);
      xhr.onerror = () =>
        reject(new Error("Unggahan terputus. Periksa koneksi jaringan lalu coba lagi."));
      xhr.ontimeout = () => reject(new Error("Unggahan terlalu lama (timeout)."));
      xhr.onload = () => {
        let json = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          json = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && json?.success !== false) {
          resolve(json);
          return;
        }
        reject(
          new Error(
            (json && json.error) ||
              (xhr.status === 413
                ? "Ukuran file terlalu besar untuk server."
                : `Unggahan gagal (kode ${xhr.status}).`),
          ),
        );
      };
      xhr.send(file);
    });

  const handleUploadFiles = async (e) => {
    const selected = [...(e.target.files || [])];
    e.target.value = "";
    if (!selected.length) return;

    for (const file of selected) {
      const upId = "u" + Math.random().toString(36).slice(2);
      const displayName = namaFileUnggah(file);
      setUploads((prev) => [
        ...prev,
        { id: upId, name: displayName, size: file.size, progress: 0, error: "" },
      ]);
      try {
        await uploadSingleFile(file, displayName, (p) => {
          setUploads((prev) =>
            prev.map((u) => (u.id === upId ? { ...u, progress: p } : u)),
          );
        });
        setUploads((prev) => prev.filter((u) => u.id !== upId));
        showToast(`File "${displayName}" berhasil diunggah!`, "success");
      } catch (err) {
        setUploads((prev) =>
          prev.map((u) => (u.id === upId ? { ...u, error: err.message } : u)),
        );
      }
    }
    await fetchMeetingData(true);
  };

  const handleStartProcess = async () => {
    const mn = data?.minutes;
    if (mn?.minutesReviewed) {
      showToast("Notulen sudah ditinjau final oleh Admin.", "error");
      return;
    }
    if (mn?.hasTranscript) {
      const ok = await showAppConfirm(
        "Seluruh rekaman/file audio pada daftar akan dikonversi ulang menjadi transkrip dan ringkasan notulen terbaru menggunakan pengaturan standar server.",
        {
          title: "Konversi ulang audio rapat?",
          confirmText: "Mulai Konversi",
          cancelText: "Batal",
        },
      );
      if (!ok) return;
    }
    try {
      await apiCall(`/meetings/${encodeURIComponent(id)}/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      showToast("Audio dikirim ke antrean pemrosesan Notulen AI.", "success");
      await fetchMeetingData(true);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const buildFileName = (ext) => {
    const m = data?.meeting || {};
    return (
      `Notulen - ${m.title || "Rapat"} - ${m.date || ""}`
        .replace(/[\\/:*?"<>|]+/g, " ")
        .trim() + ext
    );
  };

  const downloadBlob = (content, fileName, mime) => {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleDownloadTranscript = () => {
    const mn = data?.minutes || {};
    const spkNames = mn.speakers || {};
    const txt = (mn.transcript || [])
      .map(
        (s) =>
          `[${formatHMS(s.start)}]${
            s.speaker ? ` ${spkNames[s.speaker] || s.speaker}:` : ""
          } ${s.text}`,
      )
      .join("\n");
    downloadBlob(
      txt + "\n",
      buildFileName(".txt").replace(/^Notulen/, "Transkrip"),
      "text/plain;charset=utf-8",
    );
    setExportOpen(false);
  };

  const handleDownloadMarkdown = () => {
    downloadBlob(
      data?.minutes?.minutesMarkdown || "",
      buildFileName(".md"),
      "text/markdown;charset=utf-8",
    );
    setExportOpen(false);
  };

  const handlePrintPdf = () => {
    setExportOpen(false);
    const mn = data?.minutes || {};
    const draf = !mn.minutesReviewed;
    const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(
      buildFileName(""),
    )}</title>
      <style>
        @page { size: A4; margin: 20mm 18mm; }
        body { font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.5; color: #000; }
        h1 { font-size: 16pt; text-align: center; margin: 0 0 12pt; }
        h2 { font-size: 13pt; margin: 14pt 0 6pt; border-bottom: 1px solid #000; }
        h3 { font-size: 12pt; margin: 10pt 0 4pt; }
        table { width: 100%; border-collapse: collapse; margin: 6pt 0; page-break-inside: auto; }
        th, td { border: 1px solid #000; padding: 4pt 6pt; vertical-align: top; text-align: left; }
        th { background: #eee; }
        tr { page-break-inside: avoid; }
        ul, ol { margin: 4pt 0 4pt 18pt; padding: 0; }
        .draf { border: 2px solid #000; padding: 6pt; text-align: center; font-weight: bold; margin-bottom: 10pt; }
      </style></head><body>
      ${draf ? `<div class="draf">DRAF &mdash; BELUM DITINJAU NOTULIS</div>` : ""}
      ${renderMarkdown(mn.minutesMarkdown)}
      </body></html>`;
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(frame);
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(() => frame.remove(), 1000);
    }, 300);
  };

  const handleBack = () => {
    if (recRef.current) {
      showToast('Tekan tombol "Selesai" rekaman terlebih dahulu sebelum keluar.', "error");
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    if (!currentUser || (!currentUser.username && !currentUser.name)) {
      navigate(`/meeting/${encodeURIComponent(id)}`);
      return;
    }
    const role = String(currentUser?.role || "").toLowerCase();
    const isAdminOrPimpinan =
      role.includes("admin") || role.includes("pimpinan") || role.includes("approval");
    navigate(isAdminOrPimpinan ? "/dashboard" : "/booking/history");
  };

  const handleRelogin = () => {
    const keys = [
      "booking_isAuthenticated",
      "booking_currentUser",
      "dashboard_isAuthenticated",
      "dashboard_currentUser",
      "isAuthenticated",
      "currentUser",
    ];
    keys.forEach((k) => {
      sessionStorage.removeItem(k);
      localStorage.removeItem(k);
    });
    navigate("/login?portal=booking", {
      state: { from: location, fromPortal: "booking" },
      replace: true,
    });
  };

  // Render AI badge
  const renderAiBadge = () => {
    if (!aiStatus) {
      return (
        <div className="nv-pill-badge nv-pill-ai">
          <span className="nv-dot-pulse" /> Memeriksa AI...
        </div>
      );
    }
    if (!aiStatus.reachable) {
      return (
        <div className="nv-pill-badge nv-pill-ai-err" title={aiStatus.error || ""}>
          AI Tidak Aktif
        </div>
      );
    }
    const ram = aiStatus.ram || {};
    const gb = ram.available_mb
      ? `${(ram.available_mb / 1024).toFixed(1)} GB`
      : "Aktif";
    const cukup = ram.enough_for_whisper !== false;
    return (
      <div className={`nv-pill-badge ${cukup ? "nv-pill-ai" : "nv-pill-ai-warn"}`}>
        <span
          className="nv-dot-pulse"
          style={cukup ? undefined : { background: "#f59e0b" }}
        />{" "}
        AI Aktif · {gb}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="nv-root nv-standalone show">
        <div className="nv-loading">Memuat halaman Notulen AI...</div>
      </div>
    );
  }

  if (error || !data?.meeting) {
    return (
      <div className="nv-root nv-standalone show">
        <div className="nv-shell">
          <div className="nv-topbar">
            <div className="nv-topbar-left">
              <button type="button" className="nv-nav-back" onClick={handleBack}>
                ← Kembali
              </button>
              <span className="nv-nav-slash">/</span>
              <span className="nv-nav-title">Notulen Otomatis</span>
            </div>
          </div>
          <div className="nv-alert-box nv-alert-err">
            <div>{error || "Data rapat tidak ditemukan."}</div>
            {errorStatus === 401 && (
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="nv-btn-blue-cta"
                  onClick={handleRelogin}
                >
                  Masuk Kembali
                </button>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>
                  Sesi login server Anda telah berakhir. Silakan login kembali untuk
                  melanjutkan ke halaman Notulen AI ini.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const m = data.meeting;
  const mn = data.minutes || { status: "DRAFT", transcript: [], speakers: {} };
  const files = data.files || [];
  const proses = mn.status === "PROCESSING";
  const adaFile = files.some((f) => Number(f.sizeBytes) > 0);
  const biasa = mn.classification === "BIASA";
  const durasiStr = (mn.durationSeconds || 0) > 0 ? formatMS(mn.durationSeconds) : "-";
  const diprosesStr = mn.finishedAt ? formatTimeShort(mn.finishedAt) : "";

  const spkNames = mn.speakers || {};
  const filteredTranscript = (mn.transcript || []).filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const spk = (spkNames[s.speaker] || s.speaker || "").toLowerCase();
    const txt = (s.text || "").toLowerCase();
    return txt.includes(q) || spk.includes(q);
  });

  const progressSteps = TAHAP.filter(
    ([k]) => k !== "diarizing" || mn.diarization || mn.stage === "diarizing",
  ).filter(([k]) => mn.jobType !== "summarize" || k === "summarizing");
  const activeStepIdx = progressSteps.findIndex(([k]) => k === mn.stage);

  return (
    <div className="nv-root nv-standalone show">
      <div className="nv-shell">
        {/* Topbar */}
        <div className="nv-topbar">
          <div className="nv-topbar-left">
            <button type="button" className="nv-nav-back" onClick={handleBack}>
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
              Kembali
            </button>
            <span className="nv-nav-slash">/</span>
            <span className="nv-nav-title">Notulen Otomatis</span>
          </div>
          <div className="nv-topbar-right">
            {currentUser && (
              <div
                className="nv-pill-badge"
                style={{
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  color: "#1e40af",
                }}
              >
                <FaUser size={11} />
                <span>{currentUser.name || currentUser.username}</span>
              </div>
            )}
            <div className="nv-pill-badge nv-pill-privacy">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              Server Lokal (Privasi Terjaga)
            </div>
            {renderAiBadge()}
          </div>
        </div>

        {/* Rapat non-BIASA yang dibuka tanpa login: isinya memang tidak
            dikirim server. Tanpa keterangan ini halaman terlihat seperti
            rapat yang belum pernah diproses, dan orang akan mengunggah
            ulang audio yang sebenarnya sudah ada. */}
        {mn.isiDisembunyikan && (
          <div className="nv-akses-terbatas" role="status">
            <strong>Isi notulen rapat ini tidak ditampilkan.</strong>
            <span>
              {mn.alasanDisembunyikan ||
                "Rapat ini berklasifikasi Penting/Rahasia. Masuk sebagai Admin bila Anda berhak membukanya."}
            </span>
          </div>
        )}

        {/* Meeting Header Card */}
        <div className="nv-header-card">
          <div className="nv-header-row-1">
            <div className="nv-title-group">
              <h1 className="nv-meeting-h1">{m.title || "Rapat"}</h1>
              {mn.status === "FAILED" || mn.minutesError ? (
                <span className="nv-status-tag nv-status-failed">Notulen Gagal</span>
              ) : mn.status === "DONE" ? (
                <span className="nv-status-tag nv-status-done">✓ Selesai</span>
              ) : mn.status === "PROCESSING" ? (
                <span className="nv-status-tag nv-status-proc">Sedang Diproses</span>
              ) : (
                <span className="nv-status-tag nv-status-draft">Belum Diproses</span>
              )}
            </div>
            <div className="nv-header-actions">
              <button
                type="button"
                className="nv-btn-outline-perekam"
                onClick={() => setShowQrModal(true)}
                title="Tampilkan QR Barcode khusus Notulen AI rapat ini"
              >
                <FaQrcode size={14} /> QR Notulen AI
              </button>
            </div>
          </div>

          <div className="nv-header-meta-row">
            <span className="nv-meta-cell">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                <line x1="16" x2="16" y1="2" y2="6" />
                <line x1="8" x2="8" y1="2" y2="6" />
                <line x1="3" x2="21" y1="10" y2="10" />
              </svg>
              {m.date} &bull; {m.start}–{m.end} WIB
            </span>
            <span className="nv-meta-cell">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              {m.room}
              {m.location ? `, ${m.location}` : ""}
            </span>
            <span className="nv-meta-cell">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
                <path d="M9 22v-4h6v4" />
                <path d="M8 6h.01" />
                <path d="M16 6h.01" />
                <path d="M12 6h.01" />
                <path d="M12 10h.01" />
                <path d="M12 14h.01" />
                <path d="M16 10h.01" />
                <path d="M16 14h.01" />
                <path d="M8 10h.01" />
                <path d="M8 14h.01" />
              </svg>
              {m.organizer || m.requester || m.bagian || "Biro Keuangan & BMN"}
            </span>
          </div>

          <div className={`nv-klas ${biasa ? "nv-klas-biasa" : "nv-klas-rahasia"}`}>
            <div className="nv-klas-row">
              <b>Klasifikasi rapat:</b>
              <span
                className="nv-klas-badge"
                style={{
                  background: biasa ? "#eff6ff" : "#dcfce7",
                  color: biasa ? "#1d4ed8" : "#15803d",
                  border: `1px solid ${biasa ? "#bfdbfe" : "#86efac"}`,
                }}
              >
                {biasa ? "Biasa" : "Rahasia / Penting"}
              </span>
            </div>
            <p>
              Audio dan transkripsi diproses di server instansi untuk menjaga keamanan
              dokumen rapat.
            </p>
          </div>
        </div>

        {/* Section 1: Sumber Audio Rapat */}
        <div className="nv-sec-card">
          <div className="nv-sec-header">
            <div className="nv-sec-title-wrap">
              <span className="nv-step-num">1</span>
              <h2 className="nv-sec-title">Sumber Audio Rapat</h2>
            </div>
            <div className="nv-sec-subnote">Auto-save tiap 30 dtk saat merekam</div>
          </div>

          <div className="nv-audio-grid">
            {/* Mic Recorder */}
            <div className="nv-mic-card">
              <div className="nv-mic-left-block">
                <div className="nv-mic-icon-bubble">
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" x2="12" y1="19" y2="22" />
                  </svg>
                </div>
                <div className="nv-mic-details">
                  <div className="nv-mic-timer-line">
                    <span className="nv-timer-digits">{recUi.timerText}</span>
                    <span className="nv-timer-state">
                      {recUi.stopping ? (
                        "Mengirim sisa rekaman…"
                      ) : recUi.active ? (
                        recUi.paused ? (
                          "Dijeda"
                        ) : (
                          <>
                            <span
                              className="nv-record-dot"
                              style={{
                                display: "inline-block",
                                background: "#ef4444",
                                width: 8,
                                height: 8,
                                marginRight: 4,
                              }}
                            />
                            Merekam
                          </>
                        )
                      ) : (
                        "Siap"
                      )}
                    </span>
                  </div>
                  {canRecordLive && (
                    <>
                  <div className="nv-mic-select-line">
                    <select
                      className="nv-mic-dropdown"
                      disabled={recUi.active}
                      value={selectedMic}
                      onFocus={() => loadMics(false)}
                      onChange={(e) => setSelectedMic(e.target.value)}
                      title="Pilih Perangkat Mikrofon"
                    >
                      <option value="">Mikrofon Bawaan (Default)</option>
                      {mics.map((mic) => (
                        <option key={mic.deviceId} value={mic.deviceId}>
                          {mic.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="nv-mic-reload-btn"
                      onClick={() => loadMics(true)}
                      disabled={recUi.active}
                      title="Muat ulang daftar mikrofon"
                    >
                      ↻
                    </button>
                  </div>
                  <div className="nv-meter-bar">
                    <div
                      className="nv-meter-fill"
                      style={{
                        width: `${Math.round(recUi.level * 100)}%`,
                        background:
                          recUi.level > 0.85
                            ? "#dc2626"
                            : recUi.level > 0.5
                              ? "#f59e0b"
                              : "#16a34a",
                      }}
                    />
                  </div>
                    </>
                  )}
                </div>
              </div>
              {/* Tanpa HTTPS tombol-tombol ini tidak akan pernah bekerja;
                  menampilkannya hanya membuat orang menekannya lalu bingung. */}
              {canRecordLive && (
              <div className="nv-mic-buttons">
                <button
                  type="button"
                  className="nv-btn-red-record"
                  onClick={handleStartRecord}
                  disabled={proses || recUi.active}
                >
                  <span className="nv-record-dot" /> Rekam
                </button>
                <button
                  type="button"
                  className="nv-btn-icon-sq"
                  onClick={handlePauseResumeRecord}
                  disabled={!recUi.active || recUi.stopping}
                  title={recUi.paused ? "Lanjutkan" : "Jeda"}
                >
                  {recUi.paused ? "▶" : "❚❚"}
                </button>
                <button
                  type="button"
                  className="nv-btn-icon-sq"
                  onClick={handleStopRecord}
                  disabled={!recUi.active || recUi.stopping}
                  title="Selesai dan simpan rekaman"
                >
                  ■
                </button>
              </div>
              )}
              {!canRecordLive && (
                <div className="nv-mic-http-note">
                  Perekaman mikrofon langsung memerlukan koneksi <b>HTTPS</b>. Anda tetap
                  bisa merekam suara di HP lalu mengunggahnya lewat kolom{" "}
                  <b>Unggah File Audio</b>.
                </div>
              )}
            </div>

            {/* File Upload */}
            <div className="nv-upload-card">
              <div className="nv-upload-left-block">
                <div className="nv-upload-icon-bubble">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" x2="12" y1="3" y2="15" />
                  </svg>
                </div>
                <div>
                  <div className="nv-upload-title">Unggah File Audio</div>
                  <div className="nv-upload-subtitle">
                    MP3, M4A, WAV, OGG (Maks 500MB)
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="nv-btn-pilih"
                disabled={proses}
                onClick={() => fileInputRef.current?.click()}
              >
                Pilih
              </button>
              <input
                ref={fileInputRef}
                type="file"
                className="nv-sr-file-input"
                accept="audio/*,video/mp4,.m4a,.mp3,.wav,.webm,.ogg,.oga,.opus,.flac,.aac,.mp4,.mkv"
                multiple
                onChange={handleUploadFiles}
                tabIndex={-1}
                aria-hidden="true"
              />
            </div>
          </div>

          {uploads.length > 0 && (
            <div>
              {uploads.map((u) =>
                u.error ? (
                  <div key={u.id} className="nv-alert-box nv-alert-err">
                    {u.name}: {u.error}
                  </div>
                ) : (
                  <div key={u.id} className="nv-up">
                    <span>
                      {u.name} ({formatBytes(u.size)})
                    </span>
                    <div className="nv-progress nv-progress-sm">
                      <div style={{ width: `${Math.round(u.progress * 100)}%` }} />
                    </div>
                    <span style={{ color: "#64748b", fontSize: 12 }}>
                      {u.progress >= 1
                        ? "Menyimpan…"
                        : `${Math.round(u.progress * 100)}%`}
                    </span>
                  </div>
                ),
              )}
            </div>
          )}

          <div className="nv-recordings-subhead">
            Daftar Rekaman (Diproses Berurutan)
          </div>
          <div>
            {files.length === 0 ? (
              <div
                style={{
                  padding: 16,
                  color: "#94a3b8",
                  fontSize: 13,
                  textAlign: "center",
                  border: "1px dashed #e2e8f0",
                  borderRadius: 8,
                }}
              >
                Belum ada rekaman atau file audio yang diunggah.
              </div>
            ) : (
              files.map((f) => (
                <div key={f.id} className="nv-file-row">
                  <div className="nv-file-left">
                    <button
                      type="button"
                      className="nv-file-play-btn"
                      onClick={() => setPlayingFileId(f.id)}
                      title="Putar audio"
                    >
                      ▶
                    </button>
                    <div>
                      <div className="nv-file-title-line">
                        <span className="nv-file-filename">
                          {f.originalName || f.id}
                        </span>
                        <span className="nv-file-type-pill">
                          {f.kind === "rekaman" ? "Rekaman" : "Unggahan"}
                        </span>
                        {f.status === "merekam" && (
                          <span
                            className="nv-file-type-pill"
                            style={{ background: "#e0f2fe", color: "#0284c7" }}
                          >
                            sedang direkam
                          </span>
                        )}
                      </div>
                      <div className="nv-file-meta-sub">
                        {formatBytes(f.sizeBytes)} &bull;{" "}
                        {formatTimeShort(f.createdAt)} &bull; Oleh{" "}
                        {f.createdBy || "Pengguna"}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {playingFileId && (
            <div id="nvPlayer" style={{ marginTop: 12 }}>
              <audio
                key={playingFileId}
                controls
                autoPlay
                preload="metadata"
                src={`${API}/meetings/${encodeURIComponent(id)}/audio/${encodeURIComponent(
                  playingFileId,
                )}`}
                style={{ width: "100%" }}
              />
            </div>
          )}
        </div>

        {/* Section 2: Konversi Transkrip & Notulen AI (Tanpa ubah model AI) */}
        <div className="nv-sec-card">
          <div className="nv-sec-header" style={{ marginBottom: proses ? 14 : 0 }}>
            <div>
              <div className="nv-sec-title-wrap">
                <span className="nv-step-num">2</span>
                <h2 className="nv-sec-title">Konversi Transkrip &amp; Notulen AI</h2>
              </div>
              <div className="nv-sec-instruction">
                Konversi rekaman atau file audio di atas menjadi transkrip percakapan dan
                ringkasan notulen otomatis.
              </div>
            </div>
            <div id="nvAksiProses">
              {proses ? (
                <button type="button" className="nv-btn-dark-cta" disabled>
                  Sedang Memproses AI…
                </button>
              ) : mn.minutesReviewed ? (
                <button type="button" className="nv-btn-dark-cta" disabled>
                  Notulen Sudah Final
                </button>
              ) : (
                <button
                  type="button"
                  className="nv-btn-dark-cta"
                  onClick={handleStartProcess}
                  disabled={!adaFile || recUi.active}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                  </svg>
                  {mn.hasTranscript ? "Konversi Audio Terbaru" : "Mulai Konversi AI"}
                </button>
              )}
            </div>
          </div>

          {proses && (
            <div>
              <div className="nv-steps">
                {progressSteps.map(([k, label], i) => (
                  <div
                    key={k}
                    className={`nv-step ${
                      i < activeStepIdx ? "done" : i === activeStepIdx ? "active" : ""
                    }`}
                  >
                    <span>{i < activeStepIdx ? "✓" : i + 1}</span>
                    {label}
                  </div>
                ))}
              </div>
              <div className="nv-progress">
                <div style={{ width: `${Math.round((mn.progress || 0) * 100)}%` }} />
              </div>
              <div className="nv-progress-meta">
                <span>
                  <b>{mn.stageLabel || "Menunggu antrean"}</b>
                  {mn.queuePosition ? ` • Antrean ke-${mn.queuePosition}` : ""}
                  {mn.stage
                    ? ` • Tahap ini ${Math.round((mn.stageProgress || 0) * 100)}%`
                    : ""}
                </span>
                <span>
                  {Math.round((mn.progress || 0) * 100)}%{" "}
                  {mn.etaSeconds != null ? `• ${formatEta(mn.etaSeconds)}` : ""}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Hasil Transkrip & Ringkasan Notulen (Lihat & Unduh saja) */}
        <div className="nv-sec-card">
          <div className="nv-tabs-bar">
            <div className="nv-tabs-left">
              <button
                type="button"
                className={`nv-tab-item ${tab === "transkrip" ? "active" : ""}`}
                onClick={() => setTab("transkrip")}
              >
                Transkrip
                <span className="nv-tab-badge-blue">
                  {mn.hasTranscript ? "Selesai" : "Draf"}
                </span>
              </button>
              <button
                type="button"
                className={`nv-tab-item ${tab === "notulen" ? "active" : ""}`}
                onClick={() => setTab("notulen")}
              >
                Ringkasan Notulen
                <span
                  className={
                    mn.minutesError
                      ? "nv-tab-badge-red"
                      : mn.hasMinutes
                        ? "nv-tab-badge-green"
                        : "nv-tab-badge-amber"
                  }
                >
                  {mn.minutesError ? "Gagal" : mn.hasMinutes ? "Selesai" : "Draf"}
                </span>
              </button>
            </div>
            <div className="nv-tabs-meta">
              Durasi {durasiStr}
              {diprosesStr ? ` • Diproses ${diprosesStr}` : ""}
            </div>
          </div>

          <div className="nv-toolbar-row">
            <div className="nv-search-container">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" x2="16.65" y1="21" y2="16.65" />
              </svg>
              <input
                type="text"
                className="nv-search-input"
                placeholder="Cari kata di transkrip..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="nv-toolbar-actions">
              <div className="nv-dropdown-export" ref={exportMenuRef}>
                <button
                  type="button"
                  className="nv-btn-outline-download"
                  onClick={() => setExportOpen((v) => !v)}
                  disabled={!mn.hasTranscript && !mn.hasMinutes}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" x2="12" y1="15" y2="3" />
                  </svg>
                  Unduh Hasil ▾
                </button>
                <div className={`nv-export-menu ${exportOpen ? "show" : ""}`}>
                  {mn.hasTranscript && (
                    <a
                      href="#unduh-txt"
                      onClick={(e) => {
                        e.preventDefault();
                        handleDownloadTranscript();
                      }}
                    >
                      <span>Unduh Transkrip (.txt)</span>
                    </a>
                  )}
                  {mn.hasMinutes && (
                    <>
                      <a
                        href="#unduh-md"
                        onClick={(e) => {
                          e.preventDefault();
                          handleDownloadMarkdown();
                        }}
                      >
                        <span>Unduh Notulen (.md)</span>
                      </a>
                      <a
                        href="#cetak-pdf"
                        onClick={(e) => {
                          e.preventDefault();
                          handlePrintPdf();
                        }}
                      >
                        <span>Cetak / Simpan PDF</span>
                      </a>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div>
            {tab === "transkrip" ? (
              <>
                {mn.transcriptBaru && (
                  <div className="nv-alert-box nv-alert-warn">
                    Transkrip sudah selesai dibuat. Ringkasan notulen sedang disusun oleh
                    AI.
                  </div>
                )}
                {filteredTranscript.length === 0 ? (
                  <div
                    style={{
                      padding: 24,
                      textAlign: "center",
                      color: "#94a3b8",
                      fontSize: "13.5px",
                    }}
                  >
                    {mn.transcript?.length && searchQuery
                      ? `Tidak ditemukan ucapan dengan kata kunci "${searchQuery}".`
                      : "Belum ada transkrip ucapan. Silakan rekam/unggah audio lalu klik Mulai Konversi AI."}
                  </div>
                ) : (
                  <div className="nv-transkrip-box">
                    {filteredTranscript.map((s, idx) => (
                      <div key={idx} className="nv-dialogue-row">
                        <span className="nv-ts-pill">{formatHMS(s.start)}</span>
                        <p className="nv-dialogue-text">
                          {s.speaker ? (
                            <span className="nv-speaker-tag">
                              {spkNames[s.speaker] || s.speaker}:{" "}
                            </span>
                          ) : null}
                          {s.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                {mn.transcriptBaru ? (
                  <div className="nv-alert-box nv-alert-warn">
                    Ringkasan notulen sedang disusun AI dari transkrip terbaru. Halaman
                    ini akan otomatis diperbarui setelah selesai.
                  </div>
                ) : mn.minutesError ? (
                  <div className="nv-alert-box nv-alert-err">{mn.minutesError}</div>
                ) : !mn.hasMinutes ? (
                  <div className="nv-alert-box nv-alert-warn">
                    Ringkasan notulen belum tersedia. Silakan konversi audio rapat atau
                    tunggu pemrosesan selesai.
                  </div>
                ) : !mn.minutesReviewed ? (
                  <div className="nv-alert-box nv-alert-draft">
                    <b>DRAF HASIL AI —</b> Periksa kembali nama, keputusan, PIC, dan
                    tenggat sebelum dokumen dibagikan secara resmi.
                  </div>
                ) : (
                  <div className="nv-alert-box nv-alert-ok">
                    Telah ditinjau
                    {mn.minutesEditedBy ? ` oleh ${mn.minutesEditedBy}` : ""}
                    {mn.minutesEditedAt ? `, ${formatTimeFull(mn.minutesEditedAt)}` : ""}.
                  </div>
                )}
                {mn.hasMinutes && (
                  <article
                    className="nv-md-viewer"
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(mn.minutesMarkdown),
                    }}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            background: toast.type === "error" ? "#dc2626" : "#123B5D",
            color: "#ffffff",
            padding: "11px 22px",
            borderRadius: 999,
            fontSize: "13px",
            fontWeight: 600,
            boxShadow: "0 10px 28px rgba(15, 23, 42, 0.25)",
            zIndex: 10060,
          }}
        >
          {toast.msg}
        </div>
      )}

      {/* Modal QR Khusus Notulen AI */}
      {showQrModal && (
        <NotulenQrModal meeting={m} onClose={() => setShowQrModal(false)} />
      )}
    </div>
  );
}
