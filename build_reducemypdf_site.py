#!/usr/bin/env python3
"""Static site generator for ReduceMyPDF (reducemypdf.maharashtraboardsolutions.net).

Generates:
- /index.html (Editorial Paper Studio PDF Compressor + EAVE SEO Article + 10 Mined FAQs)
- /<lang>/index.html via --render-locales for valid lang/*.json files (72-language rollout)
- 3 dedicated English split tool pages:
  - /compress-pdf-to-100kb/
  - /compress-pdf-to-200kb/
  - /shrink-pdf-for-email/
- 5 unique bespoke English legal & trust pages (/about/, /contact/, /privacy-policy/, /disclaimer/, /terms/)
- Root infra (CNAME, ads.txt, robots.txt, llms.txt, sw.js with auto SHA-256 CACHE_NAME, sitemap.xml)
"""

import argparse
import hashlib
import html as html_lib
import json
import os
import re
import sys

ROOT = r"d:\vehicle speed test blogger\reducemypdf.maharashtraboardsolutions.net"
BASE = "https://reducemypdf.maharashtraboardsolutions.net"
CONTACT_EMAIL = "marathijosh143@gmail.com"
GSC_META = "oMStCj0zk7dWoqtt4HiTJuTRxqi1zZ3og45bGlebfhA"
LAST_UPDATED = "December 14, 2026"
LAST_UPDATED_ISO = "2026-12-14"

TEMPLATE_DIR = r"d:\vehicle speed test blogger\templates"
if TEMPLATE_DIR not in sys.path:
    sys.path.insert(0, TEMPLATE_DIR)

from translate_template import LANGUAGES  # noqa: E402

assert len(LANGUAGES) == 72, f"Expected 72 languages, found {len(LANGUAGES)}"

RUNTIME_I18N_KEYS = (
    "themeLight",
    "themeDark",
    "copiedEmail",
    "contactSuccess",
    "contactError",
    "dropHint",
    "presetLight",
    "presetBalanced",
    "presetExtreme",
    "presetTargetKb",
    "statusPending",
    "statusCompressing",
    "statusDone",
    "statusWarning",
    "statusError",
    "savedPctLabel",
    "noSavingsNote",
    "vectorOnlyWarning",
    "encryptedError",
    "invalidPdfError",
    "emptyFileError",
    "pageSingular",
    "pagePlural",
    "btnDownload",
    "btnDownloadZip",
    "btnRemove",
    "demoBuilding",
    "demoReady",
    "processingCount",
    "batchDone",
    "stickyReady",
    "stickyDefault",
    "zipReady",
    "targetMet",
    "targetClosest",
    "optAutoDpi",
    "previewUnavailable",
    "mobile_see_result",
)

BRAND_SVG = (
    '<svg class="brand-mark" viewBox="0 0 64 64" width="30" height="30" fill="none" aria-hidden="true">'
    '<rect width="64" height="64" rx="14" fill="#1d4ed8"/>'
    '<path d="M16 12h22l10 10v30a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill="#fcfaf7"/>'
    '<path d="M38 12l10 10H40a2 2 0 0 1-2-2V12z" fill="#dbeafe"/>'
    '<rect x="17" y="21" width="18" height="9" rx="2.5" fill="#dc2626"/>'
    '<path d="M21 25.5h3.5M27 25.5h5" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>'
    '<path d="M32 34v13m0 0l-5-5m5 5l5-5" stroke="#047857" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'
    '<path d="M22 50h20" stroke="#1d4ed8" stroke-width="3" stroke-linecap="round"/>'
    "</svg>"
)

UPLOAD_ICON_SVG = (
    '<span class="drop-zone-icon" aria-hidden="true">'
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>'
    '<polyline points="14 2 14 8 20 8"/>'
    '<path d="M12 18v-6m0 0l-3 3m3-3l3 3"/>'
    "</svg></span>"
)


def compute_asset_version():
    h = hashlib.sha256()
    for rel in ("assets/css/styles.css", "assets/js/pdf-engine.js", "assets/js/pdf-ui.js"):
        p = os.path.join(ROOT, rel)
        if os.path.exists(p):
            with open(p, "rb") as f:
                h.update(f.read())
    return h.hexdigest()[:8]


ASSET_VER = compute_asset_version()


def site_scripts_html(t):
    runtime = {k: t[k] for k in RUNTIME_I18N_KEYS if k in t}
    return (
        f'  <script id="i18n-data" type="application/json">{json.dumps(runtime, ensure_ascii=False)}</script>\n'
        f'  <script src="/assets/js/pdf-engine.js?v={ASSET_VER}" defer></script>\n'
        f'  <script src="/assets/js/pdf-ui.js?v={ASSET_VER}" defer></script>\n'
        '  <script>if ("serviceWorker" in navigator) { window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); }); }</script>'
    )


def write_file(rel_path, content):
    full = os.path.join(ROOT, rel_path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8", newline="\n") as f:
        f.write(content)


def sanity_check_text(obj, context="", is_html=False):
    if isinstance(obj, dict):
        for k, v in obj.items():
            sanity_check_text(v, f"{context}.{k}", is_html)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            sanity_check_text(v, f"{context}[{i}]", is_html)
    elif isinstance(obj, str):
        if "\u2014" in obj:
            raise ValueError(f"Forbidden em-dash in {context}")
        text_only = re.sub(r"<!--[\s\S]*?-->", " ", obj) if is_html else obj
        if is_html:
            text_only = re.sub(r"<script[\s\S]*?</script>", " ", text_only, flags=re.I)
            text_only = re.sub(r"<style[\s\S]*?</style>", " ", text_only, flags=re.I)
            text_only = re.sub(r"<[^>]+>", " ", text_only)
        if "--" in text_only:
            raise ValueError(f"Forbidden double-hyphen in {context}")
        if "Direct Answer:" in obj:
            raise ValueError(f"Forbidden boilerplate 'Direct Answer:' in {context}")
        if "Maharashtra, India" in obj:
            raise ValueError(f"Forbidden location string in {context}")


def load_en():
    en_path = os.path.join(ROOT, "lang", "en.json")
    with open(en_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    sanity_check_text(data, "en.json")
    for rk in RUNTIME_I18N_KEYS:
        if rk not in data:
            raise KeyError(f"Missing required runtime key '{rk}' in lang/en.json")
    return data


def hreflang_block():
    lines = []
    for code, href, _, _ in LANGUAGES:
        u = f"{BASE}/" if code == "en" else f"{BASE}/{code}/"
        lines.append(f'  <link rel="alternate" hreflang="{href}" href="{u}">')
    lines.append(f'  <link rel="alternate" hreflang="x-default" href="{BASE}/">')
    return "\n".join(lines)


def lang_options_html(selected_code="en"):
    opts = []
    for code, _, native, _ in LANGUAGES:
        sel = " selected" if code == selected_code else ""
        opts.append(f'<option value="{code}"{sel}>{html_lib.escape(native)}</option>')
    return "".join(opts)


def head_icons_html():
    return (
        '  <link rel="icon" type="image/svg+xml" href="/favicon.svg">\n'
        '  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n'
        '  <link rel="shortcut icon" href="/favicon.ico">\n'
        '  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">\n'
        '  <link rel="manifest" href="/manifest.webmanifest">\n'
        f'  <link rel="stylesheet" href="/assets/css/styles.css?v={ASSET_VER}">'
    )


def header_html(active="home", selected_lang="en", t=None, is_home=False):
    home_href = "/" if selected_lang == "en" else f"/{selected_lang}/"
    how_href = "#sec-how-it-works" if is_home else "/#sec-how-it-works"
    start_href = "#tool-shell" if active in ("home", "target_100kb", "target_200kb", "email") else "/#tool-shell"
    cls = lambda k: ' class="active" aria-current="page"' if active == k else ""
    return f"""  <header id="site-header" class="site-header">
    <div class="container header-inner">
      <a href="{home_href}" class="brand" aria-label="{html_lib.escape(t['brand_name'])}">
        {BRAND_SVG}
        <span class="brand-name">{html_lib.escape(t['brand_name'])}</span>
      </a>
      <nav id="main-nav" aria-label="Primary navigation">
        <a href="{home_href}"{cls('home')}>{html_lib.escape(t['nav_home'])}</a>
        <a href="/compress-pdf-to-100kb/"{cls('target_100kb')}>{html_lib.escape(t['nav_100kb'])}</a>
        <a href="/compress-pdf-to-200kb/"{cls('target_200kb')}>{html_lib.escape(t['nav_200kb'])}</a>
        <a href="/shrink-pdf-for-email/"{cls('email')}>{html_lib.escape(t['nav_email'])}</a>
        <a href="{how_href}">{html_lib.escape(t['nav_how'])}</a>
        <a href="/contact/"{cls('contact')}>{html_lib.escape(t['nav_contact'])}</a>
      </nav>
      <div class="header-controls">
        <a id="nav-start-btn" href="{start_href}">{html_lib.escape(t['start_cta'])}</a>
        <select id="lang-switcher" aria-label="Language">
          {lang_options_html(selected_lang)}
        </select>
        <button id="theme-toggle" type="button" aria-label="{html_lib.escape(t['themeDark'])}" aria-pressed="false" title="{html_lib.escape(t['themeDark'])}">
          <svg id="icon-sun" class="icon-sun" data-theme-icon="sun" hidden viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>
          <svg id="icon-moon" class="icon-moon" data-theme-icon="moon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
        <button id="nav-toggle" type="button" aria-label="{html_lib.escape(t['menu_btn'])}" aria-expanded="false" aria-controls="main-nav">{html_lib.escape(t['menu_btn'])}</button>
      </div>
    </div>
  </header>"""


def footer_html(t):
    return f"""  <footer id="site-footer" class="site-footer">
    <div class="container footer-inner">
      <p>&copy; 2026 {html_lib.escape(t['brand_name'])} | Developed by <a href="https://akshaypimple8805.github.io/" target="_blank" rel="noopener"><strong>Akshay Pimple</strong></a> &bull; {html_lib.escape(t['footer_note'])}</p>
      <div class="footer-links">
        <a href="/about/">About Us</a>
        <a href="/contact/">Contact Us</a>
        <a href="/privacy-policy/">Privacy Policy</a>
        <a href="/disclaimer/">Disclaimer</a>
        <a href="/terms/">Terms &amp; Conditions</a>
      </div>
    </div>
  </footer>"""


def workbench_html(
    t,
    *,
    active="home",
    h1_text=None,
    subtitle_text=None,
    drop_title=None,
    default_preset="balanced",
    default_kb="200",
    size_chips=None,
    default_dpi="0",
    default_grayscale=False,
    default_strip_meta=True,
    pro_open=False,
    home_href="/",
):
    h1 = h1_text or t["h1"]
    sub = subtitle_text or t["subtitle"]
    d_title = drop_title or t["drop_title"]
    if size_chips is None:
        size_chips = [
            ("100", t["chip_100kb"]),
            ("200", t["chip_200kb"]),
            ("500", t["chip_500kb"]),
            ("1024", t["chip_1mb"]),
        ]

    preset_active = lambda p: (" active", "true") if p == default_preset else ("", "false")
    pl_cls, pl_aria = preset_active("light")
    pb_cls, pb_aria = preset_active("balanced")
    pe_cls, pe_aria = preset_active("extreme")
    pt_cls, pt_aria = preset_active("target_kb")

    chips_html = []
    for kb_val, kb_lbl in size_chips:
        is_sel = str(kb_val) == str(default_kb) and default_preset == "target_kb"
        c_cls = "pill-btn active" if is_sel else "pill-btn"
        c_aria = "true" if is_sel else "false"
        chips_html.append(
            f'                  <button type="button" class="{c_cls}" data-target-kb="{kb_val}" aria-pressed="{c_aria}">{html_lib.escape(kb_lbl)}</button>'
        )
    chips_block = "\n".join(chips_html)

    sel_dpi = lambda v: " selected" if str(v) == str(default_dpi) else ""
    gray_attr = " checked" if default_grayscale else ""
    meta_attr = " checked" if default_strip_meta else ""
    pro_expanded = "true" if pro_open else "false"
    pro_panel_hidden = "" if pro_open else " hidden"

    mode_cur = lambda k: ' aria-current="page"' if active == k else ""

    return f"""    <section id="calculator" aria-label="{html_lib.escape(h1)}">
      <div class="hero-strip">
        <h1>{html_lib.escape(h1)}</h1>
        <p class="hero-subtitle">{html_lib.escape(sub)}</p>
        <div class="mode-pills" role="navigation" aria-label="PDF compression modes">
          <a class="mode-pill" href="{home_href}"{mode_cur('home')}>{html_lib.escape(t['mode_all'])}</a>
          <a class="mode-pill" href="/compress-pdf-to-100kb/"{mode_cur('target_100kb')}>{html_lib.escape(t['mode_100kb'])}</a>
          <a class="mode-pill" href="/compress-pdf-to-200kb/"{mode_cur('target_200kb')}>{html_lib.escape(t['mode_200kb'])}</a>
          <a class="mode-pill" href="/shrink-pdf-for-email/"{mode_cur('email')}>{html_lib.escape(t['mode_email'])}</a>
        </div>
      </div>

      <div id="tool-shell" class="studio-grid" data-default-preset="{default_preset}" data-default-kb="{default_kb}">
        <div class="controls-panel">
          <div class="panel-title-row">
            <h2 class="panel-title">{html_lib.escape(t['step1_title'])}</h2>
            <span class="privacy-badge">{html_lib.escape(t['privacy_badge'])}</span>
          </div>

          <div id="drop-zone" role="button" tabindex="0" aria-label="{html_lib.escape(d_title)}">
            <input id="file-input" type="file" accept="application/pdf,.pdf" multiple aria-label="{html_lib.escape(d_title)}">
            {UPLOAD_ICON_SVG}
            <span class="drop-zone-title">{html_lib.escape(d_title)}</span>
            <span class="drop-zone-hint">{html_lib.escape(t['dropHint'])}</span>
          </div>

          <div id="upload-status-bar" class="upload-status-bar" hidden aria-live="polite"></div>

          <div class="utility-bar">
            <button id="btn-select-files" type="button">{html_lib.escape(t['btn_select_files'])}</button>
            <button id="btn-demo-sample" type="button">{html_lib.escape(t['btn_demo_sample'])}</button>
            <button id="btn-clear-all" type="button">{html_lib.escape(t['btn_clear_all'])}</button>
          </div>

          <div class="control-section">
            <div class="control-block">
              <span class="control-label">{html_lib.escape(t['step2_title'])}</span>
              <div class="preset-grid" role="group" aria-label="{html_lib.escape(t['step2_title'])}">
                <button id="preset-light" type="button" class="preset-btn{pl_cls}" data-preset="light" aria-pressed="{pl_aria}">
                  <span class="preset-title">{html_lib.escape(t['presetLight'])}</span>
                  <span class="preset-sub">{html_lib.escape(t['presetLightDesc'])}</span>
                </button>
                <button id="preset-balanced" type="button" class="preset-btn{pb_cls}" data-preset="balanced" aria-pressed="{pb_aria}">
                  <span class="preset-title">{html_lib.escape(t['presetBalanced'])}</span>
                  <span class="preset-sub">{html_lib.escape(t['presetBalancedDesc'])}</span>
                </button>
                <button id="preset-extreme" type="button" class="preset-btn{pe_cls}" data-preset="extreme" aria-pressed="{pe_aria}">
                  <span class="preset-title">{html_lib.escape(t['presetExtreme'])}</span>
                  <span class="preset-sub">{html_lib.escape(t['presetExtremeDesc'])}</span>
                </button>
                <button id="preset-target-kb" type="button" class="preset-btn{pt_cls}" data-preset="target_kb" aria-pressed="{pt_aria}">
                  <span class="preset-title">{html_lib.escape(t['presetTargetKb'])}</span>
                  <span class="preset-sub">{html_lib.escape(t['presetTargetDesc'])}</span>
                </button>
              </div>
            </div>

            <div id="target-kb-wrap" class="control-block">
              <span class="control-label">{html_lib.escape(t['lbl_target_kb'])}</span>
              <div class="pill-group" role="group" aria-label="{html_lib.escape(t['lbl_target_kb'])}">
{chips_block}
              </div>
              <div class="target-input-row">
                <label class="control-label" for="target-kb-input">{html_lib.escape(t['lbl_custom_kb'])}</label>
                <input id="target-kb-input" class="studio-input" type="number" min="10" max="102400" step="1" value="{default_kb}">
              </div>
            </div>

            <div class="action-row">
              <button id="btn-compress" type="button">{html_lib.escape(t['btn_compress'])}</button>
            </div>

            <div id="pro-options-drawer">
              <button id="pro-options-toggle" type="button" aria-expanded="{pro_expanded}" aria-controls="pro-options-panel">{html_lib.escape(t['pro_options_title'])}</button>
              <div id="pro-options-panel"{pro_panel_hidden}>
                <div class="control-block">
                  <label class="control-label" for="opt-max-dpi">{html_lib.escape(t['lbl_max_dpi'])}</label>
                  <select id="opt-max-dpi" class="studio-select">
                    <option value="0"{sel_dpi('0')}>{html_lib.escape(t['optAutoDpi'])}</option>
                    <option value="72"{sel_dpi('72')}>{html_lib.escape(t['opt_dpi_72'])}</option>
                    <option value="110"{sel_dpi('110')}>{html_lib.escape(t['opt_dpi_110'])}</option>
                    <option value="150"{sel_dpi('150')}>{html_lib.escape(t['opt_dpi_150'])}</option>
                    <option value="220"{sel_dpi('220')}>{html_lib.escape(t['opt_dpi_220'])}</option>
                    <option value="300"{sel_dpi('300')}>{html_lib.escape(t['opt_dpi_300'])}</option>
                  </select>
                </div>
                <label class="toggle-chip" for="opt-grayscale">
                  <input id="opt-grayscale" type="checkbox"{gray_attr}>
                  <span>{html_lib.escape(t['lbl_grayscale'])}</span>
                </label>
                <label class="toggle-chip" for="opt-strip-meta">
                  <input id="opt-strip-meta" type="checkbox"{meta_attr}>
                  <span>{html_lib.escape(t['lbl_strip_meta'])}</span>
                </label>
                <label class="toggle-chip" for="opt-flatten">
                  <input id="opt-flatten" type="checkbox">
                  <span>{html_lib.escape(t['lbl_flatten'])}</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div id="result-card">
          <div class="panel-title-row">
            <h2 class="panel-title">{html_lib.escape(t['res_title'])}</h2>
          </div>

          <div id="progress-wrap" hidden>
            <div class="progress-track"><div id="progress-bar"></div></div>
            <span id="progress-text">0%</span>
          </div>

          <div class="stats-strip">
            <div class="stat-card">
              <span class="stat-lbl">{html_lib.escape(t['lbl_orig_size'])}</span>
              <strong id="summary-orig-size" class="stat-val">0 KB</strong>
            </div>
            <div class="stat-card">
              <span class="stat-lbl">{html_lib.escape(t['lbl_new_size'])}</span>
              <strong id="summary-new-size" class="stat-val">0 KB</strong>
            </div>
            <div class="stat-card stat-card--saved">
              <span class="stat-lbl">{html_lib.escape(t['lbl_saved_pct'])}</span>
              <strong id="summary-saved-pct" class="stat-val">0%</strong>
            </div>
          </div>

          <div id="summary-note">{html_lib.escape(t['stickyDefault'])}</div>

          <div id="file-list" aria-live="polite"></div>

          <div id="preview-wrap" hidden>
            <div class="preview-header">
              <span class="preview-title">{html_lib.escape(t['preview_title'])}</span>
              <span id="preview-meta"></span>
            </div>
            <div class="preview-pair">
              <div class="preview-box">
                <span>{html_lib.escape(t['preview_orig_lbl'])}</span>
                <canvas id="preview-orig-canvas" width="320" height="420"></canvas>
              </div>
              <div class="preview-box">
                <span>{html_lib.escape(t['preview_new_lbl'])}</span>
                <canvas id="preview-new-canvas" width="320" height="420"></canvas>
              </div>
            </div>
          </div>

          <div class="export-actions">
            <button id="btn-download-primary" type="button" disabled>{html_lib.escape(t['btnDownload'])}</button>
            <button id="btn-download-zip" type="button" hidden>{html_lib.escape(t['btnDownloadZip'])}</button>
          </div>
          <div id="export-status" class="export-status" hidden role="status"></div>
        </div>
      </div>
    </section>"""


def home_editorial_html(t):
    faq_blocks = []
    for i in range(1, 11):
        open_attr = " open" if i <= 2 else ""
        faq_blocks.append(
            f'        <details class="faq-item"{open_attr}>\n'
            f'          <summary>{html_lib.escape(t[f"q{i}"])}</summary>\n'
            f'          <p>{html_lib.escape(t[f"a{i}"])}</p>\n'
            f"        </details>"
        )
    faqs_html = "\n".join(faq_blocks)

    return f"""    <section id="quick-howto" class="helpful-tool-card" aria-label="{html_lib.escape(t['quick_howto_h2'])}">
      <h2>{html_lib.escape(t['quick_howto_h2'])}</h2>
      <ol class="helpful-steps">
        <li><strong>1.</strong> {html_lib.escape(t['quick_howto_step1'])}</li>
        <li><strong>2.</strong> {html_lib.escape(t['quick_howto_step2'])}</li>
        <li><strong>3.</strong> {html_lib.escape(t['quick_howto_step3'])}</li>
      </ol>
      <p class="helpful-tool-note">{html_lib.escape(t['quick_howto_note'])}</p>
    </section>

    <section class="trust-strip" aria-label="{html_lib.escape(t['sec6_h2'])}">
      <div class="trust-item">
        <strong>{html_lib.escape(t['trust_1_t'])}</strong>
        <p>{html_lib.escape(t['trust_1_p'])}</p>
      </div>
      <div class="trust-item">
        <strong>{html_lib.escape(t['trust_2_t'])}</strong>
        <p>{html_lib.escape(t['trust_2_p'])}</p>
      </div>
      <div class="trust-item">
        <strong>{html_lib.escape(t['trust_3_t'])}</strong>
        <p>{html_lib.escape(t['trust_3_p'])}</p>
      </div>
    </section>

    <section aria-label="{html_lib.escape(t['related_h2'])}">
      <h2>{html_lib.escape(t['related_h2'])}</h2>
      <div class="related-tools-grid">
        <a class="tool-card" href="/compress-pdf-to-100kb/">
          <span class="tool-card-title">{html_lib.escape(t['card_100_title'])}</span>
          <span class="tool-card-desc">{html_lib.escape(t['card_100_desc'])}</span>
          <span class="tool-card-cta">{html_lib.escape(t['card_cta'])} &rarr;</span>
        </a>
        <a class="tool-card" href="/compress-pdf-to-200kb/">
          <span class="tool-card-title">{html_lib.escape(t['card_200_title'])}</span>
          <span class="tool-card-desc">{html_lib.escape(t['card_200_desc'])}</span>
          <span class="tool-card-cta">{html_lib.escape(t['card_cta'])} &rarr;</span>
        </a>
        <a class="tool-card" href="/shrink-pdf-for-email/">
          <span class="tool-card-title">{html_lib.escape(t['card_email_title'])}</span>
          <span class="tool-card-desc">{html_lib.escape(t['card_email_desc'])}</span>
          <span class="tool-card-cta">{html_lib.escape(t['card_cta'])} &rarr;</span>
        </a>
      </div>
    </section>

    <nav class="toc-card" aria-label="{html_lib.escape(t['toc_title'])}">
      <h2 class="toc-title">{html_lib.escape(t['toc_title'])}</h2>
      <ul class="toc-list">
        <li><a href="#sec-intro">{html_lib.escape(t['intro_h2'])}</a></li>
        <li><a href="#sec-presets">{html_lib.escape(t['sec1_h2'])}</a></li>
        <li><a href="#sec-exact-kb">{html_lib.escape(t['sec2_h2'])}</a></li>
        <li><a href="#sec-how-it-works">{html_lib.escape(t['sec3_h2'])}</a></li>
        <li><a href="#sec-devices">{html_lib.escape(t['sec4_h2'])}</a></li>
        <li><a href="#sec-troubleshoot">{html_lib.escape(t['sec5_h2'])}</a></li>
        <li><a href="#sec-benefits">{html_lib.escape(t['sec6_h2'])}</a></li>
        <li><a href="#faq">{html_lib.escape(t['faq_h2'])}</a></li>
      </ul>
    </nav>

    <article class="editorial-article">
      <h2 id="sec-intro">{html_lib.escape(t['intro_h2'])}</h2>
      <p>{html_lib.escape(t['intro_p1'])}</p>
      <p>{html_lib.escape(t['intro_p2'])}</p>

      <h2 id="sec-presets">{html_lib.escape(t['sec1_h2'])}</h2>
      <p>{html_lib.escape(t['sec1_p1'])}</p>
      <p>{html_lib.escape(t['sec1_p2'])}</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{html_lib.escape(t['t1_h1'])}</th>
              <th>{html_lib.escape(t['t1_h2'])}</th>
              <th>{html_lib.escape(t['t1_h3'])}</th>
              <th>{html_lib.escape(t['t1_h4'])}</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>{html_lib.escape(t['t1_r1_1'])}</strong></td><td>{html_lib.escape(t['t1_r1_2'])}</td><td>{html_lib.escape(t['t1_r1_3'])}</td><td>{html_lib.escape(t['t1_r1_4'])}</td></tr>
            <tr><td><strong>{html_lib.escape(t['t1_r2_1'])}</strong></td><td>{html_lib.escape(t['t1_r2_2'])}</td><td>{html_lib.escape(t['t1_r2_3'])}</td><td>{html_lib.escape(t['t1_r2_4'])}</td></tr>
            <tr><td><strong>{html_lib.escape(t['t1_r3_1'])}</strong></td><td>{html_lib.escape(t['t1_r3_2'])}</td><td>{html_lib.escape(t['t1_r3_3'])}</td><td>{html_lib.escape(t['t1_r3_4'])}</td></tr>
            <tr><td><strong>{html_lib.escape(t['t1_r4_1'])}</strong></td><td>{html_lib.escape(t['t1_r4_2'])}</td><td>{html_lib.escape(t['t1_r4_3'])}</td><td>{html_lib.escape(t['t1_r4_4'])}</td></tr>
          </tbody>
        </table>
      </div>

      <h2 id="sec-exact-kb">{html_lib.escape(t['sec2_h2'])}</h2>
      <p>{html_lib.escape(t['sec2_p1'])}</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{html_lib.escape(t['t2_h1'])}</th>
              <th>{html_lib.escape(t['t2_h2'])}</th>
              <th>{html_lib.escape(t['t2_h3'])}</th>
              <th>{html_lib.escape(t['t2_h4'])}</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>{html_lib.escape(t['t2_r1_1'])}</strong></td><td>{html_lib.escape(t['t2_r1_2'])}</td><td>{html_lib.escape(t['t2_r1_3'])}</td><td>{html_lib.escape(t['t2_r1_4'])}</td></tr>
            <tr><td><strong>{html_lib.escape(t['t2_r2_1'])}</strong></td><td>{html_lib.escape(t['t2_r2_2'])}</td><td>{html_lib.escape(t['t2_r2_3'])}</td><td>{html_lib.escape(t['t2_r2_4'])}</td></tr>
            <tr><td><strong>{html_lib.escape(t['t2_r3_1'])}</strong></td><td>{html_lib.escape(t['t2_r3_2'])}</td><td>{html_lib.escape(t['t2_r3_3'])}</td><td>{html_lib.escape(t['t2_r3_4'])}</td></tr>
            <tr><td><strong>{html_lib.escape(t['t2_r4_1'])}</strong></td><td>{html_lib.escape(t['t2_r4_2'])}</td><td>{html_lib.escape(t['t2_r4_3'])}</td><td>{html_lib.escape(t['t2_r4_4'])}</td></tr>
            <tr><td><strong>{html_lib.escape(t['t2_r5_1'])}</strong></td><td>{html_lib.escape(t['t2_r5_2'])}</td><td>{html_lib.escape(t['t2_r5_3'])}</td><td>{html_lib.escape(t['t2_r5_4'])}</td></tr>
          </tbody>
        </table>
      </div>

      <div class="eave-grid">
        <div class="eave-box">
          <h3>{html_lib.escape(t['eave_1_h3'])}</h3>
          <p>{html_lib.escape(t['eave_1_p'])}</p>
        </div>
        <div class="eave-box">
          <h3>{html_lib.escape(t['eave_2_h3'])}</h3>
          <p>{html_lib.escape(t['eave_2_p'])}</p>
        </div>
      </div>

      <h2 id="sec-how-it-works">{html_lib.escape(t['sec3_h2'])}</h2>
      <p>{html_lib.escape(t['sec3_p1'])}</p>

      <div class="formula-box">
        <strong>{html_lib.escape(t['formula_t'])}</strong><br>
        <code>{html_lib.escape(t['formula_1'])}</code><br>
        <code>{html_lib.escape(t['formula_2'])}</code><br>
        <code>{html_lib.escape(t['formula_3'])}</code><br>
        <code>{html_lib.escape(t['formula_4'])}</code>
      </div>

      <h2 id="sec-devices">{html_lib.escape(t['sec4_h2'])}</h2>
      <p>{html_lib.escape(t['sec4_p1'])}</p>
      <ul>
        <li><strong>{html_lib.escape(t['os_mac_t'])}</strong> {html_lib.escape(t['os_mac_p'])}</li>
        <li><strong>{html_lib.escape(t['os_ios_t'])}</strong> {html_lib.escape(t['os_ios_p'])}</li>
        <li><strong>{html_lib.escape(t['os_win_t'])}</strong> {html_lib.escape(t['os_win_p'])}</li>
        <li><strong>{html_lib.escape(t['os_and_t'])}</strong> {html_lib.escape(t['os_and_p'])}</li>
      </ul>

      <h2 id="sec-troubleshoot">{html_lib.escape(t['sec5_h2'])}</h2>
      <p>{html_lib.escape(t['sec5_p1'])}</p>
      <ol>
        <li><strong>{html_lib.escape(t['fix_1_t'])}</strong> {html_lib.escape(t['fix_1_p'])}</li>
        <li><strong>{html_lib.escape(t['fix_2_t'])}</strong> {html_lib.escape(t['fix_2_p'])}</li>
        <li><strong>{html_lib.escape(t['fix_3_t'])}</strong> {html_lib.escape(t['fix_3_p'])}</li>
        <li><strong>{html_lib.escape(t['fix_4_t'])}</strong> {html_lib.escape(t['fix_4_p'])}</li>
        <li><strong>{html_lib.escape(t['fix_5_t'])}</strong> {html_lib.escape(t['fix_5_p'])}</li>
      </ol>

      <h2 id="sec-benefits">{html_lib.escape(t['sec6_h2'])}</h2>
      <p>{html_lib.escape(t['sec6_p1'])}</p>
      <ul>
        <li><strong>{html_lib.escape(t['ben_1_t'])}</strong> {html_lib.escape(t['ben_1_p'])}</li>
        <li><strong>{html_lib.escape(t['ben_2_t'])}</strong> {html_lib.escape(t['ben_2_p'])}</li>
        <li><strong>{html_lib.escape(t['ben_3_t'])}</strong> {html_lib.escape(t['ben_3_p'])}</li>
      </ul>
      <p><a href="/about/">{html_lib.escape(t['author_note'])}</a></p>
    </article>

    <section id="faq" class="section-card">
      <h2>{html_lib.escape(t['faq_h2'])}</h2>
      <div class="faq-list">
{faqs_html}
      </div>
    </section>"""


def render_homepage_html(lang_code, href_code, is_rtl, t):
    dir_attr = "rtl" if is_rtl else "ltr"
    page_url = f"{BASE}/" if lang_code == "en" else f"{BASE}/{lang_code}/"
    home_href = "/" if lang_code == "en" else f"/{lang_code}/"
    faqs = [(t[f"q{i}"], t[f"a{i}"]) for i in range(1, 11)]

    schema = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebSite", "@id": f"{BASE}/#website", "name": t["brand_name"], "url": f"{BASE}/", "inLanguage": href_code},
            {"@type": "ImageObject", "@id": f"{BASE}/#ogimage", "url": f"{BASE}/og-image.png", "width": 1200, "height": 630},
            {
                "@type": "WebPage",
                "@id": f"{page_url}#webpage",
                "url": page_url,
                "name": t["title"],
                "inLanguage": href_code,
                "isPartOf": {"@id": f"{BASE}/#website"},
                "primaryImageOfPage": {"@id": f"{BASE}/#ogimage"},
                "datePublished": LAST_UPDATED_ISO,
                "dateModified": LAST_UPDATED_ISO,
                "description": t["description"],
            },
            {
                "@type": "WebApplication",
                "@id": f"{page_url}#app",
                "name": f'{t["brand_name"]} Online PDF Compressor',
                "url": page_url,
                "applicationCategory": "UtilitiesApplication",
                "applicationSubCategory": "PDFCompressionTool",
                "operatingSystem": "All",
                "browserRequirements": "Requires modern browser Web CompressionStream and HTML5 Canvas",
                "featureList": [
                    "100% local browser PDF compression covering classic xref and PDF 1.5+ /ObjStm object streams",
                    "Light, Balanced, Extreme, and adaptive binary-search Exact Target KB presets (100 KB, 200 KB, 500 KB, 1 MB)",
                    "Multi-file batch PDF compression with pure JavaScript CRC-32 ZIP archive export",
                    "Pro options for Max DPI capping, grayscale conversion, XMP metadata stripping, and page preview",
                ],
                "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
                "description": t["description"],
            },
            {
                "@type": "HowTo",
                "@id": f"{page_url}#howto",
                "name": t["quick_howto_h2"],
                "step": [
                    {"@type": "HowToStep", "position": 1, "name": t["step1_title"], "text": t["quick_howto_step1"]},
                    {"@type": "HowToStep", "position": 2, "name": t["step2_title"], "text": t["quick_howto_step2"]},
                    {"@type": "HowToStep", "position": 3, "name": t["btnDownload"], "text": t["quick_howto_step3"]},
                ],
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{page_url}#breadcrumb",
                "itemListElement": [{"@type": "ListItem", "position": 1, "name": t["nav_home"], "item": page_url}],
            },
            {
                "@type": "FAQPage",
                "@id": f"{page_url}#faq",
                "mainEntity": [
                    {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
                    for q, a in faqs
                ],
            },
        ],
    }

    return f"""<!DOCTYPE html>
<html lang="{href_code}" dir="{dir_attr}" data-theme="day">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>{html_lib.escape(t['title'])}</title>
  <meta name="description" content="{html_lib.escape(t['description'])}">
  <meta name="theme-color" content="#1d4ed8">
  <meta name="google-site-verification" content="{GSC_META}">
  <link rel="canonical" href="{page_url}">
{hreflang_block()}
  <meta property="og:type" content="website">
  <meta property="og:title" content="{html_lib.escape(t['title'])}">
  <meta property="og:description" content="{html_lib.escape(t['description'])}">
  <meta property="og:url" content="{page_url}">
  <meta property="og:image" content="{BASE}/og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{html_lib.escape(t['title'])}">
  <meta name="twitter:description" content="{html_lib.escape(t['description'])}">
  <meta name="twitter:image" content="{BASE}/og-image.png">
{head_icons_html()}
  <script type="application/ld+json">{json.dumps(schema, ensure_ascii=False)}</script>
</head>
<body data-page="home" data-tool-mode="compress" class="has-sticky-bar">
{header_html("home", lang_code, t, is_home=True)}
  <main class="container">
{workbench_html(t, active="home", default_preset="balanced", default_kb="200", home_href=home_href)}
{home_editorial_html(t)}
  </main>
  <div id="mobile-sticky-bar" aria-live="polite">
    <span id="sticky-savings-text">{html_lib.escape(t['stickyDefault'])}</span>
    <a id="sticky-cta-btn" href="#result-card">{html_lib.escape(t['mobile_see_result'])} &darr;</a>
  </div>
{footer_html(t)}
{site_scripts_html(t)}
</body>
</html>
"""


def build_split_pages(en):
    splits = [
        {
            "slug": "compress-pdf-to-100kb",
            "tool_mode": "target_100kb",
            "active_key": "target_100kb",
            "crumb": "Compress PDF to 100 KB",
            "title": "Compress PDF to 100 KB Online Free | Reduce PDF Size Below 100 KB",
            "description": "Compress PDF to 100 KB online free with no sign up. Shrink PDF files to 50 KB, 100 KB, or 150 KB for job, exam, and government portal uploads locally in your browser.",
            "h1": "Compress PDF to 100 KB Online Free",
            "subtitle": "Automatically tune embedded scan DPI and JPEG quality in browser RAM until your PDF lands cleanly under 100 KB (102,400 bytes) with zero uploads.",
            "drop_title": "Drop your PDF to compress below 100 KB",
            "default_preset": "target_kb",
            "default_kb": "100",
            "default_dpi": "110",
            "default_grayscale": False,
            "pro_open": False,
            "size_chips": [("50", "50 KB"), ("100", "100 KB"), ("150", "150 KB"), ("200", "200 KB"), ("500", "500 KB"), ("1024", "1 MB")],
            "app_name": "ReduceMyPDF 100 KB PDF Compressor",
            "howto_h2": "How to Reduce PDF File Size to 100 KB in 3 Steps",
            "howto_steps": (
                "Drop your PDF document above or tap Select PDF Files from your phone or PC.",
                "Keep Exact Target KB at 100 KB (or tap 50 KB / 150 KB chips) and optionally enable Grayscale for black-and-white forms.",
                "Review the compressed byte size and Page 1 preview, then click Download Compressed PDF.",
            ),
            "howto_note": "Tip: If a government portal counts 1 KB as 1,000 bytes instead of 1,024 bytes, type 96 into Target KB to guarantee acceptance on both validators.",
            "guide_h2": "How to Compress a PDF to 100 KB Without Making Text Unreadable",
            "body_html": """      <p>Portal upload forms for recruitment, scholarships, university admissions, and government certificates routinely enforce a hard <strong>100 KB</strong> ceiling (or even tighter <strong>50 KB</strong> and <strong>150 KB</strong> caps). Standard camera scans and desktop exports often land between 600 KB and 4 MB, causing instant upload rejections.</p>
      <p>This dedicated <strong>Compress PDF to 100 KB</strong> workflow opens pre-set to our adaptive binary-search solver with a <code>100 KB</code> byte cap and <code>110 DPI</code> image ceiling. ReduceMyPDF shrinks embedded raster scans step by step while preserving clean vector text, PDF structure, and searchable layers locally inside browser memory.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Strict Portal Target</th>
              <th>Binary Limit (Bytes)</th>
              <th>Safe Input Target KB</th>
              <th>Recommended Pro Settings for Sharp Text</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>50 KB PDF Limit</strong></td><td>51,200 bytes</td><td>48 KB</td><td>1 to 2 pages max, 72 to 96 DPI, enable Grayscale</td></tr>
            <tr><td><strong>100 KB PDF Limit</strong></td><td>102,400 bytes</td><td>96 KB</td><td>1 to 4 pages, 110 DPI cap, Strip Metadata checked</td></tr>
            <tr><td><strong>150 KB PDF Limit</strong></td><td>153,600 bytes</td><td>146 KB</td><td>2 to 6 pages, 110 to 150 DPI, color or grayscale</td></tr>
          </tbody>
        </table>
      </div>

      <p>Need slightly more headroom for multi-page documents or email attachments? Switch to <a href="/compress-pdf-to-200kb/">Compress PDF to 200 KB</a>, <a href="/shrink-pdf-for-email/">Shrink PDF for Email</a>, or return to the <a href="/">Main ReduceMyPDF Workbench</a>.</p>""",
            "faqs": [
                ("How do I compress a PDF to 100 KB online free without losing quality?", "Drop your PDF on this page, keep Exact Target KB set to 100 KB, and click Compress PDF Now. ReduceMyPDF shrinks embedded images cleanly inside browser memory while keeping text readable."),
                ("Why did my 10-page color PDF stop slightly above 100 KB?", "A 10-page full-color photo scan holds millions of pixels across ten pages. To hit 100 KB or 50 KB on multi-page scans, open Pro Options, enable Grayscale, and select 72 DPI."),
                ("Should I type 96 KB instead of 100 KB for strict portals?", "Yes. If an upload portal defines 100 KB as 100,000 decimal bytes rather than 102,400 binary bytes, targeting 96 KB leaves a safe buffer for both calculators."),
                ("Can I compress a PDF to 50 KB or 150 KB on this page?", "Yes. Tap the 50 KB or 150 KB chip right below the presets (or enter any exact number in Target KB) and run compression immediately."),
                ("Are my certificates or ID PDFs uploaded to a cloud server?", "No. All PDF parsing, image re-encoding, and metadata stripping happen strictly inside your own browser RAM with zero uploads."),
            ],
        },
        {
            "slug": "compress-pdf-to-200kb",
            "tool_mode": "target_200kb",
            "active_key": "target_200kb",
            "crumb": "Compress PDF to 200 KB",
            "title": "Compress PDF to 200 KB Without Losing Quality | Free Online Tool",
            "description": "Compress PDF to 200 KB online free with zero server uploads. Shrink resumes, visa packets, bank statements, and scanned PDFs under 200 KB, 300 KB, 500 KB, or 1 MB.",
            "h1": "Compress PDF to 200 KB Without Losing Quality",
            "subtitle": "Hit exact 200 KB, 300 KB, 500 KB, or 1 MB upload limits for visas, job applications, and transcripts with crisp legibility and zero sign up.",
            "drop_title": "Drop your PDF to compress under 200 KB",
            "default_preset": "target_kb",
            "default_kb": "200",
            "default_dpi": "150",
            "default_grayscale": False,
            "pro_open": False,
            "size_chips": [("100", "100 KB"), ("200", "200 KB"), ("300", "300 KB"), ("500", "500 KB"), ("1024", "1 MB")],
            "app_name": "ReduceMyPDF 200 KB PDF Compressor",
            "howto_h2": "How to Reduce PDF Size to 200 KB in 3 Steps",
            "howto_steps": (
                "Select or drag your resume, visa packet, or scanned PDF into the upload area.",
                "Keep Exact Target KB at 200 KB (or tap 300 KB, 500 KB, or 1 MB chips for larger packets).",
                "Check the Before vs. After preview and click Download Compressed PDF.",
            ),
            "howto_note": "200 KB is the sweet spot for preserving color stamps, signatures, and multi-page form text without visible pixelation.",
            "guide_h2": "Specs & Tips for 200 KB, 300 KB, 500 KB, and 1 MB Portal Uploads",
            "body_html": """      <p>Visas, background-check portals, bank KYC uploads, and job application systems most commonly enforce a <strong>200 KB</strong> or <strong>500 KB</strong> file size limit. At <code>200 KB</code>, you have double the byte budget of a 100 KB cap, making it easy to preserve crisp color stamps, portrait photos, and 2 to 6 pages of readable text.</p>
      <p>ReduceMyPDF pre-loads this page in <strong>Exact Target KB</strong> mode at <code>200 KB</code> with <code>150 DPI</code> clarity and automatic XMP metadata stripping. Quick chips for <code>100 KB</code>, <code>300 KB</code>, <code>500 KB</code>, and <code>1 MB</code> let you adjust instantly if a portal accepts slightly larger packets.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Upload Target</th>
              <th>Typical Page Count</th>
              <th>Color vs. Grayscale</th>
              <th>Common Document Types</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>200 KB PDF</strong></td><td>1 to 5 pages</td><td>Color or Grayscale</td><td>Visa application forms, single resumes, tax certificates</td></tr>
            <tr><td><strong>300 KB PDF</strong></td><td>2 to 8 pages</td><td>Color safe at 110 to 150 DPI</td><td>Academic transcripts, signed leases, insurance cards</td></tr>
            <tr><td><strong>500 KB PDF</strong></td><td>4 to 12 pages</td><td>Color 150 DPI</td><td>Bank statements, multi-page scan packets, medical records</td></tr>
            <tr><td><strong>1 MB PDF (1024 KB)</strong></td><td>8 to 25 pages</td><td>High-detail 150 to 220 DPI</td><td>Mortgage packets, HR onboarding bundles, client portfolios</td></tr>
          </tbody>
        </table>
      </div>

      <p>Need an even smaller 100 KB output or optimizing large files for Gmail and Outlook? Switch to <a href="/compress-pdf-to-100kb/">Compress PDF to 100 KB</a> or <a href="/shrink-pdf-for-email/">Shrink PDF for Email</a>.</p>""",
            "faqs": [
                ("How do I resize a PDF to 200 KB without losing quality?", "Upload your PDF here, leave Exact Target KB on 200 KB, and click Compress PDF Now. Our solver tests quality and DPI steps in browser memory to maximize sharpness under 200 KB."),
                ("Can a 5-page scanned PDF fit under 200 KB?", "Yes, especially if you enable Grayscale inside Pro Options or pick 110 DPI Max Image DPI. Even 5 pages of clean scans fit comfortably inside 200 KB."),
                ("Why did ReduceMyPDF warn that my PDF has no large raster images?", "If your resume or document is pure typed vector text already weighing 45 KB to 120 KB, it contains no compressible photos and is already under 200 KB."),
                ("Can I target 300 KB, 500 KB, or 1 MB on this page too?", "Yes. Tap the 300 KB, 500 KB, or 1 MB quick chips directly below the presets to switch target limits in one tap."),
                ("Does compressing to 200 KB work on iPhone, Mac, Windows, and Android?", "Yes. Everything runs in Safari, Chrome, and Edge via standard Web APIs with zero app installation or sign up."),
            ],
        },
        {
            "slug": "shrink-pdf-for-email",
            "tool_mode": "email",
            "active_key": "email",
            "crumb": "Shrink PDF for Email",
            "title": "Shrink PDF for Email Attachment Free | Compress Large PDF to 2MB, 5MB, 10MB",
            "description": "Shrink PDF for email attachments free with zero server uploads. Compress large multi-page PDFs under 2 MB, 5 MB, or 10 MB for Gmail, Outlook, Yahoo, and corporate mail.",
            "h1": "Shrink PDF for Email Attachment Free",
            "subtitle": "Cut heavy multi-page PDF scans well below Gmail, Outlook, and 10 MB corporate mail limits in seconds without uploading confidential attachments.",
            "drop_title": "Drop heavy PDFs to shrink for email attachment",
            "default_preset": "balanced",
            "default_kb": "5120",
            "default_dpi": "150",
            "default_grayscale": False,
            "pro_open": False,
            "size_chips": [("100", "100 KB"), ("200", "200 KB"), ("500", "500 KB"), ("1024", "1 MB"), ("2048", "2 MB"), ("5120", "5 MB"), ("10240", "10 MB")],
            "app_name": "ReduceMyPDF Email Attachment Compressor",
            "howto_h2": "How to Make a PDF Smaller for Email in 3 Steps",
            "howto_steps": (
                "Drop one or several large PDF attachments into the box above.",
                "Keep Balanced selected for crisp readability, or tap 2 MB, 5 MB, or 10 MB chips to enforce a strict corporate mail cap.",
                "Download your smaller PDF (or Download All ZIP for multiple attachments) and attach straight to your email.",
            ),
            "howto_note": "Keeping email PDFs under 5 MB prevents mobile data timeouts and avoids bouncing at strict 10 MB corporate mail gateways.",
            "guide_h2": "Email Provider PDF Attachment Limits (Gmail, Outlook, Yahoo & Corporate Mail)",
            "body_html": """      <p>Nothing slows down client communication or job applications like a bounced email warning that your PDF exceeds the recipient's attachment cap. Even when your own inbox allows 25 MB, many corporate Exchange servers, government HR inboxes, and legal portals reject incoming mail larger than <strong>10 MB</strong> or <strong>5 MB</strong> once Base64 email encoding adds ~33% overhead.</p>
      <p>This workflow starts in <strong>Balanced</strong> mode (150 DPI image cap + lossless stream compression + metadata stripping) so large multi-page scans typically shrink 50% to 75% in one click while keeping signatures, charts, and fine print sharp. Need a hard cap? Tap the <code>2 MB</code>, <code>5 MB</code>, or <code>10 MB</code> chips anytime.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Email Provider / Gateway</th>
              <th>Published Attachment Limit</th>
              <th>Safe PDF Size (After ~33% MIME Overhead)</th>
              <th>Recommended Setting</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Gmail (Web &amp; Mobile)</strong></td><td>25 MB</td><td>Under 18 MB (ideal 2 to 5 MB)</td><td>Balanced preset (150 DPI)</td></tr>
            <tr><td><strong>Outlook / Microsoft 365</strong></td><td>20 MB (default)</td><td>Under 14 MB (ideal 2 to 5 MB)</td><td>Balanced preset or 5 MB chip</td></tr>
            <tr><td><strong>Yahoo Mail</strong></td><td>25 MB</td><td>Under 18 MB</td><td>Balanced or Light preset</td></tr>
            <tr><td><strong>Corporate Exchange / HR Gateways</strong></td><td>10 MB strict</td><td>Under 7 MB (tap 5 MB chip)</td><td>5 MB Target KB or Extreme preset</td></tr>
          </tbody>
        </table>
      </div>

      <p>Applying to an online form with a tighter kilobyte cap? Switch to <a href="/compress-pdf-to-100kb/">Compress PDF to 100 KB</a> or <a href="/compress-pdf-to-200kb/">Compress PDF to 200 KB</a>.</p>""",
            "faqs": [
                ("Why does a 19 MB PDF bounce on a 25 MB email limit?", "Email servers encode binary PDF attachments using Base64 MIME encoding, which inflates file weight by roughly 33%. A 19 MB PDF becomes ~25.3 MB in transit and gets rejected. Compressing it under 10 MB or 5 MB prevents bounces."),
                ("What is the best preset to shrink a PDF for email without blurry text?", "Balanced (Recommended) keeps crisp text and 150 DPI embedded graphics while cutting typical scan size by 50% to 75%. Pick Light for print brochures."),
                ("Can I compress multiple PDF attachments at once before emailing?", "Yes. Drop all attachments together into ReduceMyPDF, verify each file's new size in the queue, and download them individually or as one ZIP file."),
                ("Does shrinking a PDF for email remove hyperlinks or text search?", "No. ReduceMyPDF re-encodes bloated image XObjects and strips unused metadata while preserving PDF text streams and document structure."),
                ("Is it safe to compress confidential contracts or tax PDFs here?", "Yes. Every byte stays inside your browser RAM using local Web APIs. Nothing is uploaded to remote servers."),
            ],
        },
    ]

    for sp in splits:
        url = f'{BASE}/{sp["slug"]}/'
        schema = {
            "@context": "https://schema.org",
            "@graph": [
                {"@type": "WebSite", "@id": f"{BASE}/#website", "name": en["brand_name"], "url": f"{BASE}/", "inLanguage": "en"},
                {"@type": "ImageObject", "@id": f"{BASE}/#ogimage", "url": f"{BASE}/og-image.png", "width": 1200, "height": 630},
                {
                    "@type": "WebPage",
                    "@id": f"{url}#webpage",
                    "url": url,
                    "name": sp["title"],
                    "isPartOf": {"@id": f"{BASE}/#website"},
                    "primaryImageOfPage": {"@id": f"{BASE}/#ogimage"},
                    "datePublished": LAST_UPDATED_ISO,
                    "dateModified": LAST_UPDATED_ISO,
                    "description": sp["description"],
                },
                {
                    "@type": "WebApplication",
                    "@id": f"{url}#app",
                    "name": sp["app_name"],
                    "url": url,
                    "applicationCategory": "UtilitiesApplication",
                    "applicationSubCategory": "PDFCompressionTool",
                    "operatingSystem": "All",
                    "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
                    "description": sp["description"],
                },
                {
                    "@type": "BreadcrumbList",
                    "@id": f"{url}#breadcrumb",
                    "itemListElement": [
                        {"@type": "ListItem", "position": 1, "name": en["nav_home"], "item": f"{BASE}/"},
                        {"@type": "ListItem", "position": 2, "name": sp["crumb"], "item": url},
                    ],
                },
                {
                    "@type": "FAQPage",
                    "@id": f"{url}#faq",
                    "mainEntity": [
                        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
                        for q, a in sp["faqs"]
                    ],
                },
            ],
        }
        sanity_check_text(sp["title"], sp["slug"])
        sanity_check_text(sp["description"], sp["slug"])
        sanity_check_text(sp["faqs"], sp["slug"])
        sanity_check_text(sp["body_html"], sp["slug"], is_html=True)

        wb = workbench_html(
            en,
            active=sp["active_key"],
            h1_text=sp["h1"],
            subtitle_text=sp["subtitle"],
            drop_title=sp["drop_title"],
            default_preset=sp["default_preset"],
            default_kb=sp["default_kb"],
            size_chips=sp["size_chips"],
            default_dpi=sp["default_dpi"],
            default_grayscale=sp["default_grayscale"],
            pro_open=sp["pro_open"],
        )
        faq_items = "\n".join(
            f'        <details class="faq-item"><summary>{html_lib.escape(q)}</summary><p>{html_lib.escape(a)}</p></details>'
            for q, a in sp["faqs"]
        )
        s1, s2, s3 = sp["howto_steps"]
        html = f"""<!DOCTYPE html>
<html lang="en" dir="ltr" data-theme="day">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>{html_lib.escape(sp["title"])}</title>
  <meta name="description" content="{html_lib.escape(sp["description"])}">
  <meta name="theme-color" content="#1d4ed8">
  <link rel="canonical" href="{url}">
  <link rel="alternate" hreflang="en" href="{url}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="{html_lib.escape(sp["title"])}">
  <meta property="og:description" content="{html_lib.escape(sp["description"])}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{BASE}/og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{html_lib.escape(sp["title"])}">
  <meta name="twitter:description" content="{html_lib.escape(sp["description"])}">
  <meta name="twitter:image" content="{BASE}/og-image.png">
{head_icons_html()}
  <script type="application/ld+json">{json.dumps(schema, ensure_ascii=False)}</script>
</head>
<body data-page="{sp["slug"]}" data-tool-mode="{sp["tool_mode"]}" class="has-sticky-bar">
{header_html(sp["active_key"], "en", en)}
  <main class="container">
{wb}

    <section id="quick-howto" class="helpful-tool-card" aria-label="{html_lib.escape(sp['howto_h2'])}">
      <h2>{html_lib.escape(sp['howto_h2'])}</h2>
      <ol class="helpful-steps">
        <li><strong>1.</strong> {html_lib.escape(s1)}</li>
        <li><strong>2.</strong> {html_lib.escape(s2)}</li>
        <li><strong>3.</strong> {html_lib.escape(s3)}</li>
      </ol>
      <p class="helpful-tool-note">{html_lib.escape(sp['howto_note'])}</p>
    </section>

    <article class="editorial-article">
      <h2>{html_lib.escape(sp["guide_h2"])}</h2>
{sp["body_html"]}
      <p><strong>Author &amp; Engineering:</strong> Built and verified by <a href="/about/">Akshay Pimple</a>. Last updated {LAST_UPDATED}.</p>
    </article>

    <section id="faq" class="section-card">
      <h2>Frequently Asked Questions</h2>
      <div class="faq-list">
{faq_items}
      </div>
    </section>
  </main>
  <div id="mobile-sticky-bar" aria-live="polite">
    <span id="sticky-savings-text">{html_lib.escape(en['stickyDefault'])}</span>
    <a id="sticky-cta-btn" href="#result-card">{html_lib.escape(en['mobile_see_result'])} &darr;</a>
  </div>
{footer_html(en)}
{site_scripts_html(en)}
</body>
</html>
"""
        sanity_check_text(html, sp["slug"], is_html=True)
        write_file(f'{sp["slug"]}/index.html', html)
    return [sp["slug"] for sp in splits]


def build_legal_pages(en):
    def legal_shell(slug, nav_key, crumb, title, desc, schema_obj, body):
        url = f"{BASE}/{slug}/"
        return f"""<!DOCTYPE html>
<html lang="en" dir="ltr" data-theme="day">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>{html_lib.escape(title)}</title>
  <meta name="description" content="{html_lib.escape(desc)}">
  <meta name="theme-color" content="#1d4ed8">
  <link rel="canonical" href="{url}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="{html_lib.escape(title)}">
  <meta property="og:description" content="{html_lib.escape(desc)}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{BASE}/og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{html_lib.escape(title)}">
  <meta name="twitter:description" content="{html_lib.escape(desc)}">
  <meta name="twitter:image" content="{BASE}/og-image.png">
{head_icons_html()}
  <script type="application/ld+json">{json.dumps(schema_obj, ensure_ascii=False)}</script>
</head>
<body data-page="legal" data-legal-page="{slug}">
{header_html(nav_key, "en", en)}
  <main class="container">
    <nav class="breadcrumb-bar" aria-label="Breadcrumb">
      <a href="/">{html_lib.escape(en['nav_home'])}</a>
      <span aria-hidden="true">/</span>
      <span>{html_lib.escape(crumb)}</span>
    </nav>
    <article class="editorial-article">
{body}
    </article>
  </main>
{footer_html(en)}
{site_scripts_html(en)}
</body>
</html>
"""

    # 1. /about/ (Executive Summary Banner + 2-Col Comparison + 3-Col PDF Modules + Verification Table)
    about_schema = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebSite", "@id": f"{BASE}/#website", "name": en["brand_name"], "url": f"{BASE}/"},
            {
                "@type": "Person",
                "@id": f"{BASE}/#person",
                "name": "Akshay Pimple",
                "jobTitle": "Independent Web Utility Developer",
                "url": "https://akshaypimple8805.github.io/",
                "sameAs": [
                    "https://akshaypimple8805.github.io/",
                    "https://github.com/akshaypimple8805",
                    "https://www.instagram.com/_akshay_pimpale/?hl=en",
                    "https://mr.quora.com/profile/Akshay-Pimpale-14",
                ],
            },
            {
                "@type": "Organization",
                "@id": f"{BASE}/#organization",
                "name": en["brand_name"],
                "url": f"{BASE}/",
                "email": CONTACT_EMAIL,
                "founder": {"@id": f"{BASE}/#person"},
            },
            {
                "@type": "AboutPage",
                "@id": f"{BASE}/about/#webpage",
                "url": f"{BASE}/about/",
                "name": f'About {en["brand_name"]} | Client-Side PDF Compression Architecture',
                "isPartOf": {"@id": f"{BASE}/#website"},
                "mainEntity": {"@id": f"{BASE}/#person"},
                "about": {"@id": f"{BASE}/#organization"},
                "datePublished": LAST_UPDATED_ISO,
                "dateModified": LAST_UPDATED_ISO,
                "description": "Learn why Akshay Pimple built ReduceMyPDF and how its pure JavaScript PDF object stream parser and target-KB solver run strictly in browser RAM.",
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{BASE}/about/#breadcrumb",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": en["nav_home"], "item": f"{BASE}/"},
                    {"@type": "ListItem", "position": 2, "name": "About Us", "item": f"{BASE}/about/"},
                ],
            },
        ],
    }
    about_body = f"""      <div class="legal-banner-card">
        <span class="legal-kicker">Architecture &amp; Creator Story</span>
        <h1>About {en["brand_name"]}: Local Binary PDF Compression Without Uploads</h1>
        <p><em>Last updated: {LAST_UPDATED}</em></p>
        <p style="margin-bottom:0"><strong>{en["brand_name"]}</strong> (<code>{BASE}/</code>) was engineered by independent developer <strong>Akshay Pimple</strong> to fix two everyday frustrations with online PDF tools: pushing confidential contracts, tax statements, and ID scans onto remote upload servers, and hitting opaque 2-file paywalls when trying to shrink a PDF down to 100 KB or 200 KB.</p>
      </div>

      <div class="legal-compare-grid">
        <div class="legal-card">
          <h2>How ReduceMyPDF Works</h2>
          <ul>
            <li>Reads PDF byte buffers directly inside browser RAM using standard Web APIs.</li>
            <li>Rewrites embedded image XObjects, removes XMP XML bloat, and deflates streams locally.</li>
            <li>Preserves valid PDF cross-reference offsets and multi-page structure with zero server roundtrips.</li>
          </ul>
        </div>
        <div class="legal-card">
          <h2>What We Explicitly Refuse to Do</h2>
          <ul>
            <li>Zero cloud storage queues, zero temporary file buckets, and zero account sign-up gates.</li>
            <li>Zero fake savings on pure-text vector PDFs (our engine reports honest warnings instead).</li>
            <li>Zero watermarks, zero locked presets, and zero fabricated star ratings.</li>
          </ul>
        </div>
      </div>

      <h2>Core Subsystems Inside <code>pdf-engine.js</code></h2>
      <div class="legal-trio-grid">
        <div class="legal-card">
          <h3>1. Classic XRef &amp; /ObjStm Parser</h3>
          <p>Handles both legacy <code>xref</code> trailers and modern PDF 1.5+ compressed <code>/Type /XRef</code> and <code>/ObjStm</code> object streams so newer Mac, iOS, and Word exports compress reliably.</p>
        </div>
        <div class="legal-card">
          <h3>2. Image XObject Optimizer</h3>
          <p>Targets embedded <code>/DCTDecode</code> JPEG scans and <code>/FlateDecode</code> RGB/Gray bitmaps, applying optional Max DPI capping and grayscale conversion without rasterizing sharp vector fonts.</p>
        </div>
        <div class="legal-card">
          <h3>3. Target-KB Binary Solver</h3>
          <p>Runs iterative scale and quality steps to bring oversized PDFs cleanly under exact 100 KB, 200 KB, 500 KB, or 5 MB caps, plus CRC-32 store ZIP export for batches.</p>
        </div>
      </div>

      <h2>Automated Engine Verification Matrix</h2>
      <p>Every change to the ReduceMyPDF compression engine is verified across deterministic synthetic PDF roundtrips before deployment:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>PDF Fixture Tested</th>
              <th>Internal Structure</th>
              <th>Verified Engine Behavior</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Multi-Page JPEG Scan PDF</strong></td><td>Classic <code>xref</code> + high-res <code>/DCTDecode</code> streams</td><td>Re-encodes image streams at target DPI with substantial byte reduction and valid page count</td></tr>
            <tr><td><strong>PNG-Flate Predictor PDF</strong></td><td>PDF 1.5+ <code>/FlateDecode</code> + <code>/Predictor 12</code></td><td>Decompresses and unfilters pixel rows cleanly before compact JPEG re-encoding</td></tr>
            <tr><td><strong>Object Stream PDF</strong></td><td><code>/Type /XRef</code> + <code>/ObjStm</code> compressed objects</td><td>Unpacks object streams cleanly, optimizes contents, and writes a valid readable PDF</td></tr>
            <tr><td><strong>Vector Text-Only &amp; Encrypted PDFs</strong></td><td>Pure vector commands / <code>/Encrypt</code> dictionary</td><td>Issues honest minimal-savings notice on text-only PDFs and clean error guard on encrypted PDFs</td></tr>
          </tbody>
        </table>
      </div>

      <h2>Accuracy Boundaries, Monetization &amp; Corrections</h2>
      <p>{en["brand_name"]} stays 100% free worldwide through clearly separated Google AdSense placements. While our parser preserves standard PDF geometry, encrypted documents cannot be altered without first removing password protection, and text-only PDFs without embedded photos naturally offer limited size reduction. Send bug reports or correction notes anytime to <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>.</p>
      <p><strong>Maintainer Links:</strong> <a href="https://akshaypimple8805.github.io/" target="_blank" rel="noopener">Portfolio</a> &bull; <a href="https://github.com/akshaypimple8805" target="_blank" rel="noopener">GitHub</a> &bull; <a href="https://www.instagram.com/_akshay_pimpale/?hl=en" target="_blank" rel="noopener">Instagram</a> &bull; <a href="https://mr.quora.com/profile/Akshay-Pimpale-14" target="_blank" rel="noopener">Quora</a></p>"""
    sanity_check_text(about_body, "about", is_html=True)
    write_file("about/index.html", legal_shell("about", "", "About Us", f'About {en["brand_name"]} | Client-Side PDF Compression & Creator', "Meet Akshay Pimple and explore how ReduceMyPDF compresses classic xref and PDF 1.5+ /ObjStm files strictly in browser RAM.", about_schema, about_body))

    # 2. /contact/ (PDF Pre-Flight Triage Cards + Asymmetric Local Contact Form & Direct Desk)
    contact_schema = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebSite", "@id": f"{BASE}/#website", "name": en["brand_name"], "url": f"{BASE}/"},
            {
                "@type": "ContactPage",
                "@id": f"{BASE}/contact/#webpage",
                "url": f"{BASE}/contact/",
                "name": f'Contact Support | {en["brand_name"]}',
                "isPartOf": {"@id": f"{BASE}/#website"},
                "datePublished": LAST_UPDATED_ISO,
                "dateModified": LAST_UPDATED_ISO,
                "description": f"Contact Akshay Pimple ({CONTACT_EMAIL}) for Worldwide ReduceMyPDF bug reports, /ObjStm compatibility feedback, or translation notes.",
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{BASE}/contact/#breadcrumb",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": en["nav_home"], "item": f"{BASE}/"},
                    {"@type": "ListItem", "position": 2, "name": "Contact Us", "item": f"{BASE}/contact/"},
                ],
            },
        ],
    }
    contact_body = f"""      <span class="legal-kicker">Worldwide Remote Support (24 to 48h SLA)</span>
      <h1>Contact {en["brand_name"]} Support &amp; Bug Desk</h1>
      <p><em>Last updated: {LAST_UPDATED}</em></p>
      <p>Found a PDF file that triggers a stream parsing error, want a new exact-KB workflow preset, or spotted a phrasing issue in any of our 72 languages? Check the three PDF triage tips below, then draft an email locally or write directly to <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>.</p>

      <div class="legal-trio-grid">
        <div class="legal-card">
          <h3>PDF Size Barely Dropped?</h3>
          <p>Pure text/vector PDFs contain no large raster photos. Try enabling Grayscale and 110 DPI in Pro Options for scanned documents.</p>
        </div>
        <div class="legal-card">
          <h3>Encrypted PDF Blocked?</h3>
          <p>Password-protected or locked PDFs must be unlocked locally via Print to PDF before browser compression can inspect and shrink them.</p>
        </div>
        <div class="legal-card">
          <h3>Never Email Private IDs</h3>
          <p>Do not attach confidential tax forms, passports, or medical records to bug reports; share only browser, OS, and approximate page count.</p>
        </div>
      </div>

      <div class="legal-contact-grid">
        <div class="legal-card">
          <h2>Local Bug &amp; Feedback Composer</h2>
          <p>This form builds a local <code>mailto:</code> draft inside your browser without sending form entries through external servers.</p>
          <form id="contact-form">
            <div class="field">
              <label for="cf-name">Your Name</label>
              <input id="cf-name" type="text" required placeholder="Enter your name">
            </div>
            <div class="field">
              <label for="cf-email">Reply Email</label>
              <input id="cf-email" type="email" required placeholder="you@example.com">
            </div>
            <div class="field field--full">
              <label for="cf-topic">Issue Category</label>
              <select id="cf-topic">
                <option value="PDF Compression or Target KB Issue">PDF Compression or Target KB Issue</option>
                <option value="PDF Viewer or Modern Object Stream Bug">PDF Viewer or Modern Compressed PDF Bug</option>
                <option value="Email Attachment or New Preset Request">Email Attachment or New Preset Request</option>
                <option value="72-Language Translation Feedback">72-Language Translation Feedback</option>
              </select>
            </div>
            <div class="field field--full">
              <label for="cf-msg">Device, Browser &amp; PDF Symptoms</label>
              <textarea id="cf-msg" required placeholder="Mention OS (Mac/Windows/iOS/Android), browser, approximate file size, and what happened..."></textarea>
            </div>
            <div class="field--full" style="display:flex;flex-wrap:wrap;gap:10px">
              <button type="submit" class="btn-primary">Draft Email Locally</button>
              <button id="btn-copy-email" type="button" class="btn-secondary" data-email="{CONTACT_EMAIL}">Copy Support Email</button>
            </div>
            <div id="contact-status" class="export-status" hidden role="status"></div>
          </form>
        </div>

        <aside class="legal-card" aria-label="Direct maintainer contact details">
          <h2>Direct Support Desk</h2>
          <p><strong>Official Email:</strong><br><a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a></p>
          <p><strong>Coverage &amp; Response SLA:</strong><br>Worldwide remote developer support with typical replies within 24 to 48 hours.</p>
          <p><strong>Maintainer Profiles:</strong><br>
            <a href="https://akshaypimple8805.github.io/" target="_blank" rel="noopener">Portfolio</a> &bull;
            <a href="https://github.com/akshaypimple8805" target="_blank" rel="noopener">GitHub</a> &bull;
            <a href="https://www.instagram.com/_akshay_pimpale/?hl=en" target="_blank" rel="noopener">Instagram</a> &bull;
            <a href="https://mr.quora.com/profile/Akshay-Pimpale-14" target="_blank" rel="noopener">Quora</a>
          </p>
        </aside>
      </div>"""
    sanity_check_text(contact_body, "contact", is_html=True)
    write_file("contact/index.html", legal_shell("contact", "contact", "Contact Us", f'Contact Us | {en["brand_name"]}', f"Contact Akshay Pimple at {CONTACT_EMAIL} for Worldwide ReduceMyPDF support within 24 to 48 hours.", contact_schema, contact_body))

    # 3. /privacy-policy/ (Zero-Upload Guarantee Strip + 4-Stage Memory Timeline + Google AdSense Partner-Sites + 3-Col GDPR/CCPA/COPPA)
    priv_schema = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebSite", "@id": f"{BASE}/#website", "name": en["brand_name"], "url": f"{BASE}/"},
            {
                "@type": "WebPage",
                "@id": f"{BASE}/privacy-policy/#webpage",
                "url": f"{BASE}/privacy-policy/",
                "name": f'Privacy Policy | {en["brand_name"]}',
                "isPartOf": {"@id": f"{BASE}/#website"},
                "datePublished": LAST_UPDATED_ISO,
                "dateModified": LAST_UPDATED_ISO,
                "description": "ReduceMyPDF privacy policy explaining 100% browser-RAM PDF compression, Google AdSense Partner Sites cookies, GDPR, CCPA/CPRA, and COPPA.",
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{BASE}/privacy-policy/#breadcrumb",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": en["nav_home"], "item": f"{BASE}/"},
                    {"@type": "ListItem", "position": 2, "name": "Privacy Policy", "item": f"{BASE}/privacy-policy/"},
                ],
            },
        ],
    }
    priv_body = f"""      <div class="callout-ok">
        <span class="legal-kicker">Zero-Upload Architecture</span>
        <h1 style="margin:0 0 6px">Privacy Policy for {en["brand_name"]}</h1>
        <p style="margin:0"><em>Effective Date: {LAST_UPDATED} &bull; Last updated: {LAST_UPDATED}</em><br>
        All PDF parsing, image stream compression, preview rendering, and ZIP packaging on <code>{BASE}/</code> execute exclusively inside your device's browser memory. Zero PDF bytes are ever uploaded to remote servers.</p>
      </div>

      <h2>PDF Byte Lifecycle Inside Your Browser</h2>
      <div class="lifecycle-steps">
        <div class="lifecycle-step">
          <span class="lifecycle-num">Stage 01</span>
          <h3>Local File Read</h3>
          <p><code>File.arrayBuffer()</code> reads your selected PDF directly into local browser RAM without HTTP POST uploads.</p>
        </div>
        <div class="lifecycle-step">
          <span class="lifecycle-num">Stage 02</span>
          <h3>Stream Optimization</h3>
          <p>Web <code>CompressionStream</code> and HTML5 Canvas re-encode embedded scans locally with zero server telemetry.</p>
        </div>
        <div class="lifecycle-step">
          <span class="lifecycle-num">Stage 03</span>
          <h3>Instant Blob Save</h3>
          <p>Your compressed PDF or ZIP downloads via a temporary local <code>blob:</code> URL and clears immediately when you close the tab.</p>
        </div>
        <div class="lifecycle-step">
          <span class="lifecycle-num">Stage 04</span>
          <h3>UI Preferences</h3>
          <p>Only your chosen Light or Dark display mode is saved locally in browser <code>localStorage</code>.</p>
        </div>
      </div>

      <h2>Google AdSense &amp; Partner-Sites Cookie Notice</h2>
      <p>To operate {en["brand_name"]} completely free with zero watermarks or subscriptions, this website displays advertisements served by Google AdSense:</p>
      <ul>
        <li>Third-party vendors, including Google, use cookies (such as the DoubleClick cookie) to serve ads based on your prior visits to this website or other websites on the internet.</li>
        <li>Learn exactly how Google uses information from sites or apps that use its services at <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener">https://policies.google.com/technologies/partner-sites</a>.</li>
        <li>Opt out of personalized advertising anytime by visiting <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener">Google Ads Settings</a>.</li>
      </ul>

      <h2>Regional Privacy Rights (GDPR, CCPA/CPRA &amp; COPPA)</h2>
      <div class="legal-trio-grid">
        <div class="legal-card">
          <h3>EEA &amp; UK GDPR</h3>
          <p>We store zero user profiles, account records, or PDF logs. You control ad cookies through your consent settings and may email <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a> to delete any voluntary support emails.</p>
        </div>
        <div class="legal-card">
          <h3>California CCPA / CPRA</h3>
          <p>{en["brand_name"]} does not sell or rent personal information to data brokers. Only standard third-party ad network scripts operate as disclosed above.</p>
        </div>
        <div class="legal-card">
          <h3>COPPA (Children Under 13)</h3>
          <p>This document utility is built for general audiences and does not knowingly collect personal information from children under 13 years of age.</p>
        </div>
      </div>"""
    sanity_check_text(priv_body, "privacy-policy", is_html=True)
    write_file("privacy-policy/index.html", legal_shell("privacy-policy", "", "Privacy Policy", f'Privacy Policy | {en["brand_name"]}', "Review ReduceMyPDF's browser-RAM zero-upload architecture, Google Partner Sites cookie disclosure, GDPR, CCPA/CPRA, and COPPA policy.", priv_schema, priv_body))

    # 4. /disclaimer/ (Warning Alert + Side-by-Side Scope Boundary Matrix + Non-Affiliation & India Law)
    disc_schema = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebSite", "@id": f"{BASE}/#website", "name": en["brand_name"], "url": f"{BASE}/"},
            {
                "@type": "WebPage",
                "@id": f"{BASE}/disclaimer/#webpage",
                "url": f"{BASE}/disclaimer/",
                "name": f'Disclaimer | {en["brand_name"]}',
                "isPartOf": {"@id": f"{BASE}/#website"},
                "datePublished": LAST_UPDATED_ISO,
                "dateModified": LAST_UPDATED_ISO,
                "description": "Verification responsibilities, binary-vs-decimal KB limits, non-affiliation statement, and governing law of India for ReduceMyPDF.",
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{BASE}/disclaimer/#breadcrumb",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": en["nav_home"], "item": f"{BASE}/"},
                    {"@type": "ListItem", "position": 2, "name": "Disclaimer", "item": f"{BASE}/disclaimer/"},
                ],
            },
        ],
    }
    disc_body = f"""      <div class="callout-warn">
        <span class="legal-kicker">Document Verification Notice</span>
        <h1 style="margin:0 0 6px">Disclaimer &amp; PDF Output Responsibility</h1>
        <p style="margin:0"><em>Effective Date: {LAST_UPDATED} &bull; Last updated: {LAST_UPDATED}</em><br>
        Always open and visually inspect your compressed PDF before submitting legal filings, tax returns, academic transcripts, visa applications, or signed contracts. Keep your original uncompressed source file as a backup.</p>
      </div>

      <h2>Scope &amp; Technical Boundaries</h2>
      <div class="boundary-grid">
        <div class="legal-card">
          <h3>What ReduceMyPDF Delivers</h3>
          <ul>
            <li>Standards-compliant client-side PDF compression using local Web APIs.</li>
            <li>Honest warnings whenever a pure-text vector PDF or encrypted file cannot shrink further.</li>
            <li>Interactive Page 1 before/after visual verification before saving.</li>
          </ul>
        </div>
        <div class="legal-card">
          <h3>What You Must Verify Locally</h3>
          <ul>
            <li>Check multi-page text legibility, stamps, and barcodes when using Extreme or 100 KB modes.</li>
            <li>Allow a 3% buffer if a receiving portal measures 1,000 decimal bytes per KB instead of 1,024 binary bytes.</li>
            <li>Re-verify digital signatures, as rewriting object streams invalidates prior cryptographic PDF signatures.</li>
          </ul>
        </div>
      </div>

      <h2>Non-Affiliation &amp; Governing Law</h2>
      <p>{en["brand_name"]} (<code>{BASE}/</code>) is an independent web utility developed by Akshay Pimple and is <strong>not affiliated with, endorsed by, or officially connected to Google, Apple, Microsoft, Adobe, or any government, visa, immigration, or educational authority</strong>. This disclaimer and your use of this website are governed by the <strong>laws of India</strong>.</p>"""
    sanity_check_text(disc_body, "disclaimer", is_html=True)
    write_file("disclaimer/index.html", legal_shell("disclaimer", "", "Disclaimer", f'Disclaimer | {en["brand_name"]}', "Read ReduceMyPDF's document verification notice, scope boundaries, non-affiliation statement, and governing law of India.", disc_schema, disc_body))

    # 5. /terms/ (4 Numbered Clause Cards + Liability & Governing Law of India)
    terms_schema = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebSite", "@id": f"{BASE}/#website", "name": en["brand_name"], "url": f"{BASE}/"},
            {
                "@type": "WebPage",
                "@id": f"{BASE}/terms/#webpage",
                "url": f"{BASE}/terms/",
                "name": f'Terms & Conditions | {en["brand_name"]}',
                "isPartOf": {"@id": f"{BASE}/#website"},
                "datePublished": LAST_UPDATED_ISO,
                "dateModified": LAST_UPDATED_ISO,
                "description": "Terms and Conditions for ReduceMyPDF covering free license, user file ownership, prohibited cloning, and governing law of India.",
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{BASE}/terms/#breadcrumb",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": en["nav_home"], "item": f"{BASE}/"},
                    {"@type": "ListItem", "position": 2, "name": "Terms & Conditions", "item": f"{BASE}/terms/"},
                ],
            },
        ],
    }
    terms_body = f"""      <span class="legal-kicker">Terms of Use</span>
      <h1>Terms &amp; Conditions for {en["brand_name"]}</h1>
      <p><em>Effective Date: {LAST_UPDATED} &bull; Last updated: {LAST_UPDATED}</em></p>
      <p>By accessing or compressing files on <strong>{en["brand_name"]}</strong> (<code>{BASE}/</code>), you agree to these Terms alongside our <a href="/privacy-policy/">Privacy Policy</a> and <a href="/disclaimer/">Disclaimer</a>.</p>

      <div class="clauses-grid">
        <div class="legal-card">
          <h2>1. Free License &amp; File Ownership</h2>
          <p>You may use all PDF compression tools on {en["brand_name"]} free of charge for personal, academic, and commercial work. You retain 100% ownership and intellectual property rights over every PDF processed locally in your browser.</p>
        </div>
        <div class="legal-card">
          <h2>2. Lawful Document Use</h2>
          <p>You agree not to use {en["brand_name"]} to manipulate forged identification, bypass lawful security controls, or process illegal material.</p>
        </div>
        <div class="legal-card">
          <h2>3. No Mirroring or Automated Scraping</h2>
          <p>Scraping localized pages, hotlinking assets, or repackaging our JavaScript compression engine onto unauthorized mirror domains is prohibited.</p>
        </div>
        <div class="legal-card">
          <h2>4. As-Is Warranty &amp; Liability Limit</h2>
          <p>Services are offered strictly "as is" without warranty of uninterrupted availability or portal acceptance. Akshay Pimple shall not be liable for missed filing deadlines, corrupted browser uploads, or indirect losses.</p>
        </div>
      </div>

      <h2>Governing Law &amp; Support Contact</h2>
      <p>These Terms are governed by and construed under the <strong>laws of India</strong> without regard to conflict-of-law provisions. For licensing inquiries or notices, email <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a> or use <a href="/contact/">Contact Us</a>.</p>"""
    sanity_check_text(terms_body, "terms", is_html=True)
    write_file("terms/index.html", legal_shell("terms", "", "Terms & Conditions", f'Terms & Conditions | {en["brand_name"]}', "Terms and Conditions for ReduceMyPDF covering free usage, document ownership, as-is warranty, and governing law of India.", terms_schema, terms_body))

    return ["about", "contact", "privacy-policy", "disclaimer", "terms"]


def build_root_files(split_slugs, legal_slugs, rendered_locales):
    write_file("CNAME", "reducemypdf.maharashtraboardsolutions.net\n")
    write_file("ads.txt", "google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0\n")

    robots = f"""User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Applebot-Extended
Allow: /

Sitemap: {BASE}/sitemap.xml
"""
    write_file("robots.txt", robots)

    llms = f"""# ReduceMyPDF
> Free 100% client-side browser PDF compressor to reduce PDF file size, shrink PDF files, and make PDFs smaller without losing quality. Supports Light, Balanced, Extreme, and exact target KB caps (100 KB, 200 KB, 500 KB, 1 MB, or custom KB) with classic xref and PDF 1.5+ /ObjStm support.

## Core Tools
- [Reduce My PDF]({BASE}/): Client-side PDF compressor with drag-and-drop batch upload, Light/Balanced/Extreme presets, Quick Size Chips, Pro Options (Max DPI, Grayscale, Strip Metadata, Flatten fallback), visual Page 1 preview, and pure JS ZIP export.
- [Compress PDF to 100 KB]({BASE}/compress-pdf-to-100kb/): Pre-tuned binary-search solver targeting strict 50 KB, 100 KB, and 150 KB portal upload caps.
- [Compress PDF to 200 KB]({BASE}/compress-pdf-to-200kb/): Pre-tuned solver for 200 KB, 300 KB, 500 KB, and 1 MB visa, resume, and application forms.
- [Shrink PDF for Email]({BASE}/shrink-pdf-for-email/): Balanced PDF attachment shrinker with 2 MB, 5 MB, and 10 MB chips for Gmail, Outlook, and corporate mail limits.

## Policies
- Zero server uploads: all PDF parsing, stream deflation, and image re-encoding run locally in browser RAM.
- Contact: {CONTACT_EMAIL}
- Legal pages: /about/, /contact/, /privacy-policy/, /disclaimer/, /terms/
"""
    write_file("llms.txt", llms)

    sw_js = """const CACHE_NAME = "reducemypdf-__VER__";
const PRECACHE = [
  "/",
  "/assets/css/styles.css?v=__VER__",
  "/assets/js/pdf-engine.js?v=__VER__",
  "/assets/js/pdf-ui.js?v=__VER__",
  "/manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isVersionedAsset =
    url.search.includes("v=") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".ico") ||
    url.pathname.endsWith(".webmanifest");

  if (isVersionedAsset && event.request.mode !== "navigate") {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return res;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
""".replace("__VER__", ASSET_VER)
    write_file("sw.js", sw_js)

    urls = [f"{BASE}/"]
    urls.extend(f"{BASE}/{s}/" for s in split_slugs)
    urls.extend(f"{BASE}/{s}/" for s in legal_slugs)
    for code in rendered_locales:
        if code != "en":
            urls.append(f"{BASE}/{code}/")

    url_entries = "\n".join(
        f"  <url><loc>{u}</loc><lastmod>{LAST_UPDATED_ISO}</lastmod></url>" for u in urls
    )
    sitemap = f"""<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
{url_entries}
</urlset>
"""
    write_file("sitemap.xml", sitemap)


def render_locales(en):
    """Render valid lang/*.json locales into /<code>/index.html, skipping missing files."""
    rendered = ["en"]
    for code, href, _, is_rtl in LANGUAGES:
        if code == "en":
            continue
        loc_path = os.path.join(ROOT, "lang", f"{code}.json")
        if not os.path.isfile(loc_path):
            continue
        loc_data = dict(en)
        with open(loc_path, "r", encoding="utf-8") as f:
            loaded = json.load(f)
        if isinstance(loaded, dict):
            for k, v in loaded.items():
                if isinstance(v, str) and v.strip():
                    loc_data[k] = v
        html = render_homepage_html(code, href, is_rtl, loc_data)
        sanity_check_text(html, f"{code}/index.html", is_html=True)
        write_file(f"{code}/index.html", html)
        rendered.append(code)
    return rendered


def main():
    parser = argparse.ArgumentParser(description="Build ReduceMyPDF static site.")
    parser.add_argument("--render-locales", action="store_true", help="Render completed locale homepages from lang/*.json.")
    args = parser.parse_args()

    en = load_en()
    home_html = render_homepage_html("en", "en", False, en)
    sanity_check_text(home_html, "index.html", is_html=True)
    write_file("index.html", home_html)

    split_slugs = build_split_pages(en)
    legal_slugs = build_legal_pages(en)

    rendered_locales = ["en"]
    if args.render_locales:
        rendered_locales = render_locales(en)

    build_root_files(split_slugs, legal_slugs, rendered_locales)
    print(
        f"Built /index.html, {len(split_slugs)} split tools, {len(legal_slugs)} legal pages, "
        f"{len(rendered_locales)} locale homepages, and root infra (v={ASSET_VER})."
    )


if __name__ == "__main__":
    main()
