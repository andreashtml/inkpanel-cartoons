/* ==========================================================================
   InkPanel PDF & Image Engine (js/pdf-engine.js)
   Handles PDF.js loading, high-DPI canvas rendering, cover extraction,
   and JPEG optimization for web publishing.
   ========================================================================== */

(function (global) {
  const PDFJS_WORKER =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  function ensurePdfJs() {
    if (!global.pdfjsLib) {
      throw new Error(
        'PDF.js failed to load. Please check your internet connection and reload the page.'
      );
    }
    if (!global.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      global.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    }
    return global.pdfjsLib;
  }

  async function loadPdfDocument(source) {
    const pdfjs = ensurePdfJs();
    if (source instanceof Blob) {
      const arrayBuffer = await source.arrayBuffer();
      return pdfjs.getDocument({ data: arrayBuffer }).promise;
    }
    if (typeof source === 'string') {
      return pdfjs.getDocument(source).promise;
    }
    throw new Error('Unsupported PDF source');
  }

  async function renderPdfPageToCanvas(pdfDoc, pageNum, maxWidth = 2048) {
    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const desiredWidth = Math.min(maxWidth, Math.max(baseViewport.width, 1280));
    const scale = (desiredWidth / baseViewport.width) * dpr;
    const clampedScale = Math.min(scale, 2.5);

    const viewport = page.getViewport({ scale: clampedScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    return {
      canvas,
      width: baseViewport.width,
      height: baseViewport.height
    };
  }

  async function renderPdfPageToDataUrl(
    pdfDoc,
    pageNum,
    maxWidth = 1920,
    quality = 0.88
  ) {
    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(maxWidth / baseViewport.width, 2.0);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/jpeg', quality);
  }

  async function inspectPdfBlob(blob) {
    const pdfDoc = await loadPdfDocument(blob);
    const pageCount = pdfDoc.numPages;
    const coverDataUrl = await renderPdfPageToDataUrl(pdfDoc, 1, 960, 0.84);
    const firstPage = await pdfDoc.getPage(1);
    const vp = firstPage.getViewport({ scale: 1 });
    const aspectRatio = `${Math.round(vp.width)}/${Math.round(vp.height)}`;
    return { pdfDoc, pageCount, coverDataUrl, aspectRatio };
  }

  function resizeImageBlobToDataUrl(blob, maxWidth = 1920, quality = 0.88) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.round(img.width * ratio);
          const h = Math.round(img.height * ratio);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  function slugify(text) {
    return (text || 'cartoon')
      .toLowerCase()
      .replace(/\.pdf$/i, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'cartoon';
  }

  function prettyTitleFromFilename(name) {
    return (name || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  global.PdfEngine = {
    loadPdfDocument,
    renderPdfPageToCanvas,
    renderPdfPageToDataUrl,
    inspectPdfBlob,
    resizeImageBlobToDataUrl,
    slugify,
    prettyTitleFromFilename
  };
})(window);
