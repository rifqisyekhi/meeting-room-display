/* Satu sumber kebenaran untuk mengakhiri sesi.

   Sebelumnya ada tiga logout dengan daftar kunci berbeda — BookingAccountBar
   dan UserDashboardPage masing-masing 9 kunci, dashboard-app 13 — sehingga
   selalu ada salinan identitas yang lolos. Itu berbahaya karena identitas
   disebar ke enam slot di dua penyimpanan, dan beberapa halaman menyalinnya
   kembali antar slot. Satu sisa saja cukup untuk menghidupkan lagi sesi lama.

   Identitas juga dipegang server lewat cookie bertanda tangan (lihat
   backend/src/middleware/auth.js). Membersihkan penyimpanan peramban tidak
   menyentuh cookie itu, jadi server harus diberi tahu terpisah. */

export const KUNCI_SESI = [
  "isAuthenticated",
  "currentUser",
  "savedAccounts",
  "isAddingAccount",
  "dashboard_isAuthenticated",
  "dashboard_currentUser",
  "dashboard_savedAccounts",
  "dashboard_isAddingAccount",
  "booking_isAuthenticated",
  "booking_currentUser",
  "booking_savedAccounts",
  "booking_isAddingAccount",
];

/* Hapus seluruh jejak sesi di peramban. Dipakai juga oleh alur ganti akun,
   yang perlu membersihkan tanpa memanggil logout server. */
export function bersihkanPenyimpananSesi() {
  [sessionStorage, localStorage].forEach((penyimpanan) => {
    KUNCI_SESI.forEach((kunci) => {
      try {
        penyimpanan.removeItem(kunci);
      } catch {
        // Penyimpanan bisa tidak tersedia di mode privat atau peramban terkunci.
      }
    });
  });
}

export const KUNCI_SESI_BOOKING = [
  "booking_isAuthenticated",
  "booking_currentUser",
  "booking_savedAccounts",
  "booking_isAddingAccount",
];

export function hapusSesiBooking() {
  [sessionStorage, localStorage].forEach((penyimpanan) => {
    KUNCI_SESI_BOOKING.forEach((kunci) => {
      try {
        penyimpanan.removeItem(kunci);
      } catch {
        // Penyimpanan bisa tidak tersedia di mode privat atau peramban terkunci.
      }
    });
  });
}

export function bacaPenggunaAktif() {
  const keys = [
    "dashboard_currentUser",
    "currentUser",
    "booking_currentUser",
  ];
  const storages = [sessionStorage, localStorage];
  for (const penyimpanan of storages) {
    for (const kunci of keys) {
      try {
        const raw = penyimpanan.getItem(kunci);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && (parsed.username || parsed.name || parsed.role)) {
          return parsed;
        }
      } catch {
        // Abaikan entri storage yang tidak valid.
      }
    }
  }
  return null;
}

export function isAdminOrPimpinanUser(user) {
  if (!user || typeof user !== "object") return false;
  const role = String(user.role || "").trim().toLowerCase();
  const uname = String(user.username || "").trim().toLowerCase();
  const isRegularUserRole = !role || role === "user" || role === "staff" || role === "pegawai";
  return (
    !isRegularUserRole ||
    role.includes("admin") ||
    role.includes("pimpinan") ||
    role.includes("approval") ||
    uname === "admin" ||
    uname.includes("approval") ||
    uname.includes("pimpinan")
  );
}

/* Akhiri sesi sepenuhnya: cookie server dulu, baru penyimpanan peramban.

   Server didahulukan dan ditunggu, supaya saat halaman berikutnya memanggil
   API, cookienya sudah tidak berlaku. Kalau permintaannya gagal — server mati,
   jaringan putus — pembersihan peramban tetap jalan: lebih baik sesi lokal
   hilang daripada pengguna mengira dirinya sudah keluar padahal belum. */
export async function logoutPenuh() {
  try {
    await fetch("/api/dashboard/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // Diabaikan dengan sengaja; lihat alasannya di atas.
  }
  bersihkanPenyimpananSesi();
}
