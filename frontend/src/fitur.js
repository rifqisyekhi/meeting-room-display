/* Saklar fitur yang belum diluncurkan.
 *
 * Keduanya sudah jalan dan tetap terpasang di backend — yang disembunyikan
 * hanya pintu masuknya di layar. Jadi data rapat, transkrip, dan notulen
 * yang sudah ada tidak hilang, dan menyalakannya kembali cukup mengubah
 * false menjadi true di sini lalu membangun ulang frontend.
 *
 * Dashboard lama (frontend/public/dashboard-app) tidak ikut proses build,
 * jadi ia punya salinan saklar sendiri di js/fitur.js. Ubah keduanya.
 */
export const FITUR = {
  qrPresensiMandiri: false,
  notulenAi: false,
};

export const ADA_QR_RAPAT = FITUR.qrPresensiMandiri || FITUR.notulenAi;
