/* ===== BOOKING LEWAT GOOGLE FORM ======================================
   Selama belum ada akun login untuk pegawai, pemesanan ruang rapat
   dilakukan lewat Google Form. Form itu menulis event ke Google Calendar
   (lihat google-form/Kode.gs) dengan "Status: Menunggu Approval".

   Berkas ini bagian yang memandang dari sisi dalam: tiap beberapa menit
   membaca kalender, menemukan permohonan baru, mendaftarkannya ke store
   seperti pemesanan dari web, lalu meminta persetujuan atasan lewat
   WhatsApp. Setelah terdaftar, sisanya sudah ditangani kode yang ada —
   balasan 1/2 masuk ke handleApproverReply, yang memanggil saveMeeting
   dan menulis balik statusnya ke event kalender yang sama.

   Kenapa harus didaftarkan ke store dan tidak cukup membaca kalender:
   handleApproverReply mencari rapat di readStore().meetings. Permohonan
   yang hanya ada di kalender akan dijawab "tidak ditemukan" saat atasan
   membalas.

   Kenapa penanda "sudah dikirim" disimpan di store dan bukan di memori:
   whatsapp.service punya penjaga notifikasi ganda, tapi umurnya 60 detik
   dan hilang saat proses restart. Pemantau yang berjalan tiap beberapa
   menit akan menembus penjaga itu dan membanjiri atasan dengan pesan
   yang sama.
   ===================================================================== */

const dashboardService = require("./dashboard.service");
const whatsappService = require("./whatsapp.service");

const UMUR_PENANDA_HARI = 120;

function aktif() {
  return String(process.env.BOOKING_FORM_POLL || "1").trim() !== "0";
}

function sudahLewat(meeting) {
  const akhir = new Date(`${meeting.date}T${meeting.end || "23:59"}:00`);
  return !Number.isNaN(akhir.getTime()) && akhir.getTime() < Date.now();
}

function menungguApproval(status) {
  const s = String(status || "").toLowerCase().trim();
  return s.includes("menunggu") || s === "pending";
}

/* Buang penanda yang rapatnya sudah lama lewat, supaya store tidak
   tumbuh tanpa batas. Tidak dibuang terlalu cepat: penanda yang hilang
   berarti permohonan lama dikirim ulang ke WhatsApp atasan. */
function bersihkanPenanda(penanda) {
  const batas = Date.now() - UMUR_PENANDA_HARI * 24 * 60 * 60 * 1000;
  Object.keys(penanda).forEach((id) => {
    const waktu = Date.parse(penanda[id]);
    if (!Number.isNaN(waktu) && waktu < batas) delete penanda[id];
  });
  return penanda;
}

function tandai(googleId, catatan) {
  const store = dashboardService.readStore();
  const penanda = bersihkanPenanda(store.formBookingNotified || {});
  penanda[String(googleId)] = new Date().toISOString();
  store.formBookingNotified = penanda;
  if (catatan) {
    store.formBookingCatatan = store.formBookingCatatan || {};
    store.formBookingCatatan[String(googleId)] = catatan;
  }
  dashboardService.writeStore(store);
}

async function pantauSekali() {
  if (!aktif()) return;

  const hasil = await dashboardService.getGoogleCalendarEvents();
  if (!hasil || !hasil.success) return;

  const store = dashboardService.readStore();
  const penanda = store.formBookingNotified || {};
  const tersimpan = store.meetings || [];

  const baru = (hasil.meetings || []).filter((m) => {
    if (!m.googleId) return false;
    if (penanda[String(m.googleId)]) return false;
    if (!menungguApproval(m.status)) return false;
    if (sudahLewat(m)) return false;
    /* Permohonan dari web sudah dikabarkan saat disimpan; yang dicari di
       sini hanya yang belum dikenal store. */
    return !tersimpan.some(
      (s) =>
        String(s.id) === String(m.googleId) ||
        String(s.googleId || "") === String(m.googleId)
    );
  });

  for (const meeting of baru) {
    /* Didaftarkan dulu, baru dikabarkan. Kalau urutannya dibalik dan
       pendaftaran gagal, atasan menerima permohonan yang tidak bisa ia
       setujui karena rapatnya tidak ada di store. */
    try {
      await dashboardService.saveMeeting({
        id: meeting.googleId,
        googleId: meeting.googleId,
        title: meeting.title,
        requester: meeting.requester,
        bookedBy: meeting.bookedBy,
        room: meeting.room,
        date: meeting.date,
        start: meeting.start,
        end: meeting.end,
        status: "Menunggu Approval",
        participants: meeting.participants,
        desc: meeting.desc,
      });
    } catch (err) {
      /* Paling sering: jadwalnya bentrok dengan rapat lain. Form tidak
         mengecek ketersediaan, jadi ini wajar terjadi. Ditandai supaya
         tidak dicoba terus tiap siklus, dan atasan dikabari agar bisa
         menghubungi pemesan. */
      console.warn(`[booking-form] gagal mendaftarkan ${meeting.googleId}: ${err.message}`);
      tandai(meeting.googleId, `gagal: ${err.message}`);
      await whatsappService
        .kirimKeAtasan(
          `⚠️ *Permohonan dari Google Form tidak bisa didaftarkan*\n\n` +
            `📌 *Agenda:* ${meeting.title}\n` +
            `🏢 *Ruangan:* ${meeting.room}\n` +
            `📅 *Waktu:* ${meeting.date} (${meeting.start} - ${meeting.end} WIB)\n` +
            `👤 *Bagian:* ${meeting.requester}\n\n` +
            `*Sebab:* ${err.message}\n\n` +
            `Permohonan ini perlu ditangani manual — hubungi pemesan atau ` +
            `perbaiki jadwalnya langsung di dashboard.`
        )
        .catch(() => {});
      continue;
    }

    tandai(meeting.googleId);

    /* Event dicabut dari kalender setelah permohonannya terdaftar.
       Kalender hanya boleh berisi jadwal yang sudah disetujui — papan TV
       dan kalender bersama membacanya sebagai jadwal yang pasti. Saat
       atasan menyetujui, saveMeeting membuat eventnya kembali.

       googleId di store ikut dikosongkan. Kalau dibiarkan, persetujuan
       nanti akan mencoba menambal event yang sudah dihapus, dan Google
       bisa menghidupkan kembali event yang dibatalkan alih-alih membuat
       yang baru. */
    if (await dashboardService.hapusEventKalender(meeting.googleId)) {
      const store2 = dashboardService.readStore();
      const tersimpanBaru = (store2.meetings || []).find(
        (m) => String(m.id) === String(meeting.googleId)
      );
      if (tersimpanBaru) {
        tersimpanBaru.googleId = null;
        dashboardService.writeStore(store2);
      }
    }

    await whatsappService
      .sendNotificationToApprovers({
        ...meeting,
        id: meeting.googleId,
        status: "Menunggu Approval",
        /* Form tidak menanyakan jumlah peserta. Yang tidak ditanyakan
           tidak disodorkan sebagai fakta kepada atasan yang sedang
           memutuskan — barisnya dibuang, bukan diisi angka bawaan. */
        participants: meeting.pesertaTertulis ? meeting.participants : null,
      })
      .catch((err) =>
        console.warn(`[booking-form] gagal mengabari atasan untuk ${meeting.googleId}:`, err.message)
      );

    console.log(
      `📝 [booking-form] permohonan dari Google Form didaftarkan: ${meeting.title} (${meeting.room}, ${meeting.date} ${meeting.start})`
    );
  }
}

let timer = null;
function mulaiPemantau() {
  if (timer || !aktif()) return;
  const jeda = Math.max(Number(process.env.BOOKING_FORM_POLL_SECONDS) || 60, 30) * 1000;
  timer = setInterval(() => pantauSekali().catch(() => {}), jeda);
  if (timer.unref) timer.unref();
  console.log(`📝 [booking-form] pemantau Google Form aktif, tiap ${jeda / 1000} detik.`);
}

module.exports = { mulaiPemantau, pantauSekali };
