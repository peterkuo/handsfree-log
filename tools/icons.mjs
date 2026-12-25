// Generates original minimalist overhead viewfinder + document icon PNGs for HandsfreeLog.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function inRoundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.max(Math.abs(x - cx) - (hw - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (hh - r), 0);
  return dx * dx + dy * dy <= r * r;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const nx = (x + 0.5) / n;
      const ny = (y + 0.5) / n;
      // Forest ledger green background
      let color = 0x2f5e4e;

      // Subtle viewfinder corner brackets (warm rice paper)
      const thick = 0.045;
      const arm = 0.16;
      const m = 0.14;
      const inOuter = nx >= m && nx <= 1 - m && ny >= m && ny <= 1 - m;
      const inBracketX = (nx < m + thick || nx > 1 - m - thick) && (ny < m + arm || ny > 1 - m - arm);
      const inBracketY = (ny < m + thick || ny > 1 - m - thick) && (nx < m + arm || nx > 1 - m - arm);
      if (inOuter && (inBracketX || inBracketY)) {
        color = 0xf4f2ec;
      }

      // Centered crisp document / banknote card
      if (inRoundRect(nx, ny, 0.5, 0.52, 0.24, 0.17, 0.035)) {
        color = 0xfdfcf8;
        // Thin green header stripe / lines on the card
        if (ny > 0.42 && ny < 0.46 && nx > 0.32 && nx < 0.58) color = 0x2f5e4e;
        if (ny > 0.52 && ny < 0.55 && nx > 0.32 && nx < 0.68) color = 0x9aa9a0;
        if (ny > 0.59 && ny < 0.62 && nx > 0.32 && nx < 0.54) color = 0x9aa9a0;
        // Auto-capture indicator dot (warm amber-gold)
        const ddx = nx - 0.66;
        const ddy = ny - 0.44;
        if (ddx * ddx + ddy * ddy <= 0.036 * 0.036) color = 0xd99b38;
      }

      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
