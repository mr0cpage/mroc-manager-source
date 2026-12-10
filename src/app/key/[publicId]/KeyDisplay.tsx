"use client";

import { useState } from "react";

type Props = {
  licenseKey: string;
  revoked: boolean;
  expired: boolean;
};

export default function KeyDisplay({ licenseKey, revoked, expired }: Props) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  async function handleCopy() {
    setCopyFailed(false);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(licenseKey);
      } else {
        // Clipboard API unsupported or page not served over HTTPS: fall
        // back to a hidden textarea + execCommand.
        const textarea = document.createElement("textarea");
        textarea.value = licenseKey;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        textarea.style.pointerEvents = "none";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (!ok) throw new Error("execCommand copy failed");
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 2800);
    }
  }

  const blocked = revoked || expired;

  return (
    <main className="wrap">
      <div className="circuit left" aria-hidden="true" />
      <div className="circuit right" aria-hidden="true" />

      <section className="panel">
        <div className="crown" aria-hidden="true">
          ♛
        </div>
        <h1 className="brand">MR0C</h1>
        <p className="sub">License Key của bạn</p>

        {blocked && (
          <div className="status-banner">{revoked ? "KEY ĐÃ BỊ KHÓA" : "KEY ĐÃ HẾT HẠN"}</div>
        )}

        <div className="key-row">
          <code className="key-text">{licenseKey}</code>
          <button type="button" className="copy-btn" onClick={handleCopy}>
            {copied ? "Đã copy" : "Copy"}
          </button>
        </div>

        <div className="toast-slot">
          {copied && <div className="toast">KEY COPIED!</div>}
          {copyFailed && (
            <div className="toast error">Không copy được — hãy bôi đen và sao chép thủ công.</div>
          )}
        </div>

        <p className="hint">Giữ Key này cẩn thận, không chia sẻ công khai.</p>
      </section>

      <style jsx>{`
        .wrap {
          min-height: 100svh;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          overflow: hidden;
          padding: 24px;
          background: radial-gradient(circle at 50% 0%, #140a24 0%, #060810 55%, #020306 100%);
          color: #eef3fb;
          font-family: "DM Sans", system-ui, -apple-system, sans-serif;
        }
        .circuit {
          position: absolute;
          top: 0;
          bottom: 0;
          width: min(28vw, 220px);
          opacity: 0.3;
          pointer-events: none;
          background-image: linear-gradient(
              90deg,
              transparent 48%,
              rgba(167, 139, 250, 0.5) 49%,
              rgba(167, 139, 250, 0.5) 51%,
              transparent 52%
            ),
            linear-gradient(
              0deg,
              transparent 94%,
              rgba(94, 234, 212, 0.4) 95%,
              rgba(94, 234, 212, 0.4) 96%,
              transparent 97%
            );
          background-size: 46px 46px, 46px 46px;
        }
        .circuit.left {
          left: 0;
          -webkit-mask-image: linear-gradient(90deg, black, transparent);
          mask-image: linear-gradient(90deg, black, transparent);
        }
        .circuit.right {
          right: 0;
          -webkit-mask-image: linear-gradient(270deg, black, transparent);
          mask-image: linear-gradient(270deg, black, transparent);
        }

        .panel {
          position: relative;
          z-index: 1;
          width: min(92vw, 420px);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          padding: 32px 24px 28px;
          border-radius: 20px;
          border: 1px solid rgba(167, 139, 250, 0.45);
          background: linear-gradient(180deg, rgba(20, 14, 36, 0.9), rgba(8, 10, 16, 0.95));
          box-shadow: 0 0 0 1px rgba(94, 234, 212, 0.08), 0 0 40px rgba(167, 139, 250, 0.25),
            0 0 90px rgba(94, 234, 212, 0.12), 0 20px 60px rgba(0, 0, 0, 0.6);
          text-align: center;
        }
        .crown {
          font-size: 34px;
          line-height: 1;
          color: #d9c8ff;
          filter: drop-shadow(0 0 10px rgba(167, 139, 250, 0.8));
        }
        .brand {
          margin: 0;
          font-family: "Space Grotesk", system-ui, sans-serif;
          font-size: 26px;
          letter-spacing: 4px;
          background: linear-gradient(90deg, #a78bfa, #5eead4);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }
        .sub {
          margin: 0 0 6px;
          color: #8793a7;
          font-size: 13px;
        }

        .status-banner {
          width: 100%;
          text-align: center;
          padding: 8px 10px;
          border-radius: 10px;
          background: rgba(255, 107, 122, 0.12);
          border: 1px solid rgba(255, 107, 122, 0.5);
          color: #ff8f9a;
          font-size: 13px;
          font-weight: 600;
          letter-spacing: 0.5px;
        }

        .key-row {
          width: 100%;
          display: flex;
          align-items: stretch;
          gap: 8px;
          margin-top: 8px;
          padding: 12px;
          border-radius: 14px;
          border: 1px solid rgba(94, 234, 212, 0.4);
          background: rgba(6, 10, 18, 0.7);
          box-shadow: inset 0 0 20px rgba(94, 234, 212, 0.08);
        }
        .key-text {
          flex: 1;
          min-width: 0;
          overflow-x: auto;
          white-space: nowrap;
          font-family: ui-monospace, SFMono-Regular, "Space Mono", monospace;
          font-size: clamp(13px, 3.6vw, 17px);
          letter-spacing: 1px;
          color: #eef3fb;
          padding: 8px 4px;
          text-align: left;
        }
        .copy-btn {
          flex: none;
          border: none;
          border-radius: 10px;
          padding: 0 16px;
          font-weight: 600;
          font-size: 13px;
          color: #06110e;
          background: linear-gradient(90deg, #5eead4, #a78bfa);
          cursor: pointer;
          transition: transform 0.15s ease, filter 0.15s ease;
        }
        .copy-btn:hover {
          filter: brightness(1.08);
        }
        .copy-btn:active {
          transform: scale(0.96);
        }

        .toast-slot {
          min-height: 26px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .toast {
          font-size: 12.5px;
          font-weight: 700;
          letter-spacing: 1px;
          color: #48d6a0;
          background: rgba(72, 214, 160, 0.12);
          border: 1px solid rgba(72, 214, 160, 0.4);
          padding: 6px 12px;
          border-radius: 999px;
        }
        .toast.error {
          color: #ff8f9a;
          background: rgba(255, 107, 122, 0.12);
          border-color: rgba(255, 107, 122, 0.4);
          letter-spacing: 0.2px;
        }

        .hint {
          margin: 10px 0 0;
          font-size: 11.5px;
          color: #596579;
        }

        @media (max-width: 380px) {
          .panel {
            padding: 26px 16px 22px;
          }
        }
      `}</style>
    </main>
  );
}
