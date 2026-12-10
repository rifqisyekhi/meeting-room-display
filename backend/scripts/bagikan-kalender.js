/* ===== BERI AKSES KALENDER KE SEBUAH AKUN GOOGLE ======================
   Dipakai sekali saat menyiapkan booking lewat Google Form: Apps Script
   berjalan atas nama akun pemilik form, dan akun itu harus bisa menulis
   ke kalender ruang rapat. Kalendernya dipegang service account backend,
   bukan akun perorangan, jadi berbaginya tidak bisa lewat tampilan
   Google Calendar biasa — tidak ada yang bisa login sebagai service
   account.

   Jalankan dari folder backend:

     node scripts/bagikan-kalender.js nama@gmail.com

   Tanpa argumen, skrip hanya menampilkan daftar akses yang sudah ada.
   ===================================================================== */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");

const CREDENTIALS_PATH = path.join(__dirname, "../credentials/google-service-account.json");

async function main() {
  const email = (process.argv[2] || "").trim();
  const calendarId = process.env.GOOGLE_CALENDAR_ID;

  if (!calendarId) {
    console.error("GOOGLE_CALENDAR_ID belum diisi di backend/.env");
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

  if (email) {
    /* "writer" sengaja, bukan "owner": Apps Script cuma perlu membuat dan
       mengubah acara. Memberi owner berarti akun itu juga bisa menghapus
       kalendernya dan mengatur siapa saja yang boleh masuk. */
    await calendar.acl.insert({
      calendarId,
      requestBody: { role: "writer", scope: { type: "user", value: email } },
    });
    console.log(`✅ ${email} sekarang bisa membuat & mengubah acara di kalender ini.`);
  }

  const daftar = await calendar.acl.list({ calendarId });
  console.log(`\nAkses pada ${calendarId}:`);
  (daftar.data.items || []).forEach((item) => {
    console.log(`  ${item.role.padEnd(8)} ${item.scope?.type}: ${item.scope?.value || "-"}`);
  });
}

main().catch((err) => {
  const pesan = err?.response?.data?.error?.message || err.message;
  console.error("Gagal: " + pesan);
  if (String(pesan).toLowerCase().includes("forbidden")) {
    console.error(
      "\nService account tampaknya bukan pemilik kalender ini, hanya diberi akses.\n" +
        "Berbaginya harus dilakukan dari akun Google yang membuat kalender tersebut."
    );
  }
  process.exit(1);
});
