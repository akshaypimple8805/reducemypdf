/*!
 * ReduceMyPDF - Client-Side Studio UI Controller
 * Wires global shell (#theme-toggle, #nav-toggle, #nav-start-btn, #lang-switcher,
 * #mobile-sticky-bar, #btn-copy-email, #contact-form), 100% #i18n-data localized strings,
 * drag-and-drop batch PDF queue, presets + Target KB chips, Pro Options drawer,
 * live before/after canvas preview, and 1-click PDF / ZIP downloads.
 */
(function () {
  'use strict';

  var THEME_KEY = 'rmp_theme_v1';
  var MAX_BATCH_FILES = 20;

  var I18N = {};
  try {
    var i18nEl = document.getElementById('i18n-data');
    if (i18nEl && i18nEl.textContent) {
      var parsed = JSON.parse(i18nEl.textContent);
      if (parsed && typeof parsed === 'object') {
        I18N = parsed;
      }
    }
  } catch (e) {
    I18N = {};
  }

  function tx(key, fallback) {
    if (I18N && typeof I18N[key] === 'string' && I18N[key]) {
      return I18N[key];
    }
    if (I18N && I18N.ui && typeof I18N.ui[key] === 'string' && I18N.ui[key]) {
      return I18N.ui[key];
    }
    return fallback != null ? String(fallback) : '';
  }

  function txFmt(key, fallback, vars) {
    var str = tx(key, fallback);
    if (!vars) return str;
    Object.keys(vars).forEach(function (k) {
      str = str.split('{' + k + '}').join(String(vars[k]));
    });
    return str;
  }

  function $(id) {
    return document.getElementById(id);
  }

  function qs(root, sel) {
    return root ? root.querySelector(sel) : null;
  }

  function qsa(root, sel) {
    return root ? Array.prototype.slice.call(root.querySelectorAll(sel)) : [];
  }

  function escHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatSize(bytes) {
    var b = Math.max(0, Number(bytes) || 0);
    var kb = b / 1024;
    if (kb >= 1024) {
      return (kb / 1024).toFixed(2) + ' MB';
    }
    if (kb >= 10) {
      return Math.round(kb) + ' KB';
    }
    return kb.toFixed(1) + ' KB';
  }

  function stripPdfExt(name) {
    var s = String(name || 'document');
    return s.replace(/\.pdf$/i, '') || 'document';
  }

  function buildCompressedFilename(name) {
    var base = stripPdfExt(name).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
    return (base || 'document') + '-compressed.pdf';
  }

  function triggerDownload(blob, filename) {
    if (!blob) return;
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1800);
  }

  function setStatusToast(msg, isError) {
    var box = $('export-status');
    if (!box) return;
    box.textContent = msg;
    box.hidden = false;
    box.classList.toggle('is-error', Boolean(isError));
    clearTimeout(box._hideTimer);
    box._hideTimer = setTimeout(function () {
      box.hidden = true;
    }, 4000);
  }

  /* ========================================================================
     Global Shell Controls: Theme, Nav Drawer, Start CTA, Lang, Email, Form
     ======================================================================== */
  function initThemeToggle() {
    var html = document.documentElement;
    var btn = $('theme-toggle');
    var saved = '';
    try {
      saved = localStorage.getItem(THEME_KEY) || '';
    } catch (e) {
      saved = '';
    }
    var initial = (saved === 'dark' || saved === 'day')
      ? saved
      : (html.getAttribute('data-theme') || 'day');

    function applyTheme(mode) {
      var theme = mode === 'dark' ? 'dark' : 'day';
      html.setAttribute('data-theme', theme);
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch (e) {}

      var sun = $('icon-sun');
      var moon = $('icon-moon');
      if (sun) sun.toggleAttribute('hidden', theme !== 'dark');
      if (moon) moon.toggleAttribute('hidden', theme === 'dark');

      if (btn) {
        btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
        btn.setAttribute(
          'aria-label',
          theme === 'dark'
            ? tx('themeLight', 'Switch to light mode')
            : tx('themeDark', 'Switch to dark mode')
        );
      }
    }

    applyTheme(initial);

    if (btn) {
      btn.addEventListener('click', function () {
        var cur = html.getAttribute('data-theme');
        applyTheme(cur === 'dark' ? 'day' : 'dark');
      });
    }
  }

  function initNavDrawer() {
    var toggle = $('nav-toggle');
    var nav = $('main-nav');
    var setOpen = function () {};
    if (toggle && nav) {
      setOpen = function (open) {
        nav.classList.toggle('open', open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      };
      toggle.addEventListener('click', function () {
        setOpen(!nav.classList.contains('open'));
      });
      qsa(nav, 'a').forEach(function (link) {
        link.addEventListener('click', function () {
          setOpen(false);
        });
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && nav.classList.contains('open')) {
          setOpen(false);
        }
      });
    }

    function focusWorkbench(ev) {
      var target = $('tool-shell') || $('drop-zone') || $('calculator');
      if (!target) return false;
      if (ev && ev.preventDefault) ev.preventDefault();
      setOpen(false);
      var header = $('site-header');
      var offset = (header ? header.getBoundingClientRect().height : 64) + 12;
      var top = Math.max(0, Math.round(target.getBoundingClientRect().top + window.pageYOffset - offset));
      window.scrollTo({ top: top, behavior: 'smooth' });
      var spot = $('drop-zone') || target;
      spot.classList.remove('is-spotlight');
      void spot.offsetWidth;
      spot.classList.add('is-spotlight');
      clearTimeout(spot._spotTimer);
      spot._spotTimer = setTimeout(function () {
        spot.classList.remove('is-spotlight');
      }, 1500);
      if (spot.focus) {
        try {
          spot.focus({ preventScroll: true });
        } catch (err) {}
      }
      return true;
    }

    var startBtn = $('nav-start-btn');
    if (startBtn) {
      startBtn.addEventListener('click', function (ev) {
        focusWorkbench(ev);
      });
    }

    if (window.location.hash === '#tool-shell' || window.location.hash === '#calculator') {
      setTimeout(function () {
        focusWorkbench();
      }, 90);
    }
  }

  function initLangSwitcher() {
    var sel = $('lang-switcher');
    if (!sel) return;
    sel.addEventListener('change', function () {
      var code = String(sel.value || 'en').trim();
      var target = code === 'en' ? '/' : '/' + code + '/';
      if (window.location.pathname !== target) {
        window.location.href = target;
      }
    });
  }

  function initSupportControls() {
    var copyBtn = $('btn-copy-email');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var email = copyBtn.getAttribute('data-email') || 'kpimple234+pdf@gmail.com';
        var doneLabel = tx('copiedEmail', 'Copied');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(email).then(function () {
            setStatusToast(doneLabel + ': ' + email, false);
          }).catch(function () {
            setStatusToast(email, false);
          });
        } else {
          setStatusToast(email, false);
        }
      });
    }

    var contactForm = $('contact-form');
    if (contactForm) {
      contactForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var emailInput = qs(contactForm, 'input[type="email"]');
        var msgInput = qs(contactForm, 'textarea');
        var statusEl = $('contact-status') || $('export-status');
        var emailVal = emailInput ? String(emailInput.value || '').trim() : '';
        var msgVal = msgInput ? String(msgInput.value || '').trim() : '';
        var valid = emailVal.indexOf('@') > 0 && msgVal.length >= 6;
        var text = valid
          ? tx('contactSuccess', 'Message prepared for kpimple234+pdf@gmail.com.')
          : tx('contactError', 'Please enter a valid email and message.');
        if (statusEl) {
          statusEl.textContent = text;
          statusEl.hidden = false;
          statusEl.classList.toggle('is-error', !valid);
        }
        if (valid) {
          contactForm.reset();
        }
      });
    }
  }

  /* ========================================================================
     Synthetic High-Res Demo PDF Builder (Zero Network Requests)
     ======================================================================== */
  async function createDemoSamplePdfBytes() {
    var canvas = document.createElement('canvas');
    canvas.width = 1240;
    canvas.height = 1754;
    var ctx = canvas.getContext('2d');

    // Draw realistic scanned invoice / study document page
    ctx.fillStyle = '#fdfbf7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle paper grain / gradient header
    var grad = ctx.createLinearGradient(0, 0, canvas.width, 260);
    grad.addColorStop(0, '#1d4ed8');
    grad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = grad;
    ctx.fillRect(72, 72, canvas.width - 144, 180);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText('SAMPLE DOCUMENT REPORT', 110, 152);
    ctx.font = '26px sans-serif';
    ctx.fillStyle = '#dbeafe';
    ctx.fillText('ReduceMyPDF Local Compression Demo - High-Resolution Raster Page', 110, 204);

    // Draw high-detail photo/chart block to simulate heavy embedded scan imagery
    var photoX = 72;
    var photoY = 300;
    var photoW = canvas.width - 144;
    var photoH = 620;
    var pGrad = ctx.createRadialGradient(photoX + 360, photoY + 260, 40, photoX + 520, photoY + 320, 620);
    pGrad.addColorStop(0, '#f59e0b');
    pGrad.addColorStop(0.45, '#dc2626');
    pGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = pGrad;
    ctx.fillRect(photoX, photoY, photoW, photoH);

    for (var i = 0; i < 420; i++) {
      ctx.fillStyle = 'rgba(' + ((i * 53) % 255) + ',' + ((i * 97) % 255) + ',' + ((i * 151) % 255) + ',0.22)';
      ctx.beginPath();
      ctx.arc(
        photoX + 40 + ((i * 173) % (photoW - 80)),
        photoY + 40 + ((i * 211) % (photoH - 80)),
        14 + (i % 38),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Text lines below image
    ctx.fillStyle = '#161b26';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('Quarterly Summary & Embedded Scan Benchmark', 72, 1000);
    ctx.font = '24px sans-serif';
    ctx.fillStyle = '#475569';
    for (var line = 0; line < 11; line++) {
      ctx.fillText(
        'Row ' + (line + 1) + ': High-resolution raster scan data compressed privately inside browser memory.',
        72,
        1060 + line * 52
      );
    }

    var jpegBytes = await new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        blob.arrayBuffer().then(function (buf) {
          resolve(new Uint8Array(buf));
        });
      }, 'image/jpeg', 0.95);
    });

    // Build a valid PDF 1.4 containing the high-res JPEG + XMP Metadata bloat
    var enc = new TextEncoder();
    var parts = [];
    var pos = 0;
    var offsets = [0];

    function pushBytes(u8) {
      parts.push(u8);
      pos += u8.length;
    }
    function pushAscii(str) {
      pushBytes(enc.encode(str));
    }

    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    var xmpPad = '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
      new Array(120).join('<!-- sample xmp bloat metadata block -->') + '</x:xmpmeta><?xpacket end="w"?>';

    offsets.push(pos);
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R /Metadata 6 0 R >>\nendobj\n');

    offsets.push(pos);
    pushAscii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    offsets.push(pos);
    pushAscii('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');

    offsets.push(pos);
    pushAscii(
      '4 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 ' +
      '/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpegBytes.length + ' >>\nstream\n'
    );
    pushBytes(jpegBytes);
    pushAscii('\nendstream\nendobj\n');

    var contentStr = 'q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';
    offsets.push(pos);
    pushAscii('5 0 obj\n<< /Length ' + contentStr.length + ' >>\nstream\n' + contentStr + 'endstream\nendobj\n');

    offsets.push(pos);
    pushAscii('6 0 obj\n<< /Type /Metadata /Subtype /XML /Length ' + xmpPad.length + ' >>\nstream\n' + xmpPad + '\nendstream\nendobj\n');

    var xrefPos = pos;
    var xref = 'xref\n0 7\n0000000000 65535 f \n';
    for (var k = 1; k <= 6; k++) {
      xref += ('0000000000' + offsets[k]).slice(-10) + ' 00000 n \n';
    }
    pushAscii(xref);
    pushAscii('trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    var total = 0;
    for (var p = 0; p < parts.length; p++) total += parts[p].length;
    var out = new Uint8Array(total);
    var w = 0;
    for (var q = 0; q < parts.length; q++) {
      out.set(parts[q], w);
      w += parts[q].length;
    }
    return out;
  }

  /* ========================================================================
     Canvas Preview Renderer (Original vs Compressed)
     ======================================================================== */
  async function drawPdfPreviewCanvas(canvas, pdfBytes, fallbackLabel) {
    if (!canvas || !window.ReduceMyPDFEngine) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var cw = canvas.width || 280;
    var ch = canvas.height || 360;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);

    try {
      var info = await window.ReduceMyPDFEngine.inspectPdf(pdfBytes);
      if (info && info.firstImage) {
        var img = info.firstImage;
        if (img.kind === 'jpeg' && typeof createImageBitmap === 'function') {
          var bmp = await createImageBitmap(new Blob([img.bytes], { type: 'image/jpeg' }));
          var scale = Math.min((cw - 16) / bmp.width, (ch - 16) / bmp.height);
          var dw = Math.round(bmp.width * scale);
          var dh = Math.round(bmp.height * scale);
          ctx.drawImage(bmp, Math.round((cw - dw) / 2), Math.round((ch - dh) / 2), dw, dh);
          if (typeof bmp.close === 'function') bmp.close();
          return;
        }
        if (img.kind === 'rgba' && img.rgba) {
          var tmp = document.createElement('canvas');
          tmp.width = img.width;
          tmp.height = img.height;
          var tctx = tmp.getContext('2d');
          var idata = new ImageData(img.rgba, img.width, img.height);
          tctx.putImageData(idata, 0, 0);
          var s2 = Math.min((cw - 16) / img.width, (ch - 16) / img.height);
          var dw2 = Math.round(img.width * s2);
          var dh2 = Math.round(img.height * s2);
          ctx.drawImage(tmp, Math.round((cw - dw2) / 2), Math.round((ch - dh2) / 2), dw2, dh2);
          return;
        }
      }
      // Vector / text-only PDF wireframe thumbnail
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(18, 18, cw - 36, ch - 36);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(36, 44, cw - 72, 18);
      for (var r = 0; r < 8; r++) {
        ctx.fillStyle = r % 3 === 0 ? '#cbd5e1' : '#f1f5f9';
        ctx.fillRect(36, 86 + r * 24, cw - 72 - (r % 2) * 38, 10);
      }
      ctx.fillStyle = '#475569';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fallbackLabel || tx('previewUnavailable', 'Vector / text PDF'), cw / 2, ch - 34);
    } catch (e) {
      ctx.fillStyle = '#64748b';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fallbackLabel || tx('previewUnavailable', 'Preview unavailable'), cw / 2, ch / 2);
    }
  }

  /* ========================================================================
     Main Interactive PDF Studio Controller
     ======================================================================== */
  function initPdfStudio() {
    var engine = window.ReduceMyPDFEngine;
    if (!engine) return;

    var shell = $('tool-shell');
    var dropZone = $('drop-zone');
    var uploadStatusBar = $('upload-status-bar');
    if (!uploadStatusBar && dropZone && dropZone.parentNode) {
      uploadStatusBar = document.createElement('div');
      uploadStatusBar.id = 'upload-status-bar';
      uploadStatusBar.className = 'upload-status-bar';
      uploadStatusBar.hidden = true;
      uploadStatusBar.setAttribute('aria-live', 'polite');
      dropZone.parentNode.insertBefore(uploadStatusBar, dropZone.nextSibling);
    }
    var fileInput = $('file-input');
    var selectBtn = $('btn-select-files');
    var demoBtn = $('btn-demo-sample');
    var clearBtn = $('btn-clear-all');
    var compressBtn = $('btn-compress');

    var presetBtns = [
      $('preset-light'),
      $('preset-balanced'),
      $('preset-extreme'),
      $('preset-target-kb')
    ].filter(Boolean);

    var sizeChips = qsa(document, '[data-target-kb]');
    var targetKbWrap = $('target-kb-wrap');
    var targetKbInput = $('target-kb-input');

    var proToggle = $('pro-options-toggle');
    var proPanel = $('pro-options-panel');
    var optMaxDpi = $('opt-max-dpi');
    var optGrayscale = $('opt-grayscale');
    var optStripMeta = $('opt-strip-meta');
    var optFlatten = $('opt-flatten');

    var progressWrap = $('progress-wrap');
    var progressBar = $('progress-bar');
    var progressText = $('progress-text');
    var fileListEl = $('file-list');

    var resultCard = $('result-card');
    var sumOrigEl = $('summary-orig-size');
    var sumNewEl = $('summary-new-size');
    var sumPctEl = $('summary-saved-pct');
    var sumNoteEl = $('summary-note');
    var dlPrimaryBtn = $('btn-download-primary');
    var dlZipBtn = $('btn-download-zip');

    var previewWrap = $('preview-wrap');
    var previewOrigCanvas = $('preview-orig-canvas');
    var previewNewCanvas = $('preview-new-canvas');
    var previewMetaEl = $('preview-meta');

    var stickyBar = $('mobile-sticky-bar');
    var stickySavings = $('sticky-savings-text');
    var stickyCta = $('sticky-cta-btn');

    if (!dropZone && !fileListEl && !compressBtn) return;

    var currentRunId = 0;
    var kbDebounceTimer = null;

    var state = {
      preset: 'balanced',
      targetKB: 0,
      items: [], // { id, name, origBytes, origU8, newBytes, newBlob, pageCount, status, error, warning }
      isRunning: false,
      nextId: 1
    };

    // Read tool mode & defaults from body / #tool-shell
    var bodyMode = document.body ? (document.body.getAttribute('data-tool-mode') || '') : '';
    var defaultPreset = shell ? (shell.getAttribute('data-default-preset') || '') : '';
    var defaultKb = shell ? Number(shell.getAttribute('data-default-kb') || 0) : 0;

    if (bodyMode === 'target_100kb') {
      state.preset = 'target_kb';
      state.targetKB = defaultKb || 100;
    } else if (bodyMode === 'target_200kb') {
      state.preset = 'target_kb';
      state.targetKB = defaultKb || 200;
    } else if (bodyMode === 'email') {
      state.preset = defaultPreset || 'balanced';
      state.targetKB = defaultKb || 0;
    } else {
      state.preset = defaultPreset || 'balanced';
      state.targetKB = defaultKb || 0;
    }

    function syncPresetUI() {
      presetBtns.forEach(function (btn) {
        var p = btn.getAttribute('data-preset') || '';
        var active = p === state.preset;
        btn.classList.toggle('is-active', active);
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        if (btn.tagName === 'INPUT' && (btn.type === 'radio' || btn.type === 'checkbox')) {
          btn.checked = active;
        }
      });

      var isTarget = state.preset === 'target_kb';
      if (targetKbWrap) {
        targetKbWrap.classList.toggle('is-active', isTarget);
        targetKbWrap.classList.toggle('active', isTarget);
      }
      if (targetKbInput && state.targetKB > 0 && document.activeElement !== targetKbInput) {
        targetKbInput.value = String(state.targetKB);
      }

      sizeChips.forEach(function (chip) {
        var kb = Number(chip.getAttribute('data-target-kb') || 0);
        var active = isTarget && kb > 0 && kb === Number(state.targetKB);
        chip.classList.toggle('is-active', active);
        chip.classList.toggle('active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    presetBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = btn.getAttribute('data-preset');
        if (!p) return;
        clearTimeout(kbDebounceTimer);
        state.preset = p;
        if (p !== 'target_kb') {
          state.targetKB = 0;
        } else if (!state.targetKB) {
          state.targetKB = Number(targetKbInput && targetKbInput.value) || 200;
        }
        syncPresetUI();
        if (state.items.length > 0) {
          runCompressionBatch();
        }
      });
    });

    sizeChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var kb = Number(chip.getAttribute('data-target-kb') || 0);
        if (kb <= 0) return;
        clearTimeout(kbDebounceTimer);
        state.preset = 'target_kb';
        state.targetKB = kb;
        if (targetKbInput) targetKbInput.value = String(kb);
        syncPresetUI();
        if (state.items.length > 0) {
          runCompressionBatch();
        }
      });
    });

    if (targetKbInput) {
      targetKbInput.addEventListener('input', function () {
        var val = Number(targetKbInput.value || 0);
        if (val > 0) {
          state.preset = 'target_kb';
          state.targetKB = val;
        } else if (state.preset === 'target_kb') {
          state.targetKB = 0;
        }
        syncPresetUI();
        clearTimeout(kbDebounceTimer);
        if (val >= 10 && state.items.length > 0) {
          kbDebounceTimer = setTimeout(function () {
            runCompressionBatch();
          }, 300);
        }
      });
    }

    if (proToggle && proPanel) {
      proToggle.addEventListener('click', function () {
        var willOpen = proPanel.hidden;
        proPanel.hidden = !willOpen;
        proToggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
    }

    if (stickyCta) {
      stickyCta.addEventListener('click', function () {
        var dest = (resultCard && !resultCard.hidden) ? resultCard : ($('calculator') || shell || dropZone);
        if (dest) dest.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    function updateStickyBar(doneItems) {
      if (!stickyBar || !stickySavings) return;
      if (!doneItems || doneItems.length === 0) {
        stickySavings.textContent = tx('stickyDefault', 'Ready to shrink PDF');
        return;
      }
      var origTotal = 0;
      var newTotal = 0;
      doneItems.forEach(function (it) {
        origTotal += it.origBytes;
        newTotal += it.newBytes;
      });
      var pct = origTotal > 0 ? Math.round(((origTotal - newTotal) / origTotal) * 100) : 0;
      stickySavings.textContent = txFmt('stickyReady', 'Saved {pct}% ({size})', {
        pct: pct,
        size: formatSize(newTotal),
        orig: formatSize(origTotal),
        new: formatSize(newTotal)
      });
    }

    function getErrorMessage(err) {
      if (!err) return tx('invalidPdfError', 'Could not compress this PDF.');
      if (err.code === 'ENCRYPTED_PDF') {
        return tx('encryptedError', 'This PDF is password-protected. Please unlock it first.');
      }
      if (err.code === 'EMPTY_FILE') {
        return tx('emptyFileError', 'The selected file is empty.');
      }
      if (err.code === 'INVALID_PDF') {
        return tx('invalidPdfError', 'This file is not a valid PDF.');
      }
      return err.message || tx('invalidPdfError', 'Could not compress this PDF.');
    }

    function getWarningMessage(code, compressedBytes, targetKB) {
      if (code === 'VECTOR_ONLY_NO_IMAGES') {
        return tx('vectorOnlyWarning', 'Text/vector PDF has no raster images to downscale further.');
      }
      if (code === 'TARGET_TOO_SMALL') {
        return txFmt('targetClosest', 'Smallest crisp result: {size} (target {target} KB).', {
          size: formatSize(compressedBytes || 0),
          target: targetKB || state.targetKB || ''
        });
      }
      return '';
    }

    function renderUploadStatus(customError, preloadingFiles) {
      if (dropZone) {
        dropZone.classList.toggle('has-files', state.items.length > 0);
      }
      if (!uploadStatusBar) return;

      if (customError) {
        uploadStatusBar.className = 'upload-status-bar is-error';
        uploadStatusBar.hidden = false;
        uploadStatusBar.innerHTML =
          '<div class="upload-status-main">' +
            '<span class="upload-status-icon" aria-hidden="true">!</span>' +
            '<div class="upload-status-text">' +
              '<span class="upload-status-name">' + escHtml(customError) + '</span>' +
            '</div>' +
          '</div>';
        return;
      }

      if (preloadingFiles && preloadingFiles.length > 0) {
        var firstPre = preloadingFiles[0];
        var preLabel = preloadingFiles.length > 1
          ? (preloadingFiles.length + ' PDF · ' + (firstPre.name || 'document.pdf'))
          : (firstPre.name || 'document.pdf');
        var preBytes = preloadingFiles.reduce(function (acc, f) { return acc + (f.size || 0); }, 0);
        uploadStatusBar.className = 'upload-status-bar is-working';
        uploadStatusBar.hidden = false;
        uploadStatusBar.innerHTML =
          '<div class="upload-status-main">' +
            '<span class="upload-status-icon" aria-hidden="true">&#8230;</span>' +
            '<div class="upload-status-text">' +
              '<span class="upload-status-name">' + escHtml(preLabel) + '</span>' +
              '<span class="upload-status-meta">' + escHtml(formatSize(preBytes)) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="upload-status-actions">' +
            '<span class="status-badge is-working">' + escHtml(tx('statusCompressing', 'Compressing...')) + '</span>' +
          '</div>';
        return;
      }

      if (state.items.length === 0) {
        uploadStatusBar.hidden = true;
        uploadStatusBar.className = 'upload-status-bar';
        uploadStatusBar.innerHTML = '';
        return;
      }

      var origSum = 0;
      var newSum = 0;
      var workingCount = 0;
      var doneCount = 0;
      var errCount = 0;
      state.items.forEach(function (it) {
        origSum += it.origBytes;
        if (it.status === 'compressing') workingCount++;
        if (it.status === 'done') {
          doneCount++;
          newSum += it.newBytes;
        } else {
          newSum += it.origBytes;
        }
        if (it.status === 'error') errCount++;
      });

      var first = state.items[0];
      var nameLabel = state.items.length > 1
        ? (state.items.length + ' PDF · ' + first.name)
        : first.name;

      var barCls = 'upload-status-bar';
      var iconGlyph = '&#10003;';
      var badgeCls = 'status-badge';
      var badgeText = tx('statusPending', 'Ready');
      var metaLine = formatSize(origSum);
      var jumpBtnHtml = '';

      if (workingCount > 0) {
        barCls += ' is-working';
        iconGlyph = '&#8230;';
        badgeCls += ' is-working';
        badgeText = tx('statusCompressing', 'Compressing...');
      } else if (errCount === state.items.length) {
        barCls += ' is-error';
        iconGlyph = '!';
        badgeCls += ' is-error';
        badgeText = tx('statusError', 'Error');
        if (first && first.error) metaLine = first.error;
      } else if (doneCount > 0) {
        barCls += ' is-done';
        badgeCls += ' is-done';
        badgeText = tx('statusDone', 'Compressed');
        var savedPct = origSum > 0 ? Math.round(((origSum - newSum) / origSum) * 100) : 0;
        var signPct = savedPct >= 0 ? ('-' + savedPct + '%') : ('+' + Math.abs(savedPct) + '%');
        metaLine = formatSize(origSum) + ' -> ' + formatSize(newSum) + ' (' + signPct + ')';
        jumpBtnHtml = '<button type="button" class="upload-jump-btn">' + escHtml(tx('mobile_see_result', 'See Result')) + ' &darr;</button>';
      }

      uploadStatusBar.className = barCls;
      uploadStatusBar.hidden = false;
      uploadStatusBar.innerHTML =
        '<div class="upload-status-main">' +
          '<span class="upload-status-icon" aria-hidden="true">' + iconGlyph + '</span>' +
          '<div class="upload-status-text">' +
            '<span class="upload-status-name">' + escHtml(nameLabel) + '</span>' +
            '<span class="upload-status-meta">' + escHtml(metaLine) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="upload-status-actions">' +
          '<span class="' + badgeCls + '">' + escHtml(badgeText) + '</span>' +
          jumpBtnHtml +
        '</div>';
    }

    if (uploadStatusBar) {
      uploadStatusBar.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('.upload-jump-btn') : null;
        if (!btn || !resultCard) return;
        var header = $('site-header');
        var offset = (header ? header.getBoundingClientRect().height : 64) + 12;
        var top = Math.max(0, Math.round(resultCard.getBoundingClientRect().top + window.pageYOffset - offset));
        window.scrollTo({ top: top, behavior: 'smooth' });
      });
    }

    function renderFileList() {
      renderUploadStatus();
      if (!fileListEl) return;
      if (state.items.length === 0) {
        fileListEl.innerHTML = '';
        fileListEl.hidden = true;
        if (clearBtn) clearBtn.hidden = true;
        if (compressBtn) compressBtn.disabled = true;
        if (dlPrimaryBtn) dlPrimaryBtn.disabled = true;
        if (dlZipBtn) dlZipBtn.hidden = true;
        if (previewWrap) previewWrap.hidden = true;
        updateStickyBar([]);
        return;
      }

      fileListEl.hidden = false;
      if (clearBtn) clearBtn.hidden = false;
      if (compressBtn) compressBtn.disabled = false;

      var html = '';
      state.items.forEach(function (item) {
        var badgeText = tx('statusPending', 'Queued');
        var badgeClass = 'status-badge';
        if (item.status === 'compressing') {
          badgeText = tx('statusCompressing', 'Compressing...');
          badgeClass += ' is-working';
        } else if (item.status === 'done') {
          badgeText = item.warning ? tx('statusWarning', 'Notice') : tx('statusDone', 'Compressed');
          badgeClass += item.warning ? ' is-warning' : ' is-done';
        } else if (item.status === 'error') {
          badgeText = tx('statusError', 'Error');
          badgeClass += ' is-error';
        }

        var pagesStr = '';
        if (item.pageCount > 0) {
          var pWord = item.pageCount === 1
            ? tx('pageSingular', 'page')
            : tx('pagePlural', 'pages');
          pagesStr = ' · ' + item.pageCount + ' ' + pWord;
        }

        var sizeLine = formatSize(item.origBytes) + pagesStr;
        if (item.status === 'done') {
          var savedPct = item.origBytes > 0
            ? Math.round(((item.origBytes - item.newBytes) / item.origBytes) * 100)
            : 0;
          var signPct = savedPct >= 0 ? ('-' + savedPct + '%') : ('+' + Math.abs(savedPct) + '%');
          sizeLine = formatSize(item.origBytes) + ' -> ' + formatSize(item.newBytes) + ' (' + signPct + ')' + pagesStr;
        } else if (item.status === 'error' && item.error) {
          sizeLine = item.error;
        }

        var noteHtml = '';
        if (item.status === 'done' && item.warningText) {
          noteHtml = '<div class="file-row-note">' + escHtml(item.warningText) + '</div>';
        }

        var dlHtml = item.status === 'done' && item.newBlob
          ? '<button type="button" class="btn-row-download" data-action="download" data-id="' + item.id + '">' +
              escHtml(tx('btnDownload', 'Download')) +
            '</button>'
          : '';

        html +=
          '<div class="file-row" data-file-id="' + item.id + '">' +
            '<div class="file-row-info">' +
              '<div class="file-row-name">' + escHtml(item.name) + '</div>' +
              '<div class="file-row-meta">' + escHtml(sizeLine) + '</div>' +
              noteHtml +
            '</div>' +
            '<div class="file-row-actions">' +
              '<span class="' + badgeClass + '">' + escHtml(badgeText) + '</span>' +
              dlHtml +
              '<button type="button" class="btn-row-remove" data-action="remove" data-id="' + item.id + '" aria-label="' + escHtml(tx('btnRemove', 'Remove')) + '">&times;</button>' +
            '</div>' +
          '</div>';
      });

      fileListEl.innerHTML = html;
    }

    if (fileListEl) {
      fileListEl.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-action]') : null;
        if (!btn) return;
        var action = btn.getAttribute('data-action');
        var id = Number(btn.getAttribute('data-id') || 0);
        var idx = state.items.findIndex(function (x) { return x.id === id; });
        if (idx === -1) return;

        if (action === 'download') {
          var it = state.items[idx];
          if (it && it.newBlob) {
            triggerDownload(it.newBlob, buildCompressedFilename(it.name));
          }
        } else if (action === 'remove') {
          ++currentRunId;
          state.isRunning = false;
          state.items.splice(idx, 1);
          if (state.items.length === 0 && progressWrap) progressWrap.hidden = true;
          renderFileList();
          renderSummary();
        }
      });
    }

    function renderSummary(runPreset, runTargetKB) {
      var doneItems = state.items.filter(function (it) { return it.status === 'done' && it.newBlob; });
      updateStickyBar(doneItems);

      if (!resultCard) return;
      if (doneItems.length === 0) {
        resultCard.removeAttribute('data-has-result');
        if (sumOrigEl) sumOrigEl.textContent = '0 KB';
        if (sumNewEl) sumNewEl.textContent = '0 KB';
        if (sumPctEl) sumPctEl.textContent = '0%';
        if (sumNoteEl) {
          sumNoteEl.textContent = tx('stickyDefault', 'Drop a PDF to shrink');
          sumNoteEl.hidden = false;
        }
        if (dlPrimaryBtn) dlPrimaryBtn.disabled = true;
        if (dlZipBtn) {
          dlZipBtn.hidden = true;
          dlZipBtn.disabled = true;
        }
        if (previewWrap) previewWrap.hidden = true;
        return;
      }

      var origSum = 0;
      var newSum = 0;
      var warnings = [];
      doneItems.forEach(function (it) {
        origSum += it.origBytes;
        newSum += it.newBytes;
        if (it.warningText) warnings.push(it.warningText);
      });

      var saved = origSum - newSum;
      var pct = origSum > 0 ? Math.round((saved / origSum) * 100) : 0;
      var effectivePreset = runPreset || (doneItems[0] && doneItems[0].usedPreset) || state.preset;
      var effectiveTargetKB = runTargetKB != null
        ? runTargetKB
        : ((doneItems[0] && doneItems[0].usedTargetKB) || 0);

      if (sumOrigEl) sumOrigEl.textContent = formatSize(origSum);
      if (sumNewEl) sumNewEl.textContent = formatSize(newSum);
      if (sumPctEl) {
        sumPctEl.textContent = pct > 0 ? ('-' + pct + '%') : '0%';
      }

      if (sumNoteEl) {
        if (warnings.length > 0) {
          sumNoteEl.textContent = warnings[0];
          sumNoteEl.hidden = false;
        } else if (effectivePreset === 'target_kb' && effectiveTargetKB > 0) {
          if (newSum <= effectiveTargetKB * 1024) {
            sumNoteEl.textContent = txFmt('targetMet', 'Target met: {size} (under {target} KB).', {
              size: formatSize(newSum),
              target: effectiveTargetKB,
              kb: effectiveTargetKB
            });
          } else {
            sumNoteEl.textContent = txFmt('targetClosest', 'Smallest crisp result: {size} (target {target} KB).', {
              size: formatSize(newSum),
              target: effectiveTargetKB,
              kb: effectiveTargetKB
            });
          }
          sumNoteEl.hidden = false;
        } else if (pct <= 0) {
          sumNoteEl.textContent = tx('noSavingsNote', 'Already well optimized. Kept original quality.');
          sumNoteEl.hidden = false;
        } else {
          sumNoteEl.textContent = txFmt('batchDone', '{count} file(s) ready.', { count: doneItems.length });
          sumNoteEl.hidden = false;
        }
      }

      if (dlPrimaryBtn) {
        dlPrimaryBtn.hidden = false;
        dlPrimaryBtn.disabled = false;
      }
      if (dlZipBtn) {
        dlZipBtn.hidden = doneItems.length < 2;
        dlZipBtn.disabled = doneItems.length < 2;
      }

      resultCard.hidden = false;
      resultCard.setAttribute('data-has-result', '1');

      // Update visual preview for first completed PDF
      var firstDone = doneItems[0];
      if (previewWrap && previewOrigCanvas && previewNewCanvas && firstDone) {
        previewWrap.hidden = false;
        if (previewMetaEl) {
          previewMetaEl.textContent = firstDone.name + ' (' + formatSize(firstDone.origBytes) + ' -> ' + formatSize(firstDone.newBytes) + ')';
        }
        drawPdfPreviewCanvas(previewOrigCanvas, firstDone.origU8, tx('previewUnavailable', 'Vector / text PDF'));
        drawPdfPreviewCanvas(previewNewCanvas, firstDone.newU8, tx('previewUnavailable', 'Vector / text PDF'));
      }
    }

    async function runCompressionBatch() {
      if (state.items.length === 0) return;
      var runId = ++currentRunId;
      state.isRunning = true;
      if (compressBtn) compressBtn.disabled = false;
      if (progressWrap) progressWrap.hidden = false;

      var usedPreset = state.preset;
      var usedTargetKB = usedPreset === 'target_kb'
        ? (Number(targetKbInput && targetKbInput.value) || state.targetKB || 0)
        : 0;
      var maxDpiVal = optMaxDpi ? Number(optMaxDpi.value || 0) : 0;
      var grayscaleVal = optGrayscale ? Boolean(optGrayscale.checked) : false;
      var stripMetaVal = optStripMeta ? Boolean(optStripMeta.checked) : true;
      var flattenVal = optFlatten ? Boolean(optFlatten.checked) : false;
      var itemsSnapshot = state.items.slice();

      for (var i = 0; i < itemsSnapshot.length; i++) {
        if (runId !== currentRunId) return;
        var item = itemsSnapshot[i];
        item.status = 'compressing';
        item.error = '';
        item.warning = null;
        item.warningText = '';
        renderFileList();

        if (progressBar) {
          var basePct = Math.round((i / itemsSnapshot.length) * 100);
          progressBar.style.width = Math.max(8, basePct) + '%';
        }
        if (progressText) {
          progressText.textContent = txFmt('processingCount', 'Processing {current} of {total}...', {
            current: i + 1,
            total: itemsSnapshot.length
          });
        }

        try {
          var res = await engine.compressPdf(item.origU8, {
            preset: usedPreset,
            targetKB: usedTargetKB,
            maxDpi: maxDpiVal,
            grayscale: grayscaleVal,
            stripMetadata: stripMetaVal,
            flatten: flattenVal,
            onProgress: function (p) {
              if (runId !== currentRunId || !progressBar) return;
              var fileSlice = 100 / itemsSnapshot.length;
              var overall = Math.round((i * fileSlice) + ((p.percent || 0) / 100) * fileSlice);
              progressBar.style.width = Math.min(100, Math.max(6, overall)) + '%';
            }
          });
          if (runId !== currentRunId) return;
          item.newU8 = res.bytes;
          item.newBytes = res.compressedBytes;
          item.newBlob = res.blob;
          item.pageCount = res.pageCount;
          item.usedPreset = usedPreset;
          item.usedTargetKB = usedTargetKB;
          item.targetMet = usedTargetKB > 0 ? (res.compressedBytes <= usedTargetKB * 1024) : Boolean(res.targetMet);
          item.warning = res.warning;
          item.warningText = getWarningMessage(res.warning, res.compressedBytes, usedTargetKB);
          item.status = 'done';
        } catch (err) {
          if (runId !== currentRunId) return;
          item.status = 'error';
          item.error = getErrorMessage(err);
          item.newBlob = null;
        }
        renderFileList();
      }

      if (runId !== currentRunId) return;
      if (progressBar) progressBar.style.width = '100%';
      if (progressText) progressText.textContent = tx('statusDone', 'Compressed');
      setTimeout(function () {
        if (runId === currentRunId && progressWrap) progressWrap.hidden = true;
      }, 900);

      state.isRunning = false;
      if (compressBtn) compressBtn.disabled = state.items.length === 0;
      renderSummary(usedPreset, usedTargetKB);
    }

    async function addPdfFiles(fileList) {
      var arr = Array.prototype.slice.call(fileList || []);
      if (arr.length === 0) return;

      renderUploadStatus('', arr);

      var added = 0;
      var rejectedMsg = '';
      for (var i = 0; i < arr.length; i++) {
        if (state.items.length >= MAX_BATCH_FILES) break;
        var f = arr[i];
        var isPdf = (f.type && f.type.toLowerCase().indexOf('pdf') !== -1) || /\.pdf$/i.test(f.name || '');
        if (!isPdf) {
          rejectedMsg = tx('invalidPdfError', 'Please select valid PDF files.');
          setStatusToast(rejectedMsg, true);
          continue;
        }
        var buf = await f.arrayBuffer();
        var u8 = new Uint8Array(buf);
        state.items.push({
          id: state.nextId++,
          name: f.name || ('document-' + state.nextId + '.pdf'),
          origBytes: u8.length,
          origU8: u8,
          newBytes: 0,
          newU8: null,
          newBlob: null,
          pageCount: 0,
          status: 'pending',
          error: '',
          warning: null,
          warningText: ''
        });
        added++;
      }

      if (added > 0) {
        renderFileList();
        await runCompressionBatch();
      } else if (rejectedMsg) {
        renderUploadStatus(rejectedMsg);
      } else {
        renderUploadStatus();
      }
    }

    if (selectBtn && fileInput) {
      selectBtn.addEventListener('click', function () {
        fileInput.click();
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files.length > 0) {
          addPdfFiles(fileInput.files);
          fileInput.value = '';
        }
      });
    }

    if (dropZone) {
      dropZone.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('button')) return;
        if (fileInput) fileInput.click();
      });
      dropZone.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          if (fileInput) fileInput.click();
        }
      });
      ['dragenter', 'dragover'].forEach(function (evtName) {
        dropZone.addEventListener(evtName, function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          dropZone.classList.add('is-dragover');
        });
      });
      ['dragleave', 'drop'].forEach(function (evtName) {
        dropZone.addEventListener(evtName, function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          dropZone.classList.remove('is-dragover');
        });
      });
      dropZone.addEventListener('drop', function (ev) {
        if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length > 0) {
          addPdfFiles(ev.dataTransfer.files);
        }
      });
    }

    if (demoBtn) {
      demoBtn.addEventListener('click', async function () {
        clearTimeout(kbDebounceTimer);
        var prepId = ++currentRunId;
        demoBtn.disabled = true;
        setStatusToast(tx('demoBuilding', 'Building sample PDF...'), false);
        try {
          var sampleU8 = await createDemoSamplePdfBytes();
          if (prepId !== currentRunId) return;
          state.items = [{
            id: state.nextId++,
            name: 'sample-scan-report.pdf',
            origBytes: sampleU8.length,
            origU8: sampleU8,
            newBytes: 0,
            newU8: null,
            newBlob: null,
            pageCount: 1,
            status: 'pending',
            error: '',
            warning: null,
            warningText: ''
          }];
          setStatusToast(tx('demoReady', 'Sample PDF loaded.'), false);
          renderFileList();
          await runCompressionBatch();
        } catch (e) {
          setStatusToast(getErrorMessage(e), true);
        } finally {
          demoBtn.disabled = false;
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        clearTimeout(kbDebounceTimer);
        ++currentRunId;
        state.isRunning = false;
        state.items = [];
        if (progressWrap) progressWrap.hidden = true;
        renderFileList();
        renderSummary();
      });
    }

    if (compressBtn) {
      compressBtn.addEventListener('click', function () {
        clearTimeout(kbDebounceTimer);
        runCompressionBatch();
      });
    }

    [optMaxDpi, optGrayscale, optStripMeta, optFlatten].forEach(function (el) {
      if (!el) return;
      el.addEventListener('change', function () {
        if (state.items.length > 0) {
          clearTimeout(kbDebounceTimer);
          runCompressionBatch();
        }
      });
    });

    if (dlPrimaryBtn) {
      dlPrimaryBtn.addEventListener('click', function () {
        var first = state.items.find(function (it) { return it.status === 'done' && it.newBlob; });
        if (first) {
          triggerDownload(first.newBlob, buildCompressedFilename(first.name));
        }
      });
    }

    if (dlZipBtn) {
      dlZipBtn.addEventListener('click', function () {
        var doneItems = state.items.filter(function (it) { return it.status === 'done' && it.newU8; });
        if (doneItems.length === 0) return;
        var entries = doneItems.map(function (it) {
          return { name: buildCompressedFilename(it.name), bytes: it.newU8 };
        });
        var zipBlob = engine.buildZipBlob(entries);
        triggerDownload(zipBlob, 'reducemypdf-compressed.zip');
        setStatusToast(tx('zipReady', 'ZIP archive downloaded.'), false);
      });
    }

    syncPresetUI();
    renderFileList();
  }

  function initAll() {
    initThemeToggle();
    initNavDrawer();
    initLangSwitcher();
    initSupportControls();
    initPdfStudio();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
