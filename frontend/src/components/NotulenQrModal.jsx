import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useLockScroll } from "../utils/scrollLock";

export default function NotulenQrModal({ meeting, onClose }) {
  const [copied, setCopied] = useState(false);
  useLockScroll(Boolean(meeting));

  if (!meeting) return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const notulenUrl = `${origin}/meeting/${encodeURIComponent(meeting.id)}/notulen`;
  const title = meeting.title || meeting.agenda || "Rapat";
  const room = meeting.room || meeting.roomName || "Ruang Rapat";
  const start = meeting.start || meeting.startTime || "09:00";
  const end = meeting.end || meeting.endTime || "10:00";
  const dateStr = meeting.date || "-";

  const handleCopy = () => {
    navigator.clipboard?.writeText(notulenUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    const svgEl = document.getElementById("notulen-qr-svg-box")?.innerHTML || "";
    const win = window.open("", "_blank", "width=540,height=680");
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
      <title>QR Notulen AI - ${esc(title)}</title>
      <style>
        body { font-family: 'Poppins', Arial, sans-serif; text-align: center; padding: 32px 24px; color: #0f172a; }
        .badge { display: inline-block; background: #ede9fe; color: #5b21b6; font-weight: 700; font-size: 12px; padding: 5px 14px; border-radius: 999px; margin-bottom: 12px; }
        h1 { font-size: 22px; margin: 0 0 6px; color: #123B5D; }
        .meta { font-size: 13px; color: #475569; margin-bottom: 20px; }
        .qr-box { display: inline-block; padding: 18px; border: 2px solid #cbd5e1; border-radius: 20px; margin-bottom: 16px; }
        .hint { font-size: 13px; color: #334155; max-width: 380px; margin: 0 auto 10px; line-height: 1.5; }
        .url { font-family: monospace; font-size: 11px; color: #64748b; word-break: break-all; }
      </style></head><body>
      <div class="badge">QR BARCODE KHUSUS NOTULEN AI</div>
      <h1>${esc(title)}</h1>
      <div class="meta">${esc(room)} &bull; ${esc(dateStr)} (${esc(start)} - ${esc(end)} WIB)</div>
      <div class="qr-box">${svgEl}</div>
      <p class="hint"><strong>Scan QR Code ini</strong> menggunakan HP atau perangkat Anda (setelah login akun pegawai) untuk merekam / mengunggah audio rapat serta melihat &amp; mengunduh hasil Notulen AI.</p>
      <div class="url">${esc(notulenUrl)}</div>
      <script>setTimeout(function(){ window.print(); }, 250);</script>
      </body></html>`);
    win.document.close();
  };

  return (
    <div
      role="presentation"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        display: "grid",
        placeItems: "center",
        padding: 16,
        zIndex: 10050,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notulen-qr-modal-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 430,
          width: "94%",
          padding: "20px 22px",
          borderRadius: 22,
          background: "#ffffff",
          boxShadow: "0 20px 48px rgba(12, 45, 94, 0.2)",
          textAlign: "center",
          position: "relative",
          boxSizing: "border-box",
          maxHeight: "calc(100vh - 28px)",
          overflowY: "auto",
          fontFamily: "'Poppins', sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 10,
          }}
        >
          <span
            style={{
              fontSize: "11.5px",
              fontWeight: 700,
              color: "#5b21b6",
              background: "#ede9fe",
              border: "1px solid #ddd6fe",
              padding: "4px 12px",
              borderRadius: 20,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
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
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" x2="12" y1="19" y2="22" />
            </svg>
            <span>QR Khusus Notulen AI</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Modal"
            style={{
              background: "#f1f5f9",
              border: "none",
              width: 28,
              height: 28,
              borderRadius: "50%",
              color: "#64748b",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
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

        <h3
          id="notulen-qr-modal-title"
          style={{
            margin: "4px 0 4px",
            fontSize: 19,
            fontWeight: 800,
            color: "#0f172a",
            lineHeight: 1.25,
          }}
        >
          {title}
        </h3>
        <p
          style={{
            margin: "0 0 12px",
            fontSize: "11.5px",
            color: "#64748b",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            flexWrap: "wrap",
          }}
        >
          <span>
            <b>{room}</b>
          </span>
          <span style={{ color: "#cbd5e1" }}>•</span>
          <span>
            {dateStr} ({start} - {end} WIB)
          </span>
        </p>

        <div
          style={{
            background: "#f5f3ff",
            border: "1px solid #ddd6fe",
            borderRadius: 12,
            padding: "9px 12px",
            marginBottom: 12,
            textAlign: "left",
            display: "flex",
            alignItems: "flex-start",
            gap: 9,
          }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#6d28d9"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ flexShrink: 0, marginTop: 1 }}
          >
            <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
          </svg>
          <div style={{ fontSize: "11.5px", color: "#4c1d95", lineHeight: 1.45 }}>
            <strong>Tools Notulen AI:</strong> Scan barcode ini dengan akun pegawai yang
            sudah login untuk merekam/unggah suara rapat, melihat transkrip, &amp;
            mengunduh hasil notulen.
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1.5px solid #edf2f7",
            borderRadius: 18,
            padding: "14px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <div
            id="notulen-qr-svg-box"
            style={{
              background: "#ffffff",
              padding: 8,
              borderRadius: 14,
              boxShadow: "0 4px 16px rgba(12, 45, 94, 0.06)",
              border: "1px solid #f1f5f9",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <QRCodeSVG
              value={notulenUrl}
              size={185}
              level="M"
              marginSize={2}
              bgColor="#ffffff"
              fgColor="#123B5D"
            />
          </div>
        </div>

        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #cbd5e1",
            borderRadius: 10,
            padding: "5px 6px 5px 11px",
            fontSize: "11px",
            color: "#334155",
            marginBottom: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              fontFamily: "monospace",
              flex: 1,
              textAlign: "left",
              color: "#64748b",
            }}
          >
            {notulenUrl}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            style={{
              background: "#123B5D",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              padding: "6px 14px",
              fontSize: "11.5px",
              fontWeight: 600,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            {copied ? "Tersalin!" : "Salin"}
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, width: "100%" }}>
          <a
            href={notulenUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              flex: 1.25,
              background: "#3473A7",
              color: "#fff",
              border: "none",
              borderRadius: 10,
              height: 39,
              fontSize: "12px",
              fontWeight: 700,
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              whiteSpace: "nowrap",
              padding: "0 8px",
              boxSizing: "border-box",
            }}
          >
            <span>Buka Notulen AI</span>
            <span style={{ fontSize: "13px", lineHeight: 1 }}>↗</span>
          </a>
          <button
            type="button"
            onClick={handlePrint}
            style={{
              flex: 1,
              background: "#ffffff",
              color: "#1e293b",
              border: "1px solid #cbd5e1",
              borderRadius: 10,
              height: 39,
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
              padding: "0 8px",
            }}
          >
            Cetak QR
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 0.8,
              background: "#f1f5f9",
              color: "#475569",
              border: "none",
              borderRadius: 10,
              height: 39,
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
              padding: "0 8px",
            }}
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
