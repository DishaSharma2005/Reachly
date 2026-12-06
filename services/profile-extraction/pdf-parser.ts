import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

/**
 * Extracts plain text from PDF bytes using pdfjs-dist (legacy Node-compatible build),
 * reconstructing visual lines by sorting items top-to-bottom (Y) and left-to-right (X).
 */
export async function extractTextFromPdfBytes(
  bytes: Uint8Array
): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

  const pdfjsRoot = path.join(process.cwd(), "node_modules", "pdfjs-dist");
  const workerFile = path.join(pdfjsRoot, "legacy", "build", "pdf.worker.mjs");
  const cmapsDir = path.join(pdfjsRoot, "cmaps");
  const standardFontsDir = path.join(pdfjsRoot, "standard_fonts");

  if (existsSync(workerFile)) {
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerFile).href;
  }

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
    ...(existsSync(cmapsDir)
      ? {
          cMapUrl: `${pathToFileURL(cmapsDir).href}/`,
          cMapPacked: true,
        }
      : {}),
    ...(existsSync(standardFontsDir)
      ? {
          standardFontDataUrl: `${pathToFileURL(standardFontsDir).href}/`,
        }
      : {}),
  });

  const pdfDocument = await loadingTask.promise;
  try {
    const pagesText: string[] = [];

    for (let pageNum = 1; pageNum <= pdfDocument.numPages; pageNum++) {
      const page = await pdfDocument.getPage(pageNum);
      const textContent = await page.getTextContent();

      const items: PositionedTextItem[] = [];
      for (const raw of textContent.items) {
        if (!("str" in raw)) continue;
        const item = raw as {
          str: string;
          transform?: number[];
          width?: number;
        };
        if (!item.str) continue;
        const x = item.transform?.[4] ?? 0;
        const y = item.transform?.[5] ?? 0;
        items.push({
          str: item.str,
          x,
          y,
          width: item.width ?? 0,
        });
      }

      // Group items into visual lines by Y coordinate (within ~4pt tolerance)
      items.sort((a, b) => b.y - a.y || a.x - b.x);

      const rows: PositionedTextItem[][] = [];
      for (const item of items) {
        const lastRow = rows[rows.length - 1];
        if (lastRow && Math.abs(lastRow[0].y - item.y) <= 4) {
          lastRow.push(item);
        } else {
          rows.push([item]);
        }
      }

      const lines = rows
        .map((row) => {
          row.sort((a, b) => a.x - b.x);
          let line = "";
          let prevEnd = 0;

          for (const item of row) {
            const text = item.str;
            if (!line) {
              line = text;
            } else {
              const gap = item.x - prevEnd;
              if (gap > 28) {
                // Wide horizontal gap (e.g. 2-column skills or right-aligned dates)
                line += ` | ${text}`;
              } else if (gap > 1.5 && !line.endsWith(" ") && !text.startsWith(" ")) {
                line += ` ${text}`;
              } else {
                line += text;
              }
            }
            prevEnd = item.x + item.width;
          }

          return line.trim();
        })
        .filter(Boolean);

      pagesText.push(lines.join("\n"));
    }

    return pagesText.join("\n").trim();
  } finally {
    await loadingTask.destroy();
  }
}
