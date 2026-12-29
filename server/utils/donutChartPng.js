const zlib = require('zlib');

const PALETTE = [
  [37, 99, 235],   // #2563EB blue
  [139, 92, 246],  // #8B5CF6 purple
  [245, 158, 11],  // #F59E0B amber/orange
  [6, 182, 212],   // #06B6D4 cyan
  [236, 72, 153],  // #EC4899 pink
  [20, 184, 166],  // #14B8A6 teal
  [99, 102, 241],  // #6366F1 indigo
  [249, 115, 22],  // #F97316 orange
  [168, 85, 247],  // #A855F7 violet
  [16, 185, 129],  // #10B981 emerald
  [239, 68, 68],   // #EF4444 red
  [59, 130, 246],  // #3B82F6 sky blue
];

// Minimal crisp 5x7 uppercase/numeric/symbol bitmap font
const FONT_5X7 = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  'D': ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  'J': ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function sanitizeText(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[₂]/g, '2')
    .replace(/[₃]/g, '3')
    .replace(/[₄]/g, '4')
    .replace(/[—–]/g, '-')
    .replace(/[^A-Z0-9%.()/: \-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createCanvas(width, height) {
  const buf = Buffer.alloc(width * height * 4);
  // Fill white
  buf.fill(255);

  const blendPixel = (x, y, r, g, b, a = 1) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const alpha = Math.max(0, Math.min(1, a));
    const idx = (iy * width + ix) * 4;
    buf[idx] = Math.round(r * alpha + buf[idx] * (1 - alpha));
    buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * (1 - alpha));
    buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * (1 - alpha));
    buf[idx + 3] = 255;
  };

  const drawFilledCircle = (cx, cy, radius, rgb) => {
    const minX = Math.floor(cx - radius - 2);
    const maxX = Math.ceil(cx + radius + 2);
    const minY = Math.floor(cy - radius - 2);
    const maxY = Math.ceil(cy + radius + 2);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist <= radius - 0.5) {
          blendPixel(x, y, rgb[0], rgb[1], rgb[2], 1);
        } else if (dist <= radius + 0.5) {
          blendPixel(x, y, rgb[0], rgb[1], rgb[2], radius + 0.5 - dist);
        }
      }
    }
  };

  const drawRect = (x0, y0, w, h, rgb) => {
    for (let y = Math.floor(y0); y < Math.ceil(y0 + h); y++) {
      for (let x = Math.floor(x0); x < Math.ceil(x0 + w); x++) {
        blendPixel(x, y, rgb[0], rgb[1], rgb[2], 1);
      }
    }
  };

  const drawText = (text, x, y, scale, rgb, align = 'left', bold = false) => {
    const clean = sanitizeText(text);
    if (!clean) return;
    const charW = 5 * scale;
    const gap = Math.max(1, scale);
    const totalW = clean.length * (charW + gap) - gap;
    let startX = x;
    if (align === 'center') startX = Math.round(x - totalW / 2);
    else if (align === 'right') startX = Math.round(x - totalW);

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const glyph = FONT_5X7[ch] || FONT_5X7[' '];
      const gx = startX + i * (charW + gap);
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] === '1') {
            drawRect(gx + col * scale, y + row * scale, bold ? scale + 1 : scale, scale, rgb);
          }
        }
      }
    }
  };

  return { width, height, buf, blendPixel, drawFilledCircle, drawRect, drawText };
}

/**
 * Generates a clean PNG donut chart + legend matching the Plant IQ dashboard style.
 *
 * @param {Object} opts
 * @param {string} opts.title - e.g. "OVERALL AVERAGE"
 * @param {string} opts.centerLabel - e.g. "AVG VALUES"
 * @param {Array<{label: string, value: number}>} opts.items - parameter averages
 * @returns {{ buffer: Buffer, width: number, height: number } | null}
 */
function generateDonutChartPng({ title = 'OVERALL AVERAGE', centerValue = null, centerLabel = 'PARAMETERS', items = [] }) {
  const validItems = items
    .map((it) => ({
      label: sanitizeText(it.label),
      value: Number(it.value),
    }))
    .filter((it) => it.label && Number.isFinite(it.value) && it.value > 0);

  if (validItems.length === 0) return null;

  const total = validItems.reduce((sum, it) => sum + it.value, 0);
  if (total <= 0) return null;

  // Sort largest to smallest for clean donut & legend
  validItems.sort((a, b) => b.value - a.value);

  const slices = [];
  let angleCursor = -Math.PI / 2; // Start at 12 o'clock
  validItems.forEach((it, idx) => {
    const share = it.value / total;
    const sweep = share * Math.PI * 2;
    slices.push({
      ...it,
      share,
      pct: share * 100,
      startAngle: angleCursor,
      endAngle: angleCursor + sweep,
      midAngle: angleCursor + sweep / 2,
      color: PALETTE[idx % PALETTE.length],
    });
    angleCursor += sweep;
  });

  const rowHeight = 28;
  const legendHeaderHeight = 46;
  const legendHeight = legendHeaderHeight + slices.length * rowHeight + 24;
  const minChartHeight = 290;
  const height = Math.max(minChartHeight, legendHeight + 30);
  const width = 760;

  const canvas = createCanvas(width, height);
  const cx = 150;
  const cy = Math.round(height / 2);
  const outerR = 112;
  const innerR = 62;
  const sepAngle = slices.length > 1 ? 0.025 : 0; // white gap between slices

  // Draw anti-aliased donut slices
  const minX = Math.floor(cx - outerR - 2);
  const maxX = Math.ceil(cx + outerR + 2);
  const minY = Math.floor(cy - outerR - 2);
  const maxY = Math.ceil(cy + outerR + 2);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < innerR - 1 || dist > outerR + 1) continue;

      let alphaRing = 1;
      if (dist > outerR - 0.5) alphaRing = Math.min(alphaRing, outerR + 0.5 - dist);
      if (dist < innerR + 0.5) alphaRing = Math.min(alphaRing, dist - (innerR - 0.5));
      if (alphaRing <= 0) continue;

      let angle = Math.atan2(dy, dx);
      if (angle < -Math.PI / 2) angle += Math.PI * 2;

      for (const s of slices) {
        const sStart = s.startAngle + sepAngle / 2;
        const sEnd = s.endAngle - sepAngle / 2;
        if (angle >= sStart && angle <= sEnd) {
          canvas.blendPixel(x, y, s.color[0], s.color[1], s.color[2], alphaRing);
          break;
        }
      }
    }
  }

  // Draw percentage labels inside slices >= 5%
  const labelR = (outerR + innerR) / 2;
  for (const s of slices) {
    if (s.pct >= 5) {
      const lx = Math.round(cx + Math.cos(s.midAngle) * labelR);
      const ly = Math.round(cy + Math.sin(s.midAngle) * labelR) - 6;
      const pctText = `${Math.round(s.pct)}%`;
      canvas.drawText(pctText, lx, ly, 2, [255, 255, 255], 'center', true);
    }
  }

  // Draw center text
  const mainCenter = centerValue !== null && centerValue !== undefined ? String(centerValue) : String(slices.length);
  canvas.drawText(mainCenter, cx, cy - 22, 4, [15, 23, 42], 'center', true);
  canvas.drawText(centerLabel, cx, cy + 12, 1, [100, 116, 139], 'center', false);

  // Draw right-side legend header
  const legendX = 310;
  const legendTop = Math.max(24, Math.round((height - legendHeight) / 2) + 8);
  const headerText = `${title} (${slices.length})`;
  canvas.drawText(headerText, legendX, legendTop, 2, [71, 85, 105], 'left', true);

  // Divider line
  canvas.drawRect(legendX, legendTop + 22, width - legendX - 24, 1, [226, 232, 240]);

  // Draw legend rows
  slices.forEach((s, idx) => {
    const ry = legendTop + legendHeaderHeight + idx * rowHeight;
    // Colored dot
    canvas.drawFilledCircle(legendX + 7, ry + 7, 6, s.color);

    const avgStr = s.value >= 100 ? s.value.toFixed(1) : s.value.toFixed(2);
    const pctStr = s.pct.toFixed(1);
    const maxLabelChars = 22;
    const shortLabel = s.label.length > maxLabelChars ? `${s.label.slice(0, maxLabelChars - 1)}.` : s.label;
    const rowText = `${shortLabel} - ${avgStr} (${pctStr}%)`;
    canvas.drawText(rowText, legendX + 24, ry, 2, [30, 41, 59], 'left', false);
  });

  // Subtle outer border around card
  const borderColor = [226, 232, 240];
  canvas.drawRect(0, 0, width, 1, borderColor);
  canvas.drawRect(0, height - 1, width, 1, borderColor);
  canvas.drawRect(0, 0, 1, height, borderColor);
  canvas.drawRect(width - 1, 0, 1, height, borderColor);

  const buffer = encodePng(width, height, canvas.buf);
  return { buffer, width, height };
}

module.exports = { generateDonutChartPng };
