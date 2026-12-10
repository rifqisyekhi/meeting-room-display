# Booking ruang rapat lewat Google Form

Pengaturan sementara, dipakai selama akun login untuk pegawai belum dibuka.
Pemesanan masuk lewat Google Form, bukan lewat form di aplikasi.

## Kenapa lewat kalender

Google Apps Script berjalan di server Google, sedangkan aplikasi ruang rapat
ada di `192.168.221.44` yang hanya hidup di jaringan internal. Google tidak
bisa menghubungi alamat itu, jadi form tidak mungkin menembak backend
langsung. Google Calendar jadi titik temunya: Google menulis ke sana,
backend membacanya dari dalam jaringan.

```
Google Form ──Apps Script──> Google Calendar ──pemantau──> Backend
                                    ^                         │
                                    │                 daftarkan permohonan,
                        event dibuat setelah           lalu CABUT eventnya
                        atasan menyetujui                     │
                                    │                         v
                                    └──────────────  WhatsApp atasan
                                                        balas 1 / 2
```

Kalender hanya berisi jadwal yang **sudah disetujui**. Event yang ditulis
Apps Script dicabut lagi oleh pemantau begitu permohonannya terdaftar — ia
cuma kurir, bukan tempat menyimpan. Jadi papan TV dan siapa pun yang melihat
kalender tidak pernah memajang jadwal yang belum tentu jadi.

Celahnya paling lama satu putaran pantau (bawaan 60 detik). Untuk menutupnya
dari sisi papan, event berstatus menunggu juga disaring di `calendar.service`
sebelum sampai ke layar.

Persetujuan tetap berjalan seperti sebelumnya. Yang berubah hanya dari mana
permohonan itu datang.

## Pemasangan

1. Buka form di Google Forms, lalu **Extensions → Apps Script**.
2. Ganti seluruh isi `Code.gs` dengan isi [`Kode.gs`](Kode.gs).
3. Isi `ID_KALENDER` dengan nilai yang sama persis dengan `GOOGLE_CALENDAR_ID`
   di `backend/.env`.
4. Bagikan kalender itu ke akun Google pemilik form dengan izin
   **"Membuat perubahan pada acara"**. Tanpa ini skrip gagal diam-diam.
5. Di Apps Script, buka **Triggers** (ikon jam) → **Add Trigger**:
   - Function: `onFormSubmit`
   - Event source: **From form**
   - Event type: **On form submit**
6. Jalankan sekali manual supaya Google meminta izin akses kalender, lalu
   setujui.

## Yang dibaca backend

Skrip menulis deskripsi event dengan format baris berikut, dan itulah yang
dibaca `parseDescription()` di `backend/src/services/dashboard.service.js`:

```
Ruang: Ruang Rapat Besar
Agenda: Rapat Koordinasi Anggaran
Bagian: AKLAP
Pemesan: AKLAP
Status: Menunggu Approval
Sumber: Google Form
```

Mengubah nama label di skrip akan memutus pembacaannya di backend.

Nama ruangan sengaja dipendekkan dari pilihan di form ("Ruang Rapat Besar
Biro Keuangan dan BMN" → "Ruang Rapat Besar") supaya pengecekan bentrok
jadwal mengenalinya sebagai ruangan yang sama dengan daftar ruangan di
aplikasi.

## Sisi backend

`backend/src/services/booking-form.service.js` memantau kalender tiap
`BOOKING_FORM_POLL_SECONDS` detik (bawaan 120). Permohonan baru didaftarkan
ke store lebih dulu, baru dikabarkan ke WhatsApp — kalau urutannya dibalik
dan pendaftaran gagal, atasan menerima permohonan yang tidak bisa ia setujui.

Form tidak mengecek ketersediaan ruangan, jadi permohonan bisa bentrok
dengan jadwal yang sudah ada. Yang bentrok tidak didaftarkan; atasan dikabari
lewat WhatsApp bahwa permohonan itu perlu ditangani manual.

Matikan dengan `BOOKING_FORM_POLL=0` saat booking kembali lewat aplikasi.
