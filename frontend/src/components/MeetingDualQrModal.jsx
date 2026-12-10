import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useLockScroll } from "../utils/scrollLock";
import "./MeetingDualQrModal.css";

export default function MeetingDualQrModal({ meeting, formattedDate, onClose }) {
  const [copiedTarget, setCopiedTarget] = useState("");
  useLockScroll(Boolean(meeting));

  if (!meeting) return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const passUrl = `${origin}/meeting/${encodeURIComponent(meeting.id)}`;
  const notulenUrl = `${origin}/meeting/${encodeURIComponent(meeting.id)}/notulen`;

  const title = meeting.title || meeting.agenda || "Rapat";
  const room = meeting.room || meeting.roomName || "Ruang Rapat";
  const start = meeting.start || meeting.startTime || "09:00";
  const end = meeting.end || meeting.endTime || "10:00";
  const dateDisplay = formattedDate || meeting.date || "-";
  const timeStr = `${start} - ${end} WIB`;

  const copyUrl = (url, key) => {
    navigator.clipboard?.writeText(url);
    setCopiedTarget(key);
    setTimeout(() => {
      setCopiedTarget((prev) => (prev === key ? "" : prev));
    }, 2000);
  };

  const handlePrintBoth = () => {
    const passSvg = document.getElementById("mdqm-svg-pass")?.innerHTML || "";
    const notulenSvg = document.getElementById("mdqm-svg-notulen")?.innerHTML || "";
    const win = window.open("", "_blank", "width=820,height=680");
    if (!win) {
      window.print();
      return;
    }
    const esc = (s) =>
      String(s ?? "").replace(
        /[&<>"']/g,
        (c) =>
          ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c],
      );
    win.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8">
      <title>QR Rapat - ${esc(title)}</title>
      <style>
        body { font-family: 'Poppins', Arial, sans-serif; text-align: center; padding: 28px 24px; color: #0f172a; }
        h1 { font-size: 22px; margin: 0 0 6px; color: #123B5D; }
        .meta { font-size: 13px; color: #475569; margin-bottom: 24px; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; max-width: 720px; margin: 0 auto; }
        .card { border: 2px solid #cbd5e1; border-radius: 18px; padding: 20px 16px; }
        .tag { display: inline-block; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 999px; margin-bottom: 8px; }
        .tag-pass { background: #dcfce7; color: #15803d; }
        .tag-notulen { background: #ede9fe; color: #5b21b6; }
        h2 { font-size: 16px; margin: 0 0 6px; color: #123B5D; }
        p { font-size: 12px; color: #475569; margin: 0 0 14px; line-height: 1.45; }
        .qr { display: inline-block; padding: 10px; border: 1px solid #e2e8f0; border-radius: 14px; margin-bottom: 10px; }
        .url { font-family: monospace; font-size: 10px; color: #64748b; word-break: break-all; }
      </style></head><body>
      <h1>${esc(title)}</h1>
      <div class="meta">${esc(room)} &bull; ${esc(dateDisplay)} (${esc(timeStr)})</div>
      <div class="grid">
        <div class="card">
          <div class="tag tag-pass">QR PASS &amp; PRESENSI</div>
          <h2>Presensi &amp; Check-In Mandiri</h2>
          <p>Scan untuk mengisi daftar hadir peserta serta Check-In / Check-Out ruangan.</p>
          <div class="qr">${passSvg}</div>
          <div class="url">${esc(passUrl)}</div>
        </div>
        <div class="card">
          <div class="tag tag-notulen">QR KHUSUS NOTULEN AI</div>
          <h2>Tools Notulen AI</h2>
          <p>Scan (wajib login akun pegawai) untuk rekam/unggah suara &amp; unduh Notulen AI.</p>
          <div class="qr">${notulenSvg}</div>
          <div class="url">${esc(notulenUrl)}</div>
        </div>
      </div>
      <script>setTimeout(function(){ window.print(); }, 250);</script>
      </body></html>`);
    win.document.close();
  };

  return (
    <div className="mdqm-backdrop" role="presentation" onClick={onClose}>
      <div
        className="mdqm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mdqm-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Topbar */}
        <div className="mdqm-topbar">
          <span className="mdqm-top-badge">
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect width="5" height="5" x="3" y="3" rx="1" />
              <rect width="5" height="5" x="16" y="3" rx="1" />
              <rect width="5" height="5" x="3" y="16" rx="1" />
              <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
              <path d="M21 21v.01" />
              <path d="M12 7v3a2 2 0 0 1-2 2H7" />
              <path d="M3 12h.01" />
              <path d="M12 3h.01" />
              <path d="M12 16v.01" />
              <path d="M16 12h1" />
              <path d="M21 12v.01" />
              <path d="M12 21v-1" />
            </svg>
            <span>QR Pass &amp; Notulen AI</span>
          </span>
          <button
            type="button"
            className="mdqm-close-btn"
            onClick={onClose}
            aria-label="Tutup"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Meeting Title & Info */}
        <h2 className="mdqm-title" id="mdqm-modal-title">
          {title}
        </h2>
        <p className="mdqm-subtitle">
          <span>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ display: "inline-block", verticalAlign: "-1.5px", marginRight: 3 }}
            >
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <b>{room}</b>
          </span>
          <span className="mdqm-dot">•</span>
          <span>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ display: "inline-block", verticalAlign: "-1.5px", marginRight: 3 }}
            >
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            {dateDisplay} ({timeStr})
          </span>
        </p>

        {/* Side-by-Side Left & Right QR Panels */}
        <div className="mdqm-grid">
          {/* LEFT: QR Pass & Presensi Mandiri */}
          <div className="mdqm-card mdqm-card--pass">
            <div className="mdqm-card-head">
              <span className="mdqm-pill mdqm-pill--pass">Presensi &amp; Check-In</span>
              <h3 className="mdqm-card-title">QR Pass Rapat</h3>
              <p className="mdqm-card-desc">
                Scan untuk daftar hadir peserta serta Check-In &amp; Check-Out mandiri.
              </p>
            </div>

            <div>
              <div className="mdqm-qr-frame" id="mdqm-svg-pass">
                <QRCodeSVG
                  value={passUrl}
                  size={156}
                  level="M"
                  marginSize={2}
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                />
              </div>

              <div className="mdqm-url-box">
                <span className="mdqm-url-text">{passUrl}</span>
                <button
                  type="button"
                  className="mdqm-copy-btn"
                  onClick={() => copyUrl(passUrl, "pass")}
                >
                  {copiedTarget === "pass" ? "Tersalin!" : "Salin"}
                </button>
              </div>

              <a
                href={passUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mdqm-open-link mdqm-open-link--pass"
              >
                <span>Buka Pass Rapat</span>
                <span style={{ fontSize: 13, lineHeight: 1 }}>↗</span>
              </a>
            </div>
          </div>

          {/* RIGHT: QR Tools Notulen AI */}
          <div className="mdqm-card mdqm-card--notulen">
            <div className="mdqm-card-head">
              <span className="mdqm-pill mdqm-pill--notulen">Khusus Akun Login</span>
              <h3 className="mdqm-card-title">QR Notulen AI</h3>
              <p className="mdqm-card-desc">
                Scan untuk merekam/mengunggah audio rapat, lihat transkrip, &amp; unduh Notulen AI.
              </p>
            </div>

            <div>
              <div className="mdqm-qr-frame" id="mdqm-svg-notulen">
                <QRCodeSVG
                  value={notulenUrl}
                  size={156}
                  level="M"
                  marginSize={2}
                  bgColor="#ffffff"
                  fgColor="#123B5D"
                />
              </div>

              <div className="mdqm-url-box">
                <span className="mdqm-url-text">{notulenUrl}</span>
                <button
                  type="button"
                  className="mdqm-copy-btn mdqm-copy-btn--notulen"
                  onClick={() => copyUrl(notulenUrl, "notulen")}
                >
                  {copiedTarget === "notulen" ? "Tersalin!" : "Salin"}
                </button>
              </div>

              <a
                href={notulenUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mdqm-open-link mdqm-open-link--notulen"
              >
                <span>Buka Notulen AI</span>
                <span style={{ fontSize: 13, lineHeight: 1 }}>↗</span>
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="mdqm-footer">
          <button
            type="button"
            className="mdqm-print-btn"
            onClick={handlePrintBoth}
          >
            Cetak Kedua QR
          </button>
          <button type="button" className="mdqm-done-btn" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
