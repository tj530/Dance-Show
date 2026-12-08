import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import { codeFromScan } from '../../utils/pickupCodes';

const SAME_CODE_PAUSE_MS = 3000; // how long to ignore an unknown code before reporting it again

/**
 * Full-screen camera scanner for garment bag QR codes.
 * Each new bag scanned is marked picked up straight away, with an Undo.
 * findBag(code) → bag | null; onMark(bag) / onUndo(bag) / onBy(bag, name) update pickup data.
 */
export default function PickupScanner({ findBag, onMark, onUndo, onBy, onClose, total, picked }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const handlerRef = useRef(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // { bag, status: 'marked' | 'already' | 'unknown', at }
  const [count, setCount] = useState(0);
  const [by, setBy] = useState('');

  // Latest scan handler, read by the camera loop
  useEffect(() => {
    handlerRef.current = (text) => {
      const code = codeFromScan(text);
      const now = Date.now();
      // The bag just scanned is often still in front of the camera: wait for a different one
      if (result && result.code === code && (result.status !== 'unknown' || now - result.at < SAME_CODE_PAUSE_MS)) return;
      const bag = code ? findBag(code) : null;
      navigator.vibrate?.(60);
      if (!bag) { setResult({ code, status: 'unknown', at: now }); return; }
      setBy('');
      if (bag.pickup.pickedUp) { setResult({ code, bag, status: 'already', at: now }); return; }
      onMark(bag);
      setCount(c => c + 1);
      setResult({ code, bag, status: 'marked', at: now });
    };
  });

  // Start the camera and look for QR codes a few times a second
  useEffect(() => {
    let stream, raf, stopped = false, last = 0;
    const tick = (t) => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      const v = videoRef.current, c = canvasRef.current;
      if (!v || !c || v.readyState < 2 || t - last < 150) return;
      last = t;
      const scale = Math.min(1, 640 / v.videoWidth);
      c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const img = ctx.getImageData(0, 0, c.width, c.height);
      const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      if (found?.data) handlerRef.current?.(found.data);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) { stream.getTracks().forEach(tr => tr.stop()); return; }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        raf = requestAnimationFrame(tick);
      } catch (err) {
        setError(err?.name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow the camera for this site in your browser settings, then try again.'
          : 'No camera found. You can still type a name in the search box, or scan the bag with your phone’s camera app.');
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(tr => tr.stop()); };
  }, []);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const b = result?.bag;
  return createPortal(
    <div className="scanner">
      <div className="scanner-top">
        <strong>Scan garment bags</strong>
        <span className="scanner-count">{picked} / {total} picked up{count > 0 ? ` · ${count} this session` : ''}</span>
        <button className="btn-secondary" onClick={onClose}>Done</button>
      </div>

      <div className="scanner-view">
        {error ? <p className="scanner-error">{error}</p> : (
          <>
            <video ref={videoRef} playsInline muted />
            <div className="scanner-frame" />
            {!result && <p className="scanner-hint">Point the camera at the QR code on a bag label</p>}
          </>
        )}
        <canvas ref={canvasRef} hidden />
      </div>

      {result && (
        <div className={`scanner-result ${result.status}`}>
          {result.status === 'unknown' ? (
            <>
              <div className="scanner-status">Not a bag from this show</div>
              <p>This QR code doesn’t match any garment bag. Was it printed for another show, or before the roster changed?</p>
            </>
          ) : (
            <>
              <div className="scanner-status">{result.status === 'marked' ? '✓ Picked up' : 'Already picked up'}</div>
              <div className="scanner-name">{b.dancer}</div>
              <div className="scanner-class">{b.className}{b.contents.sizes ? ` · Size ${b.contents.sizes}` : ''}</div>
              {b.contents.accessories.length > 0 && <div className="scanner-line">Includes: {b.contents.accessories.join(', ')}</div>}
              {!b.ready && <div className="scanner-warn">Not every costume in this bag is marked received</div>}
              {result.status === 'already' && b.pickup.date && (
                <div className="scanner-line">Checked off {new Date(b.pickup.date).toLocaleString()}{b.pickup.by ? ` · by ${b.pickup.by}` : ''}</div>
              )}
              {result.status === 'marked' && (
                <div className="scanner-actions">
                  <input placeholder="Picked up by (optional)" value={by} onChange={e => setBy(e.target.value)}
                    onBlur={() => by && onBy(b, by)} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }} />
                  <button className="btn-secondary" onClick={() => { onUndo(b); setCount(c => c - 1); setResult(null); }}>Undo</button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
