/* ===== SALIN ISI KALENDER KE KALENDER LAIN ============================
   Dipakai saat memindahkan kepemilikan kalender ruang rapat ke akun
   Google milik unit sendiri. Kalender lama dibuat oleh akun perorangan,
   sehingga tidak bisa dibagikan dari sisi backend — service account
   hanya dititipi akses, bukan pemiliknya. Daripada bergantung pada akun
   itu selamanya, isinya disalin ke kalender baru yang dibuat dan
   dimiliki akun unit.

   Menyalin, bukan memindahkan. Kalender lama ditinggalkan apa adanya
   sebagai cadangan; kalau hasil salinannya meleset, tidak ada yang
   hilang dan penggantian GOOGLE_CALENDAR_ID tinggal dibatalkan.

   Jalankan dari folder backend:

     node scripts/salin-kalender.js <id-kalender-tujuan>

   Sumbernya diambil dari GOOGLE_CALENDAR_ID di .env. Kalender tujuan
   harus sudah dibagikan ke service account dengan izin menulis.

   Aman diulang: tiap salinan menyimpan id event asalnya, dan event yang
   sudah pernah disalin dilewati.
   ===================================================================== */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");

const CREDENTIALS_PATH = path.join(__dirname, "../credentials/google-service-account.json");
const PENANDA = "disalinDari";

async function semuaEvent(calendar, calendarId) {
  const hasil = [];
  let pageToken;
  do {
    const r = await calendar.events.list({
      calendarId,
      maxResults: 2500,
      showDeleted: false,
      /* singleEvents dibiarkan false supaya rapat berulang tersalin
         sebagai satu aturan pengulangan, bukan berpuluh salinan. */
      singleEvents: false,
      pageToken,
    });
    hasil.push(...(r.data.items || []));
    pageToken = r.data.nextPageToken;
  } while (pageToken);
  return hasil;
}

async function main() {
  const tujuan = (process.argv[2] || "").trim();
  const sumber = process.env.GOOGLE_CALENDAR_ID;

  if (!sumber) {
    console.error("GOOGLE_CALENDAR_ID belum diisi di backend/.env");
    process.exit(1);
  }
  if (!tujuan) {
    console.error("Pemakaian: node scripts/salin-kalender.js <id-kalender-tujuan>");
    process.exit(1);
  }
  if (tujuan === sumber) {
    console.error("Kalender tujuan sama dengan sumber — berhenti.");
    process.exit(1);
  }
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    console.error("Kredensial tidak ditemukan di " + CREDENTIALS_PATH);
    process.exit(1);
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: CREDENTIALS_PATH,
    scopes: ["https://www.googleapis.com/auth/calendar"],
  });
  const calendar = google.calendar({ version: "v3", auth });

  console.log(`Sumber : ${sumber}`);
  console.log(`Tujuan : ${tujuan}\n`);

  const asal = await semuaEvent(calendar, sumber);
  const sudahAda = await semuaEvent(calendar, tujuan);

  const pernahDisalin = new Set(
    sudahAda
      .map((e) => e.extendedProperties?.private?.[PENANDA])
      .filter(Boolean)
  );

  let disalin = 0;
  let dilewati = 0;
  let gagal = 0;

  for (const e of asal) {
    if (e.status === "cancelled") continue;
    if (e.recurringEventId) continue; // bagian dari rangkaian; aturannya sudah ikut tersalin
    if (pernahDisalin.has(e.id)) {
      dilewati++;
      continue;
    }

    try {
      await calendar.events.insert({
        calendarId: tujuan,
        requestBody: {
          summary: e.summary,
          description: e.description,
          location: e.location,
          start: e.start,
          end: e.end,
          recurrence: e.recurrence,
          transparency: e.transparency,
          visibility: e.visibility,
          colorId: e.colorId,
          /* Peserta sengaja tidak dibawa: menyalinnya membuat Google
             mengirim undangan ulang ke semua orang untuk rapat yang
             sudah lama lewat. */
          extendedProperties: { private: { [PENANDA]: e.id } },
        },
      });
      disalin++;
      console.log(`  + ${e.start?.dateTime || e.start?.date || "-"}  ${e.summary || "(tanpa judul)"}`);
    } catch (err) {
      gagal++;
      console.warn(`  ! gagal: ${e.summary || e.id} — ${err?.response?.data?.error?.message || err.message}`);
    }
  }

  console.log(`\nSelesai. Disalin ${disalin}, dilewati ${dilewati} (sudah pernah), gagal ${gagal}.`);
  if (disalin > 0) {
    console.log(
      `\nLangkah berikutnya: ganti GOOGLE_CALENDAR_ID di backend/.env menjadi\n  ${tujuan}\nlalu pm2 restart meeting-room-8003.`
    );
  }
}

main().catch((err) => {
  const pesan = err?.response?.data?.error?.message || err.message;
  console.error("Gagal: " + pesan);
  if (String(pesan).toLowerCase().includes("not found")) {
    console.error("\nKalender tujuan belum dibagikan ke service account, atau ID-nya salah.");
  }
  process.exit(1);
});
