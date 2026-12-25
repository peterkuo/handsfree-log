'use strict';

// Overhead wooden desk + cutting mat simulator for camera-free testing and onboarding.
// Renders crisp vector items + realistic sliding hand + optional motion blur so the
// REAL pixel-difference MAD and Laplacian sharpness pipeline triggers every state!
const DemoScene = (() => {
  const BILL_SAMPLES = [
    { code: 'DEMO-A0101', denom: '1,000', tag: 'SAMPLE', color: '#3b6485', accent: '#c9e0ee', batch: 'B-01' },
    { code: 'DEMO-A0102', denom: '1,000', tag: 'SAMPLE', color: '#3b6485', accent: '#c9e0ee', batch: 'B-01' },
    { code: 'DEMO-B0248', denom: '500',   tag: 'SAMPLE', color: '#7a523c', accent: '#ead3c5', batch: 'B-02' },
    { code: 'DEMO-C0891', denom: '100',   tag: 'SAMPLE', color: '#8f3f42', accent: '#efd1d2', batch: 'B-03' },
    { code: 'DEMO-A0103', denom: '1,000', tag: 'SAMPLE', color: '#3b6485', accent: '#c9e0ee', batch: 'B-01' },
    { code: 'DEMO-B0249', denom: '500',   tag: 'SAMPLE', color: '#7a523c', accent: '#ead3c5', batch: 'B-02' }
  ];

  const RECEIPT_SAMPLES = [
    { no: 'HF-2026-001', vendor: 'Taipei Station Supply', total: 'NT$ 1,280', date: '2026-12-25', items: ['A4 Copy Paper ×3', 'Ballpoint Pen ×12', 'Stamp Pad ×1'] },
    { no: 'HF-2026-002', vendor: 'Harbor Express Co.',    total: 'NT$ 460',   date: '2026-12-25', items: ['Parcel Shipping ×2', 'Bubble Wrap ×1'] },
    { no: 'HF-2026-003', vendor: 'Formosa Print Shop',    total: 'NT$ 2,950', date: '2026-12-25', items: ['Handover Forms ×500', 'Carbon Pad ×4'] },
    { no: 'HF-2026-004', vendor: 'Metro Pantry',          total: 'NT$ 840',   date: '2026-12-25', items: ['Oolong Tea Box ×2', 'Paper Cups ×100'] }
  ];

  const PARCEL_SAMPLES = [
    { id: 'BOX-01', dest: '3F · Room 302', code: '8904-1102-88', weight: '1.4 kg', stamp: 'CHECKED' },
    { id: 'BOX-02', dest: '5F · Room 508', code: '8904-2241-19', weight: '0.8 kg', stamp: 'FRAGILE' },
    { id: 'BOX-03', dest: '2F · Room 201', code: '8904-3910-54', weight: '3.2 kg', stamp: 'HOLD' },
    { id: 'BOX-04', dest: '8F · Room 806', code: '8904-4821-70', weight: '0.5 kg', stamp: 'CHECKED' }
  ];

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function createDemoController(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    // Tiny offscreen canvas for blazing-fast 60fps cross-browser defocus simulation
    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = 28;
    blurCanvas.height = 18;
    const blurCtx = blurCanvas.getContext('2d');
    let scene = 'bills';
    let index = 0;
    let swapAnim = null;  // { start, dur, fromIdx, toIdx }
    let blurAnim = null;  // { start, dur }
    let pointerHand = null; // { x, y, active }

    function setScene(next) {
      if (['bills', 'receipts', 'parcels'].includes(next)) {
        scene = next;
        index = 0;
      }
    }

    function getList() {
      if (scene === 'receipts') return RECEIPT_SAMPLES;
      if (scene === 'parcels') return PARCEL_SAMPLES;
      return BILL_SAMPLES;
    }

    function triggerFlip(now) {
      const list = getList();
      swapAnim = {
        start: now,
        dur: 620,
        fromIdx: index,
        toIdx: (index + 1) % list.length
      };
      index = swapAnim.toIdx;
    }

    function triggerBlur(now) {
      // Steady out-of-focus hold (after brief initial jiggle) so motion settles
      // and the real Laplacian sharpness detector reliably fires blurReject.
      blurAnim = {
        start: now,
        dur: 2400
      };
    }

    function setPointerHand(normX, normY, active) {
      if (!active) {
        pointerHand = null;
      } else {
        pointerHand = {
          x: Math.max(0.05, Math.min(0.95, normX)),
          y: Math.max(0.05, Math.min(0.95, normY)),
          active: true
        };
      }
    }

    function drawBackground(w, h) {
      // Warm wood desk outer frame
      ctx.fillStyle = '#c8b498';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#bfa98c';
      for (let i = 0; i < 16; i++) {
        ctx.fillRect(0, i * (h / 16), w, 2);
      }

      // Sage cutting mat in center
      const mx = w * 0.045;
      const my = h * 0.06;
      const mw = w - mx * 2;
      const mh = h - my * 2;
      ctx.fillStyle = '#2d443b';
      roundRect(ctx, mx, my, mw, mh, 12);
      ctx.fill();

      // Subtle grid lines
      ctx.strokeStyle = 'rgba(232, 238, 230, 0.16)';
      ctx.lineWidth = 1;
      const step = 40;
      ctx.beginPath();
      for (let x = mx + step; x < mx + mw; x += step) {
        ctx.moveTo(x, my + 8);
        ctx.lineTo(x, my + mh - 8);
      }
      for (let y = my + step; y < my + mh; y += step) {
        ctx.moveTo(mx + 8, y);
        ctx.lineTo(mx + mw - 8, y);
      }
      ctx.stroke();

      // Corner guide L-brackets
      ctx.strokeStyle = 'rgba(244, 242, 236, 0.48)';
      ctx.lineWidth = 3;
      const pad = 20;
      const len = 28;
      ctx.beginPath();
      ctx.moveTo(mx + pad, my + pad + len); ctx.lineTo(mx + pad, my + pad); ctx.lineTo(mx + pad + len, my + pad);
      ctx.moveTo(mx + mw - pad - len, my + pad); ctx.lineTo(mx + mw - pad, my + pad); ctx.lineTo(mx + mw - pad, my + pad + len);
      ctx.moveTo(mx + pad, my + mh - pad - len); ctx.lineTo(mx + pad, my + mh - pad); ctx.lineTo(mx + pad + len, my + mh - pad);
      ctx.moveTo(mx + mw - pad - len, my + mh - pad); ctx.lineTo(mx + mw - pad, my + mh - pad); ctx.lineTo(mx + mw - pad, my + mh - pad - len);
      ctx.stroke();
    }

    function drawBill(w, h, item, offsetX, offsetY, angle) {
      ctx.save();
      ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
      ctx.rotate(angle);
      const bw = w * 0.64;
      const bh = h * 0.56;
      ctx.fillStyle = 'rgba(12, 18, 15, 0.35)';
      roundRect(ctx, -bw / 2 + 8, -bh / 2 + 12, bw, bh, 10);
      ctx.fill();

      ctx.fillStyle = '#f8f5eb';
      roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 10);
      ctx.fill();

      // Inner colored guilloche border
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 6;
      roundRect(ctx, -bw / 2 + 14, -bh / 2 + 14, bw - 28, bh - 28, 6);
      ctx.stroke();

      ctx.fillStyle = item.accent;
      ctx.fillRect(-bw / 2 + 28, -bh / 2 + 28, bw * 0.32, bh - 56);

      // Decorative rings
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-bw * 0.25, 0, bh * 0.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-bw * 0.25, 0, bh * 0.13, 0, Math.PI * 2);
      ctx.stroke();

      // Sharp crisp typography so Laplacian variance is high when still!
      ctx.fillStyle = item.color;
      ctx.font = 'bold ' + Math.round(h * 0.045) + 'px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(item.tag + ' · ' + item.batch, -bw / 2 + bw * 0.41, -bh / 2 + 64);

      ctx.fillStyle = '#1b221e';
      ctx.font = 'bold ' + Math.round(h * 0.16) + 'px system-ui, sans-serif';
      ctx.fillText(item.denom, -bw / 2 + bw * 0.41, 18);

      ctx.fillStyle = '#363f39';
      ctx.font = 'bold ' + Math.round(h * 0.055) + 'px monospace';
      ctx.fillText(item.code, -bw / 2 + bw * 0.41, bh / 2 - 44);

      // Micro grid bars on left side for crisp texture
      ctx.fillStyle = item.color;
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(-bw / 2 + 40, -bh / 2 + 42 + i * 16, 48 + (i % 2) * 28, 3);
        ctx.fillRect(-bw / 2 + 40, bh / 2 - 122 + i * 14, 62 - (i % 3) * 14, 3);
      }

      // Red check stamp
      ctx.save();
      ctx.translate(bw * 0.31, -bh * 0.22);
      ctx.rotate(-0.18);
      ctx.strokeStyle = '#a3332d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#a3332d';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OK', 0, 5);
      ctx.restore();

      ctx.restore();
    }

    function drawReceipt(w, h, item, offsetX, offsetY, angle) {
      ctx.save();
      ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
      ctx.rotate(angle);
      const rw = w * 0.44;
      const rh = h * 0.74;
      ctx.fillStyle = 'rgba(12, 18, 15, 0.34)';
      roundRect(ctx, -rw / 2 + 8, -rh / 2 + 12, rw, rh, 6);
      ctx.fill();

      ctx.fillStyle = '#fcfbf5';
      roundRect(ctx, -rw / 2, -rh / 2, rw, rh, 6);
      ctx.fill();

      ctx.fillStyle = '#1f2823';
      ctx.font = 'bold ' + Math.round(h * 0.048) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(item.vendor, 0, -rh / 2 + 48);

      ctx.font = 'bold ' + Math.round(h * 0.036) + 'px monospace';
      ctx.fillStyle = '#2f5e4e';
      ctx.fillText(item.no + ' · ' + item.date, 0, -rh / 2 + 80);

      ctx.strokeStyle = '#9aa19b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-rw / 2 + 26, -rh / 2 + 98);
      ctx.lineTo(rw / 2 - 26, -rh / 2 + 98);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#252e29';
      ctx.font = Math.round(h * 0.034) + 'px system-ui, sans-serif';
      item.items.forEach((line, i) => {
        ctx.fillText('• ' + line, -rw / 2 + 30, -rh / 2 + 140 + i * 42);
      });

      ctx.strokeStyle = '#1f2823';
      ctx.beginPath();
      ctx.moveTo(-rw / 2 + 26, rh / 2 - 110);
      ctx.lineTo(rw / 2 - 26, rh / 2 - 110);
      ctx.stroke();

      ctx.font = 'bold ' + Math.round(h * 0.056) + 'px monospace';
      ctx.fillText(item.total, -rw / 2 + 30, rh / 2 - 58);

      // Handover stamp
      ctx.save();
      ctx.translate(rw / 2 - 72, rh / 2 - 64);
      ctx.rotate(-0.14);
      ctx.strokeStyle = '#9e2d2d';
      ctx.lineWidth = 3;
      ctx.strokeRect(-42, -20, 84, 40);
      ctx.fillStyle = '#9e2d2d';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAID', 0, 6);
      ctx.restore();

      // Barcode lines
      ctx.fillStyle = '#1d221e';
      for (let i = 0; i < 38; i++) {
        const bw = (i % 3 === 0 ? 4 : 2);
        ctx.fillRect(-rw / 2 + 34 + i * 9, rh / 2 - 30, bw, 18);
      }

      ctx.restore();
    }

    function drawParcel(w, h, item, offsetX, offsetY, angle) {
      ctx.save();
      ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
      ctx.rotate(angle);
      const pw = w * 0.62;
      const ph = h * 0.68;

      ctx.fillStyle = 'rgba(12, 18, 15, 0.36)';
      roundRect(ctx, -pw / 2 + 10, -ph / 2 + 14, pw, ph, 8);
      ctx.fill();

      // Kraft cardboard
      ctx.fillStyle = '#c49d72';
      roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 8);
      ctx.fill();

      // Packing tape strip
      ctx.fillStyle = '#d9bf97';
      ctx.fillRect(-pw / 2, -16, pw, 32);

      // White shipping label
      const lw = pw * 0.68;
      const lh = ph * 0.64;
      ctx.fillStyle = '#fcfbf8';
      roundRect(ctx, -lw / 2, -lh / 2, lw, lh, 6);
      ctx.fill();
      ctx.strokeStyle = '#232a25';
      ctx.lineWidth = 2;
      roundRect(ctx, -lw / 2, -lh / 2, lw, lh, 6);
      ctx.stroke();

      ctx.fillStyle = '#1f2621';
      ctx.font = 'bold ' + Math.round(h * 0.088) + 'px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(item.id, -lw / 2 + 24, -lh / 2 + 66);

      ctx.font = 'bold ' + Math.round(h * 0.044) + 'px system-ui, sans-serif';
      ctx.fillStyle = '#2f5e4e';
      ctx.fillText(item.dest, -lw / 2 + 24, -lh / 2 + 112);

      ctx.fillStyle = '#232a25';
      ctx.font = 'bold ' + Math.round(h * 0.036) + 'px monospace';
      ctx.fillText(item.code + '  ' + item.weight, -lw / 2 + 24, 18);

      // Crisp barcode
      for (let i = 0; i < 42; i++) {
        const bw = (i * 7) % 3 === 0 ? 4 : 2;
        ctx.fillRect(-lw / 2 + 24 + i * 8, lh / 2 - 74, bw, 46);
      }

      // Stamp
      ctx.fillStyle = item.stamp === 'FRAGILE' ? '#9e2d2d' : '#2f5e4e';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(item.stamp, lw / 2 - 22, -lh / 2 + 44);

      ctx.restore();
    }

    function drawItem(w, h, item, ox, oy, ang) {
      if (scene === 'receipts') drawReceipt(w, h, item, ox, oy, ang);
      else if (scene === 'parcels') drawParcel(w, h, item, ox, oy, ang);
      else drawBill(w, h, item, ox, oy, ang);
    }

    function drawHandSilhouette(cx, cy, w, h) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.18);
      // Soft arm + hand silhouette sliding from lower edge
      ctx.fillStyle = 'rgba(229, 188, 152, 0.94)';
      ctx.strokeStyle = 'rgba(130, 88, 60, 0.65)';
      ctx.lineWidth = 3;
      // Forearm
      roundRect(ctx, -46, 40, 92, h * 0.9, 36);
      ctx.fill();
      ctx.stroke();
      // Palm
      roundRect(ctx, -64, -42, 128, 124, 46);
      ctx.fill();
      ctx.stroke();
      // Fingers
      const fingers = [
        [-58, -110, 26, 92],
        [-26, -132, 26, 114],
        [6,   -128, 26, 110],
        [36,  -104, 24, 88],
        [-84, -36,  32, 76]
      ];
      for (const [fx, fy, fw, fh] of fingers) {
        roundRect(ctx, fx, fy, fw, fh, 13);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    function render(now) {
      const w = canvas.width;
      const h = canvas.height;
      const list = getList();

      let blurActive = false;
      let shakeX = 0;
      let shakeY = 0;
      if (blurAnim) {
        const bp = (now - blurAnim.start) / blurAnim.dur;
        if (bp >= 1) {
          blurAnim = null;
        } else {
          blurActive = true;
          // Brief initial jiggle then hold steady out-of-focus so settling completes while blurry
          const decay = bp < 0.16 ? (1 - bp / 0.16) : 0;
          shakeX = Math.sin(bp * Math.PI * 16) * 14 * decay;
          shakeY = Math.cos(bp * Math.PI * 12) * 6 * decay;
        }
      }

      ctx.save();
      drawBackground(w, h);

      if (swapAnim) {
        const t = Math.min(1, (now - swapAnim.start) / swapAnim.dur);
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        if (t < 0.45) {
          const p = t / 0.45;
          drawItem(w, h, list[swapAnim.fromIdx], p * w * 0.45, p * 40, p * 0.14);
        } else {
          const p = (t - 0.45) / 0.55;
          const slide = (1 - p) * -w * 0.35;
          drawItem(w, h, list[swapAnim.toIdx], slide + shakeX, shakeY, (1 - p) * -0.1);
        }
        // Hand enters smoothly, sweeps item, withdraws by t = 1
        const handArc = Math.sin(eased * Math.PI);
        const hx = w * (0.28 + eased * 0.44);
        const hy = h * (1.15 - handArc * 0.65);
        drawHandSilhouette(hx, hy, w, h);
        if (t >= 1) swapAnim = null;
      } else {
        drawItem(w, h, list[index], shakeX, shakeY, (index % 2 === 0 ? -0.015 : 0.015));
      }

      if (pointerHand && pointerHand.active) {
        drawHandSilhouette(pointerHand.x * w, pointerHand.y * h, w, h);
      }

      if (blurActive) {
        // Fast 60fps cross-engine defocus: downsample to 56x35 and smoothly upscale back
        blurCtx.imageSmoothingEnabled = true;
        blurCtx.clearRect(0, 0, blurCanvas.width, blurCanvas.height);
        blurCtx.drawImage(canvas, 0, 0, blurCanvas.width, blurCanvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(blurCanvas, 0, 0, w, h);
      }

      ctx.restore();
    }

    return {
      setScene,
      getScene: () => scene,
      triggerFlip,
      triggerBlur,
      setPointerHand,
      render,
      isAnimating: () => Boolean(swapAnim || blurAnim)
    };
  }

  return { createDemoController };
})();

if (typeof module !== 'undefined') module.exports = DemoScene;
