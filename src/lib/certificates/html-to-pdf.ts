// html2canvas and jsPDF are loaded dynamically inside htmlStringToPdfBlob()
// so the main initial bundle does not download ~700 KB of PDF dependencies upfront.

/**
 * html2canvas cannot parse CSS Color Level 4 functions (color-mix(), color(),
 * oklch(), ...). Certificate templates use them, so every such value is resolved
 * to a plain rgb()/rgba() string before the document is rasterised.
 */
const MODERN_COLOR_FUNCTIONS = [
  "color-mix",
  "color",
  "oklch",
  "oklab",
  "lch",
  "lab",
  "hwb",
];

const PRINT_STYLE_MARKER = "data-certificate-print";
const PRINT_FIT_CLASS = "certificate-print-fit";

const A4_WIDTH_PX = (210 / 25.4) * 96;
const A4_HEIGHT_PX = (297 / 25.4) * 96;
const PRINT_MARGIN_MM = 8;
const PRINT_MARGIN_PX = (PRINT_MARGIN_MM / 25.4) * 96;
// Printers round fractional page sizes, which can spill a full-height sheet
// onto a second page, so the fitted content stays just inside the edge.
const PRINT_FIT_SAFETY = 0.99;

/**
 * Certificate templates are screen-first: they sit on a page gradient with outer
 * margins and a drop shadow. These rules trim that away so a printed sheet holds
 * the certificate alone, with its brand colours preserved.
 *
 * Only margins are reset here — padding and widths are left untouched so the
 * layout measured on screen matches what the printer lays out.
 */
const PRINT_STYLES = `<style ${PRINT_STYLE_MARKER}="true">
@page { size: A4 portrait; margin: ${PRINT_MARGIN_MM}mm; }
@media print {
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .page {
    margin: 0 auto !important;
  }
  .sheet {
    box-shadow: none !important;
    break-inside: avoid;
  }
}
</style>`;

/** Adds print rules so the browser prints only the certificate sheet. */
export function withCertificatePrintStyles(html: string) {
  if (html.includes(`${PRINT_STYLE_MARKER}="true"`)) return html;
  const headClose = html.indexOf("</head>");
  if (headClose === -1) return `${html}${PRINT_STYLES}`;
  return `${html.slice(0, headClose)}${PRINT_STYLES}${html.slice(headClose)}`;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDocumentAssets(doc: Document) {
  const fontsReady = doc.fonts?.ready?.catch(() => undefined) ?? Promise.resolve();

  const images = Array.from(doc.images ?? []);
  await Promise.all([
    fontsReady,
    ...images.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          }),
    ),
  ]);

  // Allow linked stylesheets / webfonts a short settle window.
  await wait(250);
}

const FONT_LOAD_TIMEOUT_MS = 6000;
const injectedFontSources = new Set<string>();

function isIdentifierChar(char: string | undefined) {
  return char != null && /[A-Za-z0-9_-]/.test(char);
}

/** Collect balanced `@rule { ... }` blocks from a stylesheet body. */
function extractAtRuleBlocks(css: string, rule: string): string[] {
  const blocks: string[] = [];
  let from = 0;

  for (;;) {
    const start = css.indexOf(rule, from);
    if (start === -1) break;

    const open = css.indexOf("{", start);
    if (open === -1) break;

    let depth = 0;
    let end = -1;
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end === -1) break;

    blocks.push(css.slice(start, end + 1));
    from = end + 1;
  }

  return blocks;
}

/**
 * html2canvas measures text inside its own clone but paints through a canvas in
 * the host document. When a webfont is missing there, the painted glyphs are
 * wider than the measured boxes and words collapse into each other, so the
 * certificate fonts are mirrored into the host document first.
 */
function mirrorFontSources(doc: Document) {
  const head = document.head;

  doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]').forEach(
    (link) => {
      const href = link.href;
      if (!href || injectedFontSources.has(href)) return;
      injectedFontSources.add(href);

      const clone = document.createElement("link");
      clone.rel = "stylesheet";
      clone.href = href;
      clone.dataset.certificateFont = "true";
      head.appendChild(clone);
    },
  );

  const faces = Array.from(doc.querySelectorAll("style")).flatMap((style) =>
    extractAtRuleBlocks(style.textContent ?? "", "@font-face"),
  );
  const css = faces.filter((face) => !injectedFontSources.has(face)).join("\n");
  if (!css) return;

  faces.forEach((face) => injectedFontSources.add(face));
  const styleEl = document.createElement("style");
  styleEl.dataset.certificateFont = "true";
  styleEl.textContent = css;
  head.appendChild(styleEl);
}

function collectFontUsage(doc: Document) {
  const view = doc.defaultView;
  const shorthands = new Set<string>();
  const webFamilies = new Set<string>();

  if (view) {
    doc.querySelectorAll("*").forEach((el) => {
      const styles = view.getComputedStyle(el);
      if (!styles.fontFamily) return;
      shorthands.add(
        `${styles.fontStyle} ${styles.fontWeight} ${styles.fontSize} ${styles.fontFamily}`,
      );
    });
  }

  doc.fonts?.forEach((face) => {
    const family = face.family?.replace(/^["']|["']$/g, "");
    if (family) webFamilies.add(family);
  });

  return { shorthands: [...shorthands], webFamilies: [...webFamilies] };
}

/** Returns webfont families that could not be loaded into the host document. */
async function syncFontsWithHostDocument(doc: Document): Promise<string[]> {
  mirrorFontSources(doc);

  const { shorthands, webFamilies } = collectFontUsage(doc);
  const loads = shorthands.map((shorthand) => {
    try {
      return document.fonts.load(shorthand).catch(() => undefined);
    } catch {
      return Promise.resolve(undefined);
    }
  });

  await Promise.race([
    Promise.all([...loads, document.fonts.ready]),
    wait(FONT_LOAD_TIMEOUT_MS),
  ]);

  return webFamilies.filter((family) => {
    try {
      return !document.fonts.check(`16px "${family}"`);
    } catch {
      return false;
    }
  });
}

/**
 * Drop families the host document could not load so measuring and painting fall
 * back to the same typeface instead of drifting apart.
 */
function stripFontFamilies(html: string, families: string[]) {
  return families.reduce((output, family) => {
    const escaped = family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return output.replace(
      new RegExp(`["']?${escaped}["']?\\s*,\\s*`, "gi"),
      "",
    );
  }, html);
}

/** Collect balanced `name(...)` expressions, skipping partial name matches. */
function extractFunctionCalls(source: string, name: string): string[] {
  const calls = new Set<string>();
  const needle = `${name}(`;
  let from = 0;

  for (;;) {
    const start = source.indexOf(needle, from);
    if (start === -1) break;
    from = start + needle.length;

    if (isIdentifierChar(source[start - 1])) continue;

    let depth = 0;
    for (let i = start + name.length; i < source.length; i += 1) {
      const char = source[i];
      if (char === "(") depth += 1;
      else if (char === ")") {
        depth -= 1;
        if (depth === 0) {
          calls.add(source.slice(start, i + 1));
          from = i + 1;
          break;
        }
      }
    }
  }

  return [...calls];
}

function toChannel(token: string) {
  const value = token.endsWith("%")
    ? Number.parseFloat(token) / 100
    : Number.parseFloat(token);
  if (!Number.isFinite(value)) return null;
  return Math.round(Math.min(Math.max(value, 0), 1) * 255);
}

/** Chrome resolves color-mix() to `color(srgb r g b / a)`, which is parsed here. */
function parseSrgbColorFunction(value: string): string | null {
  const match = /^color\(\s*(srgb|srgb-linear|display-p3)\s+([^)]+)\)$/i.exec(
    value.trim(),
  );
  if (!match) return null;

  const [channels, alphaToken] = match[2].split("/").map((part) => part.trim());
  const rgb = channels.split(/\s+/).map(toChannel);
  if (rgb.length < 3 || rgb.some((channel) => channel == null)) return null;

  const alpha = alphaToken == null ? 1 : Number.parseFloat(alphaToken) || 0;
  const [r, g, b] = rgb as number[];
  return alpha >= 1
    ? `rgb(${r}, ${g}, ${b})`
    : `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})`;
}

/** Paint the colour on a 1x1 canvas so any supported syntax becomes rgb/rgba. */
function rasteriseColor(
  ctx: CanvasRenderingContext2D,
  color: string,
): string | null {
  const sentinel = "#010203";
  ctx.fillStyle = sentinel;
  try {
    ctx.fillStyle = color;
  } catch {
    return null;
  }
  if (ctx.fillStyle === sentinel && color.trim().toLowerCase() !== sentinel) {
    return null;
  }

  ctx.clearRect(0, 0, 1, 1);
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  const alpha = a / 255;
  return alpha >= 1
    ? `rgb(${r}, ${g}, ${b})`
    : `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})`;
}

/**
 * Replace modern colour functions in the raw HTML with rgb()/rgba() equivalents.
 * Values are resolved inside the live document so CSS variables and pseudo
 * element rules keep their intended colours.
 */
function resolveModernColors(html: string, doc: Document): string {
  const view = doc.defaultView;
  if (!view) return html;

  const probe = doc.createElement("span");
  probe.style.display = "none";
  doc.body.appendChild(probe);

  const canvas = doc.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  try {
    if (!ctx) return html;

    let output = html;
    for (const name of MODERN_COLOR_FUNCTIONS) {
      for (const expression of extractFunctionCalls(output, name)) {
        probe.style.color = "";
        probe.style.color = expression;
        const computed = view.getComputedStyle(probe).color;
        const resolved =
          parseSrgbColorFunction(computed) ??
          rasteriseColor(ctx, computed) ??
          rasteriseColor(ctx, expression);
        if (resolved) {
          output = output.split(expression).join(resolved);
        }
      }
    }
    return output;
  } finally {
    probe.remove();
  }
}

/**
 * html2canvas finds the baseline of a font with a tiny inline image it adds to
 * the host page. The app's base styles turn images into blocks, which breaks
 * that measurement and paints every text too low.
 */
function allowBaselineMeasuring() {
  const style = document.createElement("style");
  style.textContent =
    'body > div > img[src^="data:image/gif;base64,"] { display: inline !important; }';
  document.head.appendChild(style);
  return () => style.remove();
}

function createOffscreenFrame(width: number, height: number) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.left = "-12000px";
  iframe.style.top = "0";
  iframe.style.width = `${width}px`;
  iframe.style.height = `${height}px`;
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  document.body.appendChild(iframe);
  return iframe;
}

/**
 * Print a certificate on a single Letter page.
 *
 * The certificate is laid out in an offscreen frame of a fixed width so output
 * never depends on the preview panel size, measured, then scaled down with
 * `zoom` — which shrinks the layout box itself, unlike `transform`, so the
 * content cannot overflow onto a second page.
 */
export async function printCertificateHtml(html: string): Promise<void> {
  const iframe = createOffscreenFrame(1040, 1600);
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    iframe.remove();
  };

  try {
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      throw new Error("Could not prepare certificate for printing.");
    }

    doc.open();
    doc.write(withCertificatePrintStyles(html));
    doc.close();
    await waitForDocumentAssets(doc);

    const target = doc.querySelector<HTMLElement>(".page") ?? doc.body;
    const rect = target.getBoundingClientRect();
    const naturalWidth = Math.max(rect.width, target.scrollWidth, 1);
    const naturalHeight = Math.max(rect.height, target.scrollHeight, 1);
    const availableWidth = A4_WIDTH_PX - PRINT_MARGIN_PX * 2;
    const availableHeight = A4_HEIGHT_PX - PRINT_MARGIN_PX * 2;
    const scale =
      Math.min(
        availableWidth / naturalWidth,
        availableHeight / naturalHeight,
        1,
      ) * PRINT_FIT_SAFETY;

    target.classList.add(PRINT_FIT_CLASS);
    const fitStyle = doc.createElement("style");
    fitStyle.textContent = `@media print {
  .${PRINT_FIT_CLASS} {
    width: ${naturalWidth}px !important;
    max-width: none !important;
    margin: 0 auto !important;
    transform: scale(${scale});
    transform-origin: top center;
  }
}`;
    doc.head.appendChild(fitStyle);

    win.addEventListener("afterprint", dispose, { once: true });
    // Fallback for browsers that never fire afterprint on a hidden frame.
    window.setTimeout(dispose, 60_000);

    win.focus();
    win.print();
  } catch (e) {
    dispose();
    throw e;
  }
}

/**
 * Render an HTML document string to a single-page PDF blob (A4).
 * Used when certificates are stored as HTML but users expect a .pdf download.
 */
export async function htmlStringToPdfBlob(html: string): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);
  const iframe = createOffscreenFrame(1100, 1550);
  const stopMeasuring = allowBaselineMeasuring();

  try {
    let doc = iframe.contentDocument;
    if (!doc) throw new Error("Could not prepare certificate for PDF.");

    doc.open();
    doc.write(html);
    doc.close();
    await waitForDocumentAssets(doc);

    const missingFamilies = await syncFontsWithHostDocument(doc);
    const printableHtml = stripFontFamilies(
      resolveModernColors(html, doc),
      missingFamilies,
    );

    if (printableHtml !== html) {
      doc = iframe.contentDocument;
      if (!doc) throw new Error("Could not prepare certificate for PDF.");
      doc.open();
      doc.write(printableHtml);
      doc.close();
      await waitForDocumentAssets(doc);
    }

    // The page around the certificate is for the screen, so only the
    // certificate itself goes on the A4 sheet.
    const sheet = doc.querySelector<HTMLElement>(".sheet");
    if (sheet) {
      sheet.style.boxShadow = "none";
      sheet.style.borderRadius = "0";
    }
    const target = sheet ?? doc.body;
    const canvas = await html2canvas(target, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: "#ffffff",
      logging: false,
      windowWidth: Math.max(target.scrollWidth, 1100),
      windowHeight: Math.max(target.scrollHeight, 800),
    });

    const orientation =
      canvas.width >= canvas.height ? "landscape" : "portrait";
    const pdf = new jsPDF({
      orientation,
      unit: "pt",
      format: "a4",
      compress: true,
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 18;
    const maxW = pageWidth - margin * 2;
    const maxH = pageHeight - margin * 2;
    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const w = canvas.width * ratio;
    const h = canvas.height * ratio;
    const x = (pageWidth - w) / 2;
    const y = (pageHeight - h) / 2;

    const imgData = canvas.toDataURL("image/jpeg", 0.95);
    pdf.addImage(imgData, "JPEG", x, y, w, h);
    return pdf.output("blob");
  } finally {
    stopMeasuring();
    iframe.remove();
  }
}

/** "Certificate - ISO 17025 Awareness - Asha Rao.pdf" */
export function certificatePdfFileName(
  title: string,
  learnerName?: string | null,
) {
  const name = [title.replace(/\s+[—–-]\s+/g, " - "), learnerName]
    .filter(Boolean)
    .join(" - ")
    // Not allowed in file names on Windows or macOS.
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${name || "certificate"}.pdf`;
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Delay revocation so Safari/Firefox finish initiating the download.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}
