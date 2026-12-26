'use strict';

// Renders a crisp timestamped contact-sheet long image PNG and packages ZIP archives.
const HandoverExport = (() => {
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatTime(date) {
    return pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds());
  }

  function formatStamp(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
      ' ' + formatTime(date);
  }

  function fileStamp(date) {
    return date.getFullYear() + pad2(date.getMonth() + 1) + pad2(date.getDate()) +
      '-' + pad2(date.getHours()) + pad2(date.getMinutes()) + pad2(date.getSeconds());
  }

  function truncateText(ctx, text, maxWidth) {
    if (!text) return '';
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image decode failed'));
      img.setAttribute('src', dataUrl);
    });
  }

  async function renderContactSheetCanvas({ captures, title, footerText, sharpLabel }) {
    const cols = captures.length === 1 ? 1 : 2;
    const rows = Math.ceil(captures.length / cols);
    const width = 1200;
    const pad = 36;
    const gap = 22;
    const headerH = 124;
    const footerH = 68;
    const cardW = Math.floor((width - pad * 2 - gap * (cols - 1)) / cols);
    const thumbH = Math.round(cardW * 0.625);
    const metaH = 74;
    const cardH = thumbH + metaH;
    const height = headerH + rows * cardH + (rows - 1) * gap + footerH + pad;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Warm paper background
    ctx.fillStyle = '#f4f2ec';
    ctx.fillRect(0, 0, width, height);

    // Header band
    ctx.fillStyle = '#232a25';
    ctx.fillRect(0, 0, width, headerH);

    ctx.fillStyle = '#fdfcf8';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, pad, 56);

    const first = captures[0].date;
    const last = captures[captures.length - 1].date;
    const rangeStr = formatStamp(first) + (captures.length > 1 ? '  →  ' + formatTime(last) : '');
    ctx.fillStyle = '#cfd6d0';
    ctx.font = '20px system-ui, -apple-system, sans-serif';
    ctx.fillText(rangeStr, pad, 94);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(captures.length + ' PCS', width - pad, 62);
    ctx.fillStyle = '#9ac6b2';
    ctx.font = '18px system-ui, -apple-system, sans-serif';
    const verTag = typeof RELEASE !== 'undefined' ? RELEASE : 'v001';
    ctx.fillText('100% LOCAL · ' + verTag, width - pad, 94);

    // Load images and draw cells
    const imgs = await Promise.all(captures.map(c => loadImage(c.dataUrl)));
    ctx.textAlign = 'left';

    for (let i = 0; i < captures.length; i++) {
      const cap = captures[i];
      const img = imgs[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = pad + col * (cardW + gap);
      const y = headerH + pad / 2 + row * (cardH + gap);

      // Card surface
      ctx.fillStyle = '#fdfcf8';
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = '#d4d1c5';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, cardW, cardH);

      // Draw image preserving aspect ratio inside thumb frame
      ctx.fillStyle = '#1f2521';
      ctx.fillRect(x + 1, y + 1, cardW - 2, thumbH - 2);
      const ratio = img.width / img.height;
      const boxRatio = cardW / thumbH;
      let dw = cardW;
      let dh = thumbH;
      let dx = x;
      let dy = y;
      if (ratio > boxRatio) {
        dh = cardW / ratio;
        dy = y + (thumbH - dh) / 2;
      } else {
        dw = thumbH * ratio;
        dx = x + (cardW - dw) / 2;
      }
      ctx.drawImage(img, dx, dy, dw, dh);

      // Number pill
      const numLabel = '#' + pad2(cap.num);
      ctx.fillStyle = 'rgba(25, 31, 27, 0.88)';
      ctx.fillRect(x + 12, y + 12, 74, 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(numLabel, x + 24, y + 36);

      // Meta row
      ctx.fillStyle = '#232a25';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(formatStamp(cap.date), x + 14, y + thumbH + 30);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#2f5e4e';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText(sharpLabel + ' ' + Math.round(cap.sharpness), x + cardW - 14, y + thumbH + 30);
      ctx.textAlign = 'left';

      const noteLine = (cap.note || '').trim();
      if (noteLine) {
        ctx.fillStyle = '#565f59';
        ctx.font = '18px system-ui, sans-serif';
        const clipped = truncateText(ctx, noteLine, cardW - 28);
        ctx.fillText(clipped, x + 14, y + thumbH + 58);
      }
    }

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = '#565f59';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(footerText, width / 2, height - 28);
    return canvas;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas export failed'));
      }, type, quality);
    });
  }

  async function exportContactSheetPng(opts) {
    const canvas = await renderContactSheetCanvas(opts);
    const blob = await canvasToBlob(canvas, 'image/png', 1);
    const filename = 'handsfree-log-sheet-' + fileStamp(new Date()) + '.png';
    return { blob, filename };
  }

  async function exportZipArchive(opts) {
    const { captures, title, footerText, sharpLabel } = opts;
    const entries = [];
    const csvRows = [];

    for (const cap of captures) {
      const name = String(cap.num).padStart(3, '0') + '_' +
        pad2(cap.date.getHours()) + pad2(cap.date.getMinutes()) + pad2(cap.date.getSeconds()) + '.jpg';
      entries.push({
        name,
        data: ZipKit.dataUrlToBytes(cap.dataUrl),
        date: cap.date
      });
      csvRows.push([
        cap.num,
        formatStamp(cap.date),
        cap.date.toISOString(),
        cap.sharpness,
        cap.source,
        cap.note || '',
        name
      ]);
    }

    const sheetCanvas = await renderContactSheetCanvas({ captures, title, footerText, sharpLabel });
    const sheetBlob = await canvasToBlob(sheetCanvas, 'image/png', 1);
    const sheetBytes = new Uint8Array(await sheetBlob.arrayBuffer());
    entries.push({ name: 'contact-sheet.png', data: sheetBytes, date: new Date() });

    const csvBytes = ZipKit.buildCsvBytes(
      ['No', 'Timestamp', 'ISO', 'Sharpness', 'Source', 'Note', 'Filename'],
      csvRows
    );
    entries.push({ name: 'manifest.csv', data: csvBytes, date: new Date() });

    const zipBytes = ZipKit.buildZipBytes(entries);
    const blob = new Blob([zipBytes], { type: 'application/zip' });
    const filename = 'handsfree-log-' + fileStamp(new Date()) + '.zip';
    return { blob, filename };
  }

  return {
    formatTime,
    formatStamp,
    exportContactSheetPng,
    exportZipArchive,
    triggerBlobDownload
  };
})();

if (typeof module !== 'undefined') module.exports = HandoverExport;
