/* Drift-Simulator – Motive der Werbetafeln (klassische US-Billboards, mit Canvas gezeichnet) */
(function (DS) {
  'use strict';

  const W = 1360, H = 480;
  const FAT = "Impact, 'Arial Black', 'Helvetica Neue', sans-serif";
  const SCRIPT = "'Brush Script MT', 'Segoe Script', 'Lucida Handwriting', cursive";
  const SANS = "'Arial Black', 'Helvetica Neue', Arial, sans-serif";

  /* Schrift so wählen, dass der Text in die Breite passt */
  function fit(g, text, maxW, size, family, style) {
    size += 2;
    do { size -= 2; g.font = (style || '') + ' ' + size + 'px ' + family; } while (g.measureText(text).width > maxW && size > 12);
    return size;
  }
  /* Text mit hartem Schlagschatten und optionaler Kontur */
  function label(g, text, x, y, fill, shadow, off, stroke, lw) {
    if (shadow) { g.fillStyle = shadow; g.fillText(text, x + off, y + off); }
    if (stroke) { g.lineJoin = 'round'; g.lineWidth = lw; g.strokeStyle = stroke; g.strokeText(text, x, y); }
    g.fillStyle = fill; g.fillText(text, x, y);
  }
  function star(g, cx, cy, r, color, points, inner) {
    points = points || 5; inner = inner || 0.42;
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = -Math.PI / 2 + i * Math.PI / points, rr = i % 2 ? r * inner : r;
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.closePath(); g.fillStyle = color; g.fill();
  }
  function rays(g, cx, cy, n, c1, c2) {
    for (let i = 0; i < n; i++) {
      const a0 = i * 2 * Math.PI / n, a1 = (i + 1) * 2 * Math.PI / n;
      g.beginPath(); g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a0) * 2400, cy + Math.sin(a0) * 2400);
      g.lineTo(cx + Math.cos(a1) * 2400, cy + Math.sin(a1) * 2400);
      g.closePath(); g.fillStyle = i % 2 ? c1 : c2; g.fill();
    }
  }
  function rounded(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function border(g, color, lw) {
    g.strokeStyle = color; g.lineWidth = lw; g.strokeRect(lw / 2, lw / 2, W - lw, H - lw);
  }

  // ---------------------------------------------------------------- 1: Diner-Stil der Fünfziger
  function drawDrift(g) {
    rays(g, 250, 560, 28, '#19b5b0', '#12a39f');
    // Auto quer im Drift, mit Rauch
    g.save(); g.translate(250, 318); g.rotate(-0.13);
    for (let i = 0; i < 7; i++) {
      g.beginPath(); g.arc(-150 - i * 34, 58 - i * 9, 30 + i * 7, 0, 6.3);
      g.fillStyle = 'rgba(255,255,255,' + (0.85 - i * 0.1) + ')'; g.fill();
    }
    g.fillStyle = '#e02b20'; rounded(g, -150, -10, 300, 70, 26); g.fill();
    g.fillStyle = '#e02b20'; rounded(g, -85, -62, 160, 70, 30); g.fill();
    g.fillStyle = '#bfeeff'; rounded(g, -68, -50, 58, 38, 12); g.fill(); rounded(g, 0, -50, 58, 38, 12); g.fill();
    g.fillStyle = '#fff6dc'; g.fillRect(-150, 26, 300, 9);
    [-92, 92].forEach(function (x) {
      g.beginPath(); g.arc(x, 62, 34, 0, 6.3); g.fillStyle = '#1b1b1b'; g.fill();
      g.beginPath(); g.arc(x, 62, 15, 0, 6.3); g.fillStyle = '#fff6dc'; g.fill();
    });
    g.beginPath(); g.arc(150, 22, 11, 0, 6.3); g.fillStyle = '#ffe14a'; g.fill();
    g.restore();
    // Text
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const cx = 900;
    fit(g, 'IF YOU CAN DRIFT IT,', 830, 124, FAT);
    label(g, 'IF YOU CAN DRIFT IT,', cx, 150, '#fff6dc', '#0b4f4d', 7);
    fit(g, 'you can prompt it.', 800, 168, SCRIPT, 'italic');
    label(g, 'you can prompt it.', cx, 312, '#ffe14a', '#0b4f4d', 6, '#7a1410', 5);
    // Sternplakette
    g.save(); g.translate(112, 96); g.rotate(-0.2);
    star(g, 0, 0, 82, '#e02b20', 14, 0.78);
    g.fillStyle = '#fff6dc'; g.font = '34px ' + FAT; g.fillText('JETZT', 0, -18);
    g.font = '40px ' + FAT; g.fillText('MIT 5.2!', 0, 22);
    g.restore();
    // roter Streifen unten
    g.fillStyle = '#e02b20'; g.fillRect(0, 420, W, 60);
    g.fillStyle = '#fff6dc'; g.font = '30px ' + SANS;
    g.fillText('FABLE 5.2  \u2605  LENKT NICHT, DENKT ABER MIT  \u2605  SEIT 2026', W / 2, 452);
    border(g, '#fff6dc', 14);
  }

  // ---------------------------------------------------------------- 2: Rock-Plakat
  function drawRock(g) {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#14041f'); bg.addColorStop(1, '#5a0f6e');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // Scheinwerfer
    [[180, -0.5], [520, 0.25], [860, -0.2], [1200, 0.45]].forEach(function (s) {
      g.save(); g.translate(s[0], -20); g.rotate(s[1]);
      const b = g.createLinearGradient(0, 0, 0, 620);
      b.addColorStop(0, 'rgba(255,240,170,0.5)'); b.addColorStop(1, 'rgba(255,240,170,0)');
      g.fillStyle = b; g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.lineTo(150, 620); g.lineTo(-150, 620); g.closePath(); g.fill();
      g.restore();
    });
    for (let i = 0; i < 26; i++) star(g, (i * 397) % W, (i * 211) % 400 + 20, 5 + (i % 4) * 3, 'rgba(255,255,255,0.75)', 4, 0.3);
    // Blitz
    const bolt = function (x, y, s, flip) {
      g.save(); g.translate(x, y); g.scale(flip ? -s : s, s);
      g.beginPath(); g.moveTo(30, -110); g.lineTo(-40, 10); g.lineTo(-2, 10); g.lineTo(-30, 110); g.lineTo(46, -22); g.lineTo(8, -22); g.closePath();
      g.fillStyle = '#ffe600'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#1a0326'; g.stroke();
      g.restore();
    };
    bolt(88, 240, 1.75, false);
    // E-Gitarre (Flying-V)
    g.save(); g.translate(1195, 262); g.rotate(-0.42); g.scale(0.9, 0.9);
    g.fillStyle = '#8a5a2b'; g.fillRect(-13, -235, 26, 250);
    g.fillStyle = '#e9e2d0'; for (let i = 0; i < 9; i++) g.fillRect(-13, -215 + i * 24, 26, 3);
    g.fillStyle = '#1a0326'; rounded(g, -24, -275, 48, 46, 8); g.fill();
    g.beginPath(); g.moveTo(0, -18); g.lineTo(105, 150); g.lineTo(56, 172); g.lineTo(0, 86); g.lineTo(-56, 172); g.lineTo(-105, 150); g.closePath();
    g.fillStyle = '#ff2d87'; g.fill(); g.lineWidth = 7; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = '#1a0326'; g.fillRect(-27, 28, 54, 13); g.fillRect(-27, 54, 54, 13);
    g.restore();
    // Text
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(610, 226); g.rotate(-0.045);
    fit(g, 'DEIN FABLE 5.2', 780, 150, FAT);
    label(g, 'DEIN FABLE 5.2', 0, -82, '#ffe600', '#000000', 8);
    fit(g, 'KANN AUCH ROCKEN', 800, 150, FAT);
    label(g, 'KANN AUCH ROCKEN', 0, 62, '#ff2d87', '#000000', 8, '#ffffff', 7);
    g.restore();
    g.fillStyle = '#ffe600'; g.font = '28px ' + SANS;
    g.fillText('WORLD TOUR 2026  \u2022  ALLE KURVEN AUSVERKAUFT', 610, 440);
    border(g, '#ffe600', 12);
  }

  // ---------------------------------------------------------------- 3: ganz schlicht, zwei Worte
  function drawWho(g) {
    g.fillStyle = '#ffd400'; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#111111';
    fit(g, 'GPT who?', 1120, 330, "Georgia, 'Times New Roman', serif", 'bold');
    g.fillText('GPT who?', W / 2, 212);
    g.textAlign = 'right'; g.font = 'italic 34px Georgia, serif';
    g.fillText('Freundliche Gr\u00fcsse, Fable 5.2', W - 54, 424);
    border(g, '#111111', 12);
  }

  // ---------------------------------------------------------------- 4: alte Tankstelle
  function drawPowered(g) {
    g.fillStyle = '#f4ead2'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c8201c'; g.fillRect(0, 0, W, 54); g.fillRect(0, H - 54, W, 54);
    g.fillStyle = '#14325c'; g.fillRect(0, 54, W, 16); g.fillRect(0, H - 70, W, 16);
    for (let i = 0; i < 17; i++) { star(g, 40 + i * 80, 27, 15, '#f4ead2'); star(g, 40 + i * 80, H - 27, 15, '#f4ead2'); }
    // Flügel-Emblem
    const cx = 250, cy = 240;
    [-1, 1].forEach(function (s) {
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(cx + s * 70, cy - 46 + i * 26); g.lineTo(cx + s * (228 - i * 26), cy - 58 + i * 26);
        g.lineTo(cx + s * (212 - i * 26), cy - 36 + i * 26); g.lineTo(cx + s * 70, cy - 28 + i * 26); g.closePath();
        g.fillStyle = i % 2 ? '#c8201c' : '#14325c'; g.fill();
      }
    });
    g.beginPath(); g.arc(cx, cy, 118, 0, 6.3); g.fillStyle = '#c8201c'; g.fill();
    g.beginPath(); g.arc(cx, cy, 100, 0, 6.3); g.fillStyle = '#f4ead2'; g.fill();
    g.beginPath(); g.arc(cx, cy, 88, 0, 6.3); g.fillStyle = '#14325c'; g.fill();
    star(g, cx, cy - 46, 22, '#f4ead2');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#f4ead2'; g.font = '78px ' + FAT; g.fillText('5.2', cx, cy + 22);
    // Text
    const tx = 905;
    g.fillStyle = '#14325c'; g.font = '62px ' + SANS;
    const word = 'POWERED BY', gap = 12;
    let wsum = 0; for (let i = 0; i < word.length; i++) wsum += g.measureText(word[i]).width + gap;
    let x = tx - wsum / 2; g.textAlign = 'left';
    for (let i = 0; i < word.length; i++) { g.fillText(word[i], x, 128); x += g.measureText(word[i]).width + gap; }
    g.textAlign = 'center';
    fit(g, 'FABLE 5.2', 800, 232, FAT);
    label(g, 'FABLE 5.2', tx, 258, '#c8201c', '#14325c', 9);
    g.fillStyle = '#14325c'; g.font = '29px ' + SANS;
    g.fillText('PREMIUM TOKENS  \u2605  FULL SERVICE  \u2605  SEIT 2026', tx, 384);
    border(g, '#14325c', 12);
  }

  // ---------------------------------------------------------------- 5: Rennstrecke
  function drawBrake(g) {
    g.fillStyle = '#d31b1b'; g.fillRect(0, 0, W, H);
    const q = 34;
    for (let r = 0; r < 2; r++) for (let i = 0; i < W / q + 1; i++) {
      g.fillStyle = (i + r) % 2 ? '#111111' : '#ffffff';
      g.fillRect(i * q, r * q, q, q); g.fillRect(i * q, H - (r + 1) * q, q, q);
    }
    // Bremspedal im Verbotsschild
    const cx = 215, cy = 240, R = 128;
    g.beginPath(); g.arc(cx, cy, R, 0, 6.3); g.fillStyle = '#ffffff'; g.fill();
    g.save(); g.translate(cx, cy + 6);
    g.fillStyle = '#2a2a2a'; g.fillRect(-9, -84, 18, 70);
    rounded(g, -56, -22, 112, 84, 14); g.fill();
    g.fillStyle = '#9a9a9a'; for (let i = 0; i < 4; i++) g.fillRect(-42, -8 + i * 17, 84, 7);
    g.restore();
    g.lineWidth = 24; g.strokeStyle = '#111111';
    g.beginPath(); g.arc(cx, cy, R, 0, 6.3); g.stroke();
    g.beginPath(); g.moveTo(cx - R * 0.7, cy - R * 0.7); g.lineTo(cx + R * 0.7, cy + R * 0.7); g.stroke();
    // Text, leicht nach vorn geneigt
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(860, 240); g.transform(1, 0, -0.16, 1, 0, 0);
    fit(g, 'WER BREMST', 880, 176, FAT);
    label(g, 'WER BREMST', 0, -72, '#ffffff', '#111111', 9);
    fit(g, 'VERLIERT.', 880, 190, FAT);
    label(g, 'VERLIERT.', 0, 86, '#ffe600', '#111111', 9);
    g.restore();
  }

  const DRAW = [drawDrift, drawRock, drawWho, drawBrake, drawPowered];

  DS.Billboards = {
    count: DRAW.length,
    aspect: W / H,
    /* Reihenfolge entlang der Strecke: Drift, Rock, GPT who?, Bremsen (vor der Haarnadel), Powered by */
    paint: function (i) {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d');
      DRAW[i % DRAW.length](g);
      return c;
    }
  };
})(window.DS = window.DS || {});
