const express = require("express");
const router = express.Router();

const { bacaSesi, wajibPeran } = require("../middleware/auth");
const dashboardService = require("../services/dashboard.service");
const notulen = require("../services/notulen.service");
const perekam = require("../services/perekam.service");

/* Fitur Notulen AI (rekam/unggah audio, konversi default, lihat & unduh hasil)
   dapat diakses langsung via scan QR / barcode rapat tanpa wajib login.
   Tindakan sensitif seperti pengaturan model AI, mode perekam ruangan,
   penyuntingan manual, klasifikasi, dan penghapusan tetap dikunci khusus Admin. */
router.use(bacaSesi);

const khususAdmin = wajibPeran("Admin");

/* Halaman Notulen AI kini terbuka tanpa login supaya peserta rapat bisa
   langsung memakainya setelah memindai QR di ruangan. Yang ikut terbuka
   bukan cuma halamannya, tapi seluruh rute baca di bawah ini — jadi isi
   rapat harus disaring klasifikasi, bukan sekadar mengandalkan rute yang
   sulit ditebak.

   Kolom classification default-nya RAHASIA (lihat db.js), dan hanya admin
   yang bisa menandainya BIASA. Aturannya: tamu boleh melihat identitas
   rapat dan mengunggah audio, tapi transkrip, notulen, dan berkas audio
   hanya terbuka untuk rapat BIASA. Admin yang login tidak terkena saringan.

   Mengunggah tetap bebas karena menambah tidak membocorkan apa pun, dan
   itulah inti fiturnya: peserta merekam, admin yang menilai hasilnya. */
function tamuTerbatas(req) {
  return !req.user;
}

async function isiBolehDibaca(req) {
  if (!tamuTerbatas(req)) return true;
  const ringkas = await notulen.statusRingan(req.rapat.id);
  return (ringkas?.classification || "RAHASIA") === "BIASA";
}

const PESAN_TERTUTUP =
  "Rapat ini berklasifikasi Penting/Rahasia, jadi isinya tidak dibuka untuk umum. "
  + "Masuk sebagai Admin bila Anda berhak membukanya.";

async function wajibBiasaUntukTamu(req, res, next) {
  try {
    if (await isiBolehDibaca(req)) return next();
    res.status(403).json({ success: false, error: PESAN_TERTUTUP });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

notulen.mulaiPemantauJob();

function apakahAdmin(req) {
  return String(req.user?.r || "").toLowerCase() === "admin";
}

function namaPengguna(req) {
  return req.user?.n || req.user?.u || "Peserta Rapat";
}

/* Bungkus rute async agar error berstatus (galat) dikirim apa adanya dan
   error tak terduga tidak membuat permintaan menggantung. */
function rute(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      const kode = err.statusCode || 500;
      if (kode >= 500 && kode !== 503) console.warn("[Notulen]", err);
      if (!res.headersSent) {
        res.status(kode).json({
          success: false,
          error: kode === 500 ? `Terjadi kesalahan pada server: ${err.message}` : err.message,
          ...(err.expectedSeq !== undefined ? { expectedSeq: err.expectedSeq } : {}),
        });
      }
    }
  };
}

/* Muat rapat dari :id. Penyimpanan selalu memakai meeting.id kanonik, bukan
   ID dari URL (bisa berupa ID Google Calendar). */
async function muatRapat(req, res, next) {
  try {
    const meeting = await dashboardService.getMeetingById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ success: false, error: "Rapat tidak ditemukan." });
    }
    req.rapat = meeting;
    const rooms = dashboardService.readStore().rooms || [];
    req.ruangan = rooms.find((r) => r.name === (meeting.room || meeting.roomName)) || null;
    next();
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

router.get("/status-ai", rute(async (_req, res) => {
  res.json({ success: true, ai: await notulen.statusServiceAI() });
}));

// Pilihan model transkripsi (Whisper) & notulen (Ollama) khusus pengaturan Admin.
router.get("/models", khususAdmin, rute(async (_req, res) => {
  res.json({ success: true, ...(await notulen.daftarModel()) });
}));

// ---- Perekam otomatis ruang rapat (pemasangan & pemantauan perangkat - khusus Admin) ----
router.get("/perekam", khususAdmin, rute(async (_req, res) => {
  res.json({ success: true, ...(await perekam.daftarPerangkat()) });
}));

router.post("/perekam", khususAdmin, rute(async (req, res) => {
  res.status(201).json({ success: true, ...(await perekam.buatPerangkat(req.body || {}, namaPengguna(req))) });
}));

router.post("/perekam/:id/kode", khususAdmin, rute(async (req, res) => {
  res.json({ success: true, ...(await perekam.kodeUlang(req.params.id)) });
}));

router.delete("/perekam/:id", khususAdmin, rute(async (req, res) => {
  await perekam.cabutPerangkat(req.params.id);
  res.json({ success: true });
}));

router.get("/meetings/:id", muatRapat, rute(async (req, res) => {
  const data = await notulen.ringkasan(req.rapat.id);

  /* Tamu pada rapat non-BIASA tetap mendapat identitas rapat supaya halaman
     bisa tampil dan tombol unggah tetap berguna; yang dicabut hanya isinya. */
  if (!(await isiBolehDibaca(req)) && data.minutes) {
    /* Dikosongkan, bukan dihapus: halaman membaca medan ini apa adanya,
       dan bentuk yang hilang membuatnya pecah alih-alih tampil kosong. */
    data.minutes.transcript = [];
    data.minutes.speakers = {};
    data.minutes.minutesMarkdown = "";
    data.minutes.hasTranscript = false;
    data.minutes.hasMinutes = false;
    data.minutes.isiDisembunyikan = true;
    data.minutes.alasanDisembunyikan = PESAN_TERTUTUP;
  }

  res.json({
    success: true,
    meeting: {
      id: req.rapat.id,
      title: req.rapat.title,
      agenda: req.rapat.agenda || "",
      room: req.rapat.room || req.rapat.roomName || "",
      location: req.ruangan?.location || "",
      date: req.rapat.date,
      start: req.rapat.start,
      end: req.rapat.end,
      status: req.rapat.status,
      requester: req.rapat.requester,
      attendees: Array.isArray(req.rapat.attendees) ? req.rapat.attendees : [],
    },
    ...data,
  });
}));

// Status ringan untuk polling progress (tanpa transkrip & notulen).
router.get("/meetings/:id/status", muatRapat, rute(async (req, res) => {
  res.json({ success: true, minutes: await notulen.statusRingan(req.rapat.id) });
}));

// ---- Perekaman di browser: sesi → potongan berurutan → selesai ----
router.post("/meetings/:id/recordings", muatRapat, rute(async (req, res) => {
  const file = await notulen.mulaiSesiRekam(req.rapat.id, req.body || {}, namaPengguna(req));
  res.status(201).json({ success: true, file });
}));

router.put(
  "/meetings/:id/recordings/:fileId/chunks/:seq",
  express.raw({ type: () => true, limit: "10mb" }),
  muatRapat,
  rute(async (req, res) => {
    const hasil = await notulen.tambahPotongan(req.rapat.id, req.params.fileId, Number(req.params.seq), req.body);
    res.json({ success: true, ...hasil });
  }),
);

router.post("/meetings/:id/recordings/:fileId/finish", muatRapat, rute(async (req, res) => {
  res.json({ success: true, file: await notulen.selesaiRekam(req.rapat.id, req.params.fileId) });
}));

// ---- Unggah file audio yang sudah ada (dialirkan ke disk) ----
router.post("/meetings/:id/audio", muatRapat, rute(async (req, res) => {
  const file = await notulen.simpanUnggahan(req.rapat.id, req, namaPengguna(req));
  res.status(201).json({ success: true, file });
}));

router.get("/meetings/:id/audio/:fileId", muatRapat, wajibBiasaUntukTamu, rute(async (req, res) => {
  const { abs, file } = await notulen.pathFileUntukDiputar(req.rapat.id, req.params.fileId);
  if (file.mime_type) res.type(file.mime_type);
  res.sendFile(abs, { dotfiles: "deny" }, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ success: false, error: "File audio tidak ditemukan di disk." });
    }
  });
}));

router.delete("/meetings/:id/audio/:fileId", khususAdmin, muatRapat, rute(async (req, res) => {
  await notulen.hapusFile(req.rapat.id, req.params.fileId);
  res.json({ success: true });
}));

// ---- Pemrosesan ----
router.post("/meetings/:id/process", muatRapat, rute(async (req, res) => {
  if (!apakahAdmin(req)) {
    const cur = await notulen.statusRingan(req.rapat.id);
    if (cur?.minutesReviewed) {
      return res.status(403).json({
        success: false,
        error: "Notulen rapat ini sudah ditinjau final dan tidak dapat diproses ulang oleh pengguna.",
      });
    }
  }
  const opsi = apakahAdmin(req) ? (req.body || {}) : {};
  const minutes = await notulen.mulaiProses(req.rapat, req.ruangan, opsi, namaPengguna(req));
  res.json({ success: true, minutes });
}));

router.post("/meetings/:id/regenerate", khususAdmin, muatRapat, rute(async (req, res) => {
  const minutes = await notulen.buatUlangNotulen(req.rapat, req.ruangan, req.body || {}, namaPengguna(req));
  res.json({ success: true, minutes });
}));

router.post("/meetings/:id/cancel", khususAdmin, muatRapat, rute(async (req, res) => {
  await notulen.batalkanProses(req.rapat.id);
  res.json({ success: true });
}));

// ---- Penyuntingan & Penghapusan (khusus Admin) ----
router.put("/meetings/:id/speakers", khususAdmin, muatRapat, rute(async (req, res) => {
  const speakers = await notulen.simpanNamaPembicara(req.rapat.id, req.body?.speakers);
  res.json({ success: true, speakers });
}));

router.put("/meetings/:id/minutes", khususAdmin, muatRapat, rute(async (req, res) => {
  const minutes = await notulen.simpanNotulen(req.rapat.id, req.body || {}, namaPengguna(req));
  res.json({ success: true, minutes });
}));

router.put("/meetings/:id/classification", khususAdmin, muatRapat, rute(async (req, res) => {
  const minutes = await notulen.aturKlasifikasi(req.rapat.id, req.body?.classification, namaPengguna(req));
  res.json({ success: true, minutes });
}));

router.delete("/meetings/:id/minutes", khususAdmin, muatRapat, rute(async (req, res) => {
  await notulen.hapusHasil(req.rapat.id);
  res.json({ success: true });
}));

router.get("/meetings/:id/minutes.md", muatRapat, wajibBiasaUntukTamu, rute(async (req, res) => {
  const md = await notulen.ambilMarkdown(req.rapat.id);
  const nama = `Notulen - ${req.rapat.title || "Rapat"} - ${req.rapat.date || ""}`
    .replace(/[\\/:*?"<>|]+/g, " ").trim();
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(nama)}.md`);
  res.send(md);
}));

module.exports = router;
