const express = require("express");
const router = express.Router();

const { getTodayEvents, getUpcomingEvents, getYearSummary } = require("../services/calendar.service");

/* Masa peralihan: dua form peminjaman menulis ke dua kalender berbeda. Yang
   lama ke kalender milik akun atasan, yang baru ke kalender akun Tata Usaha.
   Layar TV perlu bisa menampilkan keduanya bergantian tanpa menyunting .env
   dan me-restart backend, jadi sumbernya dipilih lewat ?sumber=lama.

   Kalau GOOGLE_CALENDAR_ID_LAMA belum diisi, permintaan "lama" sengaja
   TIDAK jatuh kembali ke kalender baru: diam-diam menampilkan jadwal yang
   salah jauh lebih berbahaya daripada menampilkan kosong, karena orang
   akan mengira ruangannya bebas padahal sudah dipesan. */
function idKalender(req) {
  const minta = String(req.query.sumber || "").toLowerCase();
  if (minta === "lama") return process.env.GOOGLE_CALENDAR_ID_LAMA || "";
  return process.env.GOOGLE_CALENDAR_ID || "";
}

/* Dipakai layar TV untuk memutuskan perlu tidaknya menampilkan tombol
   penukar: tombol yang hanya bisa menghasilkan layar kosong lebih baik
   tidak ada sama sekali. */
router.get("/sumber", (_req, res) => {
  res.json({
    baruTersedia: Boolean(process.env.GOOGLE_CALENDAR_ID),
    lamaTersedia: Boolean(process.env.GOOGLE_CALENDAR_ID_LAMA),
  });
});

router.get("/today", async (req, res) => {
  try {
    const events = await getTodayEvents(idKalender(req));
    res.json(events);
  } catch (err) {
    console.error("Calendar /today error:", err.message);
    res.json({ ruangRapatBesar: [], ruangKonsultasi: [] });
  }
});

router.get("/upcoming", async (req, res) => {
  try {
    const events = await getUpcomingEvents(idKalender(req));
    res.json(events);
  } catch (err) {
    console.error("Calendar /upcoming error:", err.message);
    res.json({ ruangRapatBesar: [], ruangKonsultasi: [] });
  }
});

router.get("/summary/year", async (req, res) => {
  try {
    const calendarId = idKalender(req);
    if (!calendarId) {
      throw new Error("Kalender untuk sumber ini belum dikonfigurasi di backend/.env");
    }

    res.json(await getYearSummary(calendarId));
  } catch (err) {
    console.error("Calendar /summary/year error:", err.message);
    res.json({
      year: new Date().getFullYear(),
      totalMeeting: 0,
      totalDurationMinutes: 0,
      utilization: 0,
    });
  }
});

module.exports = router;
