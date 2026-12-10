/* ===== FORM PEMINJAMAN RUANG RAPAT -> GOOGLE CALENDAR ==================
   Dipasang di Google Form "Form Peminjaman Ruang Rapat" lewat
   Extensions > Apps Script, dengan trigger "On form submit".

   Kenapa lewat kalender, bukan langsung ke backend: Apps Script berjalan
   di server Google, sementara aplikasi ruang rapat ada di 192.168.221.44
   yang hanya hidup di jaringan internal. Google tidak bisa menjangkau
   alamat itu. Kalender jadi titik temunya — Google menulis ke sana,
   backend yang membacanya dari dalam jaringan.

   Event sengaja dibuat dengan "Status: Menunggu Approval". Backend
   (booking-form.service.js) memantau kalender, menemukan event berstatus
   itu, mendaftarkannya sebagai permohonan, lalu mengirim permintaan
   persetujuan ke WhatsApp atasan. Saat atasan membalas 1/2, backend yang
   menulis balik status ke event ini. Jadi skrip ini hanya mengurus satu
   arah: form -> kalender.

   Format baris deskripsi (Ruang:, Agenda:, Bagian:, ...) bukan hiasan —
   itulah yang dibaca parseDescription() di backend. Mengubah nama label
   di sini akan memutus pembacaannya di sana.
   ===================================================================== */

/* Isi dengan ID kalender yang sama persis dengan GOOGLE_CALENDAR_ID di
   backend/.env. Kalendernya harus dibagikan ke akun Google pemilik form
   ini dengan izin "Membuat perubahan pada acara". */
var ID_KALENDER = "ISI_DENGAN_GOOGLE_CALENDAR_ID";

var ZONA_WAKTU = "Asia/Jakarta";

/* Nama ruangan di form panjang ("Ruang Rapat Besar Biro Keuangan dan
   BMN"), sementara daftar ruangan di aplikasi memakai nama pendek.
   Dipendekkan di sini supaya pengecekan bentrok jadwal di backend
   mengenali ruangan yang sama. */
function ruangPendek(jawaban) {
  var teks = String(jawaban || "").toLowerCase();
  if (teks.indexOf("konsultasi") >= 0) return "Ruang Konsultasi";
  return "Ruang Rapat Besar";
}

/* Judul pertanyaan dicocokkan longgar: Google menyimpan judul apa adanya,
   termasuk spasi atau baris baru yang tidak sengaja terketik saat form
   disusun. Pencocokan ketat akan diam-diam gagal kalau itu terjadi. */
function samaJudul(judul, target) {
  var a = String(judul || "").toLowerCase().replace(/\s+/g, " ").trim();
  var b = String(target || "").toLowerCase().replace(/\s+/g, " ").trim();
  return a === b || a.indexOf(b) === 0;
}

function ambilJawaban(jawaban, judul) {
  for (var i = 0; i < jawaban.length; i++) {
    if (samaJudul(jawaban[i].getItem().getTitle(), judul)) {
      return String(jawaban[i].getResponse() || "").trim();
    }
  }
  return "";
}

/* Form mengirim tanggal sebagai "2026-12-10" dan jam sebagai "08:30".
   Keduanya digabung memakai zona waktu kalender, bukan zona waktu server
   Apps Script, supaya rapat jam 08:30 WIB tidak melompat beberapa jam. */
function keWaktu(tanggal, jam) {
  var t = String(tanggal || "").match(/(\d{4})-(\d{2})-(\d{2})/);
  var j = String(jam || "").match(/(\d{1,2}):(\d{2})/);
  if (!t || !j) return null;

  var tahun = Number(t[1]);
  var bulan = Number(t[2]);
  var hari = Number(t[3]);
  var menitHari = Number(j[1]) * 60 + Number(j[2]);

  /* Tebak dulu sebagai UTC, ukur selisih zona pada tanggal itu, lalu
     koreksi. Cara ini ikut aturan DST kalender kalau suatu saat ID
     kalendernya dipindah ke zona lain. */
  var tebakan = new Date(Date.UTC(tahun, bulan - 1, hari, 0, menitHari));
  var terbaca = Utilities.formatDate(tebakan, ZONA_WAKTU, "yyyy-MM-dd HH:mm");
  var p = terbaca.match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
  var sebagaiUtc = Date.UTC(Number(p[1]), Number(p[2]) - 1, Number(p[3]), Number(p[4]), Number(p[5]));
  var selisih = sebagaiUtc - tebakan.getTime();

  return new Date(tebakan.getTime() - selisih);
}

function onFormSubmit(e) {
  if (!e || !e.response) return;

  var jawaban = e.response.getItemResponses();

  var ruang = ruangPendek(ambilJawaban(jawaban, "Ruang Rapat"));
  var agenda = ambilJawaban(jawaban, "Agenda") || "Rapat";
  var tanggal = ambilJawaban(jawaban, "Tanggal Penggunaan");
  var jamMulai = ambilJawaban(jawaban, "Jam Mulai");
  var jamSelesai = ambilJawaban(jawaban, "Jam Selesai");
  var bagian = ambilJawaban(jawaban, "Bagian") || "-";

  var mulai = keWaktu(tanggal, jamMulai);
  var selesai = keWaktu(tanggal, jamSelesai);

  /* Tanpa waktu yang sah, event tidak boleh dibuat: event tanpa jam akan
     muncul di kalender sebagai acara seharian dan mengunci ruangan. */
  if (!mulai || !selesai) {
    console.error("Jawaban tanggal/jam tidak terbaca: " + tanggal + " " + jamMulai + "-" + jamSelesai);
    return;
  }
  if (selesai <= mulai) {
    console.error("Jam selesai tidak setelah jam mulai: " + jamMulai + "-" + jamSelesai);
    return;
  }

  var kalender = CalendarApp.getCalendarById(ID_KALENDER);
  if (!kalender) {
    console.error("Kalender tidak ditemukan atau belum dibagikan: " + ID_KALENDER);
    return;
  }

  var deskripsi = [
    "Ruang: " + ruang,
    "Agenda: " + agenda,
    "Bagian: " + bagian,
    "Pemesan: " + bagian,
    "Status: Menunggu Approval",
    "Sumber: Google Form",
  ].join("\n");

  kalender.createEvent(agenda + " (" + ruang + ")", mulai, selesai, {
    description: deskripsi,
  });

  console.log("Permohonan dibuat: " + agenda + " | " + ruang + " | " + tanggal + " " + jamMulai + "-" + jamSelesai);
}
