import { CartItem, OrderRecord, Product } from '../types/store';
import { formatOrderDate, getOrderStageLabel, resolveOrderItemsWithCatalog } from './storeLogic';

export function sanitizePdfText(raw: string): string {
  if (!raw) return '';
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[×✕]/g, 'x')
    .replace(/[·•]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfLiteral(text: string): string {
  return sanitizePdfText(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function formatPdfINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rs. ${safe.toLocaleString('en-IN')}`;
}

export function getOrderPdfFilename(orderNumber: string): string {
  const clean =
    (orderNumber || 'ORDER')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'ORDER';
  return `kcross-order-${clean}.pdf`;
}

function wrapWords(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [''];
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

interface PdfPageBuilder {
  cmds: string[];
  addText: (
    x: number,
    y: number,
    text: string,
    opts?: {
      font?: 'F1' | 'F2';
      size?: number;
      color?: [number, number, number];
      align?: 'left' | 'right';
    }
  ) => void;
  addRect: (
    x: number,
    y: number,
    w: number,
    h: number,
    fillColor?: [number, number, number],
    strokeColor?: [number, number, number],
    lineWidth?: number
  ) => void;
  addLine: (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color?: [number, number, number],
    lineWidth?: number
  ) => void;
}

function estimateHelveticaWidth(text: string, size: number, bold: boolean): number {
  const clean = sanitizePdfText(text);
  let units = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if ('ilI1.,:;|!\'` '.includes(ch)) {
      units += 0.28;
    } else if ('MWmw@%&'.includes(ch)) {
      units += 0.88;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.68;
    } else if ('-_/()[]{}'.includes(ch)) {
      units += 0.36;
    } else {
      units += 0.54;
    }
  }
  return units * size * (bold ? 1.06 : 1.0);
}

function createPageBuilder(): PdfPageBuilder {
  const cmds: string[] = [];

  const fmtNum = (n: number) => n.toFixed(2);
  const fmtRgb = ([r, g, b]: [number, number, number]) =>
    `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;

  return {
    cmds,
    addText(x, y, text, opts = {}) {
      const font = opts.font ?? 'F1';
      const size = opts.size ?? 10;
      const color = opts.color ?? [28, 22, 19];
      const safe = escapePdfLiteral(text);
      let drawX = x;
      if (opts.align === 'right') {
        const estWidth = estimateHelveticaWidth(text, size, font === 'F2');
        drawX = Math.max(40, x - estWidth);
      }
      cmds.push(
        `BT /${font} ${fmtNum(size)} Tf ${fmtRgb(color)} rg 1 0 0 1 ${fmtNum(drawX)} ${fmtNum(y)} Tm (${safe}) Tj ET`
      );
    },
    addRect(x, y, w, h, fillColor, strokeColor, lineWidth = 0.75) {
      cmds.push('q');
      if (fillColor) {
        cmds.push(`${fmtRgb(fillColor)} rg`);
      }
      if (strokeColor) {
        cmds.push(`${fmtNum(lineWidth)} w ${fmtRgb(strokeColor)} RG`);
      }
      cmds.push(`${fmtNum(x)} ${fmtNum(y)} ${fmtNum(w)} ${fmtNum(h)} re`);
      if (fillColor && strokeColor) {
        cmds.push('B');
      } else if (fillColor) {
        cmds.push('f');
      } else {
        cmds.push('S');
      }
      cmds.push('Q');
    },
    addLine(x1, y1, x2, y2, color = [234, 225, 216], lineWidth = 0.75) {
      cmds.push(
        `q ${fmtNum(lineWidth)} w ${fmtRgb(color)} RG ${fmtNum(x1)} ${fmtNum(y1)} m ${fmtNum(x2)} ${fmtNum(y2)} l S Q`
      );
    },
  };
}

export function buildOrderPdfBytes(
  order: OrderRecord,
  catalog: Product[] = []
): Uint8Array {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN = 40;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const RIGHT_X = PAGE_W - MARGIN;

  const ESPRESSO: [number, number, number] = [28, 22, 19];
  const TERRACOTTA: [number, number, number] = [194, 65, 12];
  const MUTED: [number, number, number] = [110, 96, 88];
  const WARM_BG: [number, number, number] = [250, 246, 241];
  const BORDER: [number, number, number] = [223, 213, 203];
  const DARK_RULE: [number, number, number] = [68, 56, 49];
  const FOREST: [number, number, number] = [30, 70, 42];
  const WHITE: [number, number, number] = [255, 255, 255];

  const resolvedItems: CartItem[] = resolveOrderItemsWithCatalog(order.items, catalog);
  const stageLabel = getOrderStageLabel(order.status);
  const placedFormatted = formatOrderDate(order.placedAt);
  const invoiceNumber = `INV-${sanitizePdfText(order.orderNumber).toUpperCase() || 'ORDER'}`;
  const isCod = order.paymentMethod === 'COD';
  const totalUnits = resolvedItems.reduce(
    (sum, item) => sum + Math.max(1, Number(item.quantity) || 1),
    0
  );

  const pages: PdfPageBuilder[] = [];
  let page = createPageBuilder();
  pages.push(page);

  const drawInvoiceMasthead = (p: PdfPageBuilder, pageIndex: number) => {
    // Clean print-friendly top accent stripe + white commercial invoice masthead
    p.addRect(0, PAGE_H - 6, PAGE_W, 6, TERRACOTTA);

    p.addText(MARGIN, PAGE_H - 34, 'kcross india store', {
      font: 'F2',
      size: 18,
      color: ESPRESSO,
    });
    p.addText(
      MARGIN,
      PAGE_H - 49,
      'kcrossindia.store  |  Beauty, Skincare, Salon Haircare & Fragrance',
      {
        font: 'F1',
        size: 8.5,
        color: MUTED,
      }
    );
    p.addText(MARGIN, PAGE_H - 63, 'Sold By: kcross india store (Mumbai Studio Hub, India)', {
      font: 'F2',
      size: 8,
      color: ESPRESSO,
    });
    p.addText(
      MARGIN,
      PAGE_H - 76,
      'Support: kcross.net@gmail.com  |  100% Authentic Direct Sourcing',
      {
        font: 'F1',
        size: 8,
        color: MUTED,
      }
    );

    p.addText(RIGHT_X, PAGE_H - 34, 'TAX INVOICE', {
      font: 'F2',
      size: 16,
      color: TERRACOTTA,
      align: 'right',
    });
    p.addText(RIGHT_X, PAGE_H - 48, 'ORIGINAL FOR RECIPIENT', {
      font: 'F2',
      size: 7.5,
      color: MUTED,
      align: 'right',
    });
    p.addText(RIGHT_X, PAGE_H - 63, `Invoice No: ${invoiceNumber}`, {
      font: 'F2',
      size: 9.5,
      color: ESPRESSO,
      align: 'right',
    });
    p.addText(
      RIGHT_X,
      PAGE_H - 76,
      pageIndex > 1
        ? `Order #${order.orderNumber}  |  Page ${pageIndex}`
        : `Order #${order.orderNumber}  |  Date: ${placedFormatted}`,
      {
        font: 'F1',
        size: 8.5,
        color: MUTED,
        align: 'right',
      }
    );

    p.addLine(MARGIN, PAGE_H - 92, RIGHT_X, PAGE_H - 92, DARK_RULE, 1.2);
  };

  drawInvoiceMasthead(page, 1);

  let y = PAGE_H - 106;

  // Structured 2-Column Bordered Grid: Bill To / Ship To + Invoice & Payment Metadata
  const addressLines = wrapWords(
    [order.address, [order.city, order.pinCode].filter(Boolean).join(' - ')].filter(Boolean).join(', '),
    42
  );
  const deliveryEstLines = wrapWords(order.estimatedDelivery || '2-4 working days', 38);
  const midX = MARGIN + Math.floor(CONTENT_W / 2);
  const headerBandH = 20;

  let payExtraCount = 0;
  if (order.paymentRef || order.razorpayPaymentId) payExtraCount += 1;
  if (order.razorpayOrderId) payExtraCount += 1;

  const leftBodyNeeded = 38 + (order.email ? 13 : 0) + addressLines.length * 12 + 14;
  const rightBodyNeeded = 58 + payExtraCount * 12 + deliveryEstLines.length * 11.5;
  const metaBodyH = Math.max(88, leftBodyNeeded, rightBodyNeeded);
  const metaTotalH = headerBandH + metaBodyH;

  page.addRect(MARGIN, y - metaTotalH, CONTENT_W, metaTotalH, WHITE, BORDER, 0.8);
  page.addRect(MARGIN, y - headerBandH, CONTENT_W, headerBandH, WARM_BG, BORDER, 0.8);
  page.addLine(midX, y, midX, y - metaTotalH, BORDER, 0.8);

  const leftColX = MARGIN + 12;
  const rightColX = midX + 12;

  page.addText(leftColX, y - 13, 'BILL TO & SHIP TO', {
    font: 'F2',
    size: 8,
    color: TERRACOTTA,
  });
  page.addText(rightColX, y - 13, 'INVOICE & PAYMENT DETAILS', {
    font: 'F2',
    size: 8,
    color: TERRACOTTA,
  });

  const bodyTopY = y - headerBandH;
  page.addText(leftColX, bodyTopY - 16, order.customerName || 'kcross india store Customer', {
    font: 'F2',
    size: 10,
    color: ESPRESSO,
  });
  let addrY = bodyTopY - 29;
  if (order.email) {
    page.addText(leftColX, addrY, order.email, {
      font: 'F1',
      size: 8.5,
      color: MUTED,
    });
    addrY -= 13;
  }
  for (const line of addressLines) {
    page.addText(leftColX, addrY, line, {
      font: 'F1',
      size: 8.5,
      color: ESPRESSO,
    });
    addrY -= 12;
  }
  page.addText(
    leftColX,
    addrY - 2,
    `Place of Supply: ${order.city ? `${order.city}, India` : 'Pan-India'}`,
    {
      font: 'F1',
      size: 8,
      color: MUTED,
    }
  );

  page.addText(rightColX, bodyTopY - 16, `Invoice Date: ${placedFormatted}`, {
    font: 'F1',
    size: 8.5,
    color: ESPRESSO,
  });
  page.addText(rightColX, bodyTopY - 29, `Order Stage: ${stageLabel}`, {
    font: 'F1',
    size: 8.5,
    color: ESPRESSO,
  });
  page.addText(rightColX, bodyTopY - 42, `Payment Mode: ${order.paymentLabel || order.paymentMethod}`, {
    font: 'F1',
    size: 8.5,
    color: ESPRESSO,
  });
  page.addText(
    rightColX,
    bodyTopY - 55,
    `Status: ${isCod ? 'PAY ON DELIVERY (COD)' : 'PAID IN FULL'}`,
    {
      font: 'F2',
      size: 8.5,
      color: isCod ? TERRACOTTA : FOREST,
    }
  );

  let payY = bodyTopY - 68;
  if (order.paymentRef || order.razorpayPaymentId) {
    page.addText(
      rightColX,
      payY,
      `Ref: ${order.razorpayPaymentId || order.paymentRef}`,
      {
        font: 'F1',
        size: 8,
        color: MUTED,
      }
    );
    payY -= 12;
  }
  if (order.razorpayOrderId) {
    page.addText(rightColX, payY, `Gateway Order: ${order.razorpayOrderId}`, {
      font: 'F1',
      size: 8,
      color: MUTED,
    });
    payY -= 12;
  }
  for (const estLine of deliveryEstLines) {
    page.addText(rightColX, payY, estLine, {
      font: 'F1',
      size: 8,
      color: FOREST,
    });
    payY -= 11.5;
  }

  y -= metaTotalH + 20;

  // Commercial Line-Items Table Columns
  const colSnoX = MARGIN;
  const colDescX = MARGIN + 28;
  const colQtyX = MARGIN + 298;
  const colRateX = MARGIN + 344;
  const colAmtX = MARGIN + 428;

  const drawColumnDividers = (p: PdfPageBuilder, topY: number, bottomY: number, color = BORDER) => {
    p.addLine(colDescX, topY, colDescX, bottomY, color, 0.6);
    p.addLine(colQtyX, topY, colQtyX, bottomY, color, 0.6);
    p.addLine(colRateX, topY, colRateX, bottomY, color, 0.6);
    p.addLine(colAmtX, topY, colAmtX, bottomY, color, 0.6);
  };

  const drawItemsHeader = (p: PdfPageBuilder, topY: number) => {
    p.addText(MARGIN, topY + 7, 'ITEMIZED PARTICULARS', {
      font: 'F2',
      size: 8.5,
      color: TERRACOTTA,
    });
    const headerH = 22;
    p.addRect(MARGIN, topY - headerH, CONTENT_W, headerH, WARM_BG, DARK_RULE, 0.8);
    drawColumnDividers(p, topY, topY - headerH, BORDER);

    p.addText(colSnoX + 10, topY - 14, '#', {
      font: 'F2',
      size: 8,
      color: ESPRESSO,
    });
    p.addText(colDescX + 10, topY - 14, 'ITEM DESCRIPTION & VARIANT', {
      font: 'F2',
      size: 8,
      color: ESPRESSO,
    });
    p.addText(colRateX - 12, topY - 14, 'QTY', {
      font: 'F2',
      size: 8,
      color: ESPRESSO,
      align: 'right',
    });
    p.addText(colAmtX - 10, topY - 14, 'UNIT RATE', {
      font: 'F2',
      size: 8,
      color: ESPRESSO,
      align: 'right',
    });
    p.addText(RIGHT_X - 10, topY - 14, 'AMOUNT', {
      font: 'F2',
      size: 8,
      color: ESPRESSO,
      align: 'right',
    });
    return topY - headerH;
  };

  y = drawItemsHeader(page, y);

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < 80) {
      page = createPageBuilder();
      pages.push(page);
      drawInvoiceMasthead(page, pages.length);
      y = PAGE_H - 120;
      y = drawItemsHeader(page, y);
    }
  };

  for (let i = 0; i < resolvedItems.length; i += 1) {
    const item = resolvedItems[i];
    const titleLines = wrapWords(`${item.brand} - ${item.name}`, 44);
    const variantLines = wrapWords(`Variant: ${item.variantLabel || 'Standard'} (GST Incl.)`, 44);
    const rowH = Math.max(32, 12 + titleLines.length * 11.5 + variantLines.length * 10);

    ensureSpace(rowH);

    page.addRect(
      MARGIN,
      y - rowH,
      CONTENT_W,
      rowH,
      i % 2 === 1 ? WARM_BG : WHITE,
      BORDER,
      0.6
    );
    drawColumnDividers(page, y, y - rowH, BORDER);

    page.addText(colSnoX + 10, y - 14, String(i + 1), {
      font: 'F1',
      size: 8.5,
      color: MUTED,
    });

    let lineY = y - 13.5;
    for (const tLine of titleLines) {
      page.addText(colDescX + 10, lineY, tLine, {
        font: 'F2',
        size: 9,
        color: ESPRESSO,
      });
      lineY -= 11.5;
    }
    for (const vLine of variantLines) {
      page.addText(colDescX + 10, lineY, vLine, {
        font: 'F1',
        size: 8,
        color: MUTED,
      });
      lineY -= 10;
    }

    const qty = Math.max(1, Number(item.quantity) || 1);
    const unitPrice = Number(item.price) || 0;
    const lineTotal = unitPrice * qty;

    page.addText(colRateX - 12, y - 15, String(qty), {
      font: 'F2',
      size: 9,
      color: ESPRESSO,
      align: 'right',
    });
    page.addText(
      colAmtX - 10,
      y - 15,
      unitPrice > 0 ? formatPdfINR(unitPrice) : '-',
      {
        font: 'F1',
        size: 8.5,
        color: MUTED,
        align: 'right',
      }
    );
    page.addText(
      RIGHT_X - 10,
      y - 15,
      lineTotal > 0 ? formatPdfINR(lineTotal) : 'Included',
      {
        font: 'F2',
        size: 9,
        color: ESPRESSO,
        align: 'right',
      }
    );

    y -= rowH;
  }

  // Split Lower Summary: Declaration & Tax Note (Left) + Invoice Totals Box (Right)
  const summaryH = order.couponDiscount > 0 ? 116 : 98;
  if (y - summaryH - 42 < 60) {
    page = createPageBuilder();
    pages.push(page);
    drawInvoiceMasthead(page, pages.length);
    y = PAGE_H - 122;
  }

  y -= 16;
  const totalsW = 248;
  const totalsX = RIGHT_X - totalsW;
  const notesW = totalsX - MARGIN - 12;

  // Left Box: Declaration & GST Note
  page.addRect(MARGIN, y - summaryH, notesW, summaryH, WHITE, BORDER, 0.8);
  page.addRect(MARGIN, y - 20, notesW, 20, WARM_BG, BORDER, 0.8);
  page.addText(MARGIN + 10, y - 13, 'DECLARATION & TAX SUMMARY', {
    font: 'F2',
    size: 8,
    color: TERRACOTTA,
  });
  page.addText(
    MARGIN + 10,
    y - 36,
    `Total Quantity: ${totalUnits} unit(s) across ${resolvedItems.length} item(s)`,
    {
      font: 'F2',
      size: 8.5,
      color: ESPRESSO,
    }
  );
  page.addText(MARGIN + 10, y - 51, 'Tax Note: All prices inclusive of applicable GST.', {
    font: 'F1',
    size: 8,
    color: MUTED,
  });
  page.addText(MARGIN + 10, y - 65, 'Authenticity: 100% Authentic Direct Brand Sourcing.', {
    font: 'F1',
    size: 8,
    color: MUTED,
  });
  page.addText(MARGIN + 10, y - summaryH + 14, 'Authorized Signatory: kcross india store', {
    font: 'F2',
    size: 8,
    color: ESPRESSO,
  });

  // Right Box: Invoice Financial Totals
  page.addRect(totalsX, y - summaryH, totalsW, summaryH, WHITE, DARK_RULE, 0.9);

  let sy = y - 19;
  page.addText(totalsX + 12, sy, 'Taxable / Item Subtotal', {
    font: 'F1',
    size: 9,
    color: MUTED,
  });
  page.addText(RIGHT_X - 12, sy, formatPdfINR(order.subtotal), {
    font: 'F1',
    size: 9,
    color: ESPRESSO,
    align: 'right',
  });
  sy -= 17;

  if (order.couponDiscount > 0) {
    page.addText(
      totalsX + 12,
      sy,
      order.couponCode ? `Discount (${order.couponCode})` : 'Promo Discount',
      {
        font: 'F1',
        size: 9,
        color: FOREST,
      }
    );
    page.addText(RIGHT_X - 12, sy, `- ${formatPdfINR(order.couponDiscount)}`, {
      font: 'F2',
      size: 9,
      color: FOREST,
      align: 'right',
    });
    sy -= 17;
  }

  page.addText(totalsX + 12, sy, 'Shipping & Handling', {
    font: 'F1',
    size: 9,
    color: MUTED,
  });
  page.addText(
    RIGHT_X - 12,
    sy,
    order.shippingFee === 0 ? 'FREE' : formatPdfINR(order.shippingFee),
    {
      font: 'F2',
      size: 9,
      color: order.shippingFee === 0 ? FOREST : ESPRESSO,
      align: 'right',
    }
  );

  const totalBandH = 30;
  page.addRect(totalsX, y - summaryH, totalsW, totalBandH, WARM_BG, DARK_RULE, 0.9);
  const totalTextY = y - summaryH + 11;
  page.addText(
    totalsX + 12,
    totalTextY,
    isCod ? 'PAYABLE ON DELIVERY' : 'INVOICE TOTAL',
    {
      font: 'F2',
      size: 10,
      color: ESPRESSO,
    }
  );
  page.addText(RIGHT_X - 12, totalTextY, formatPdfINR(order.total), {
    font: 'F2',
    size: 11.5,
    color: TERRACOTTA,
    align: 'right',
  });

  // Draw clean invoice footer on all pages
  pages.forEach((p, idx) => {
    p.addLine(MARGIN, 50, RIGHT_X, 50, BORDER, 0.7);
    p.addText(
      MARGIN,
      35,
      'kcross india store (kcrossindia.store) - Computer-generated Tax Invoice. No physical signature required.',
      {
        font: 'F1',
        size: 8,
        color: MUTED,
      }
    );
    p.addText(RIGHT_X, 35, `Page ${idx + 1} of ${pages.length}`, {
      font: 'F2',
      size: 8,
      color: ESPRESSO,
      align: 'right',
    });
  });

  // Assemble valid PDF 1.4 structure with byte-accurate xref table
  // Object 1: Catalog
  // Object 2: Pages
  // Object 3: Font Helvetica (/F1)
  // Object 4: Font Helvetica-Bold (/F2)
  // For each page i: Page obj (5 + i*2), Content stream obj (6 + i*2)
  const objects: Array<{ id: number; body: string }> = [];
  const pageObjIds = pages.map((_, idx) => 5 + idx * 2);

  objects.push({
    id: 1,
    body: '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
  });
  objects.push({
    id: 2,
    body: `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  });
  objects.push({
    id: 3,
    body: '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  });
  objects.push({
    id: 4,
    body: '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  });

  pages.forEach((p, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = pageId + 1;
    const stream = p.cmds.join('\n') + '\n';
    objects.push({
      id: pageId,
      body: `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    });
    objects.push({
      id: contentId,
      body: `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`,
    });
  });

  const encoder = new TextEncoder();
  const headerBytes = new Uint8Array([
    ...encoder.encode('%PDF-1.4\n'),
    0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
  ]);

  const chunks: Uint8Array[] = [headerBytes];
  const offsets: number[] = [0]; // obj 0 free entry
  let currentOffset = headerBytes.length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const bytes = encoder.encode(obj.body);
    chunks.push(bytes);
    currentOffset += bytes.length;
  }

  const xrefOffset = currentOffset;
  const totalObjs = objects.length + 1;
  let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const tailBytes = encoder.encode(xref + trailer);
  chunks.push(tailBytes);

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const pdfBytes = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    pdfBytes.set(chunk, cursor);
    cursor += chunk.length;
  }
  return pdfBytes;
}

export function triggerOrderPdfDownload(
  order: OrderRecord,
  catalog: Product[] = []
): string {
  const bytes = buildOrderPdfBytes(order, catalog);
  const blobBuffer = new Uint8Array(bytes.byteLength);
  blobBuffer.set(bytes);
  const blob = new Blob([blobBuffer], { type: 'application/pdf' });
  const filename = getOrderPdfFilename(order.orderNumber);
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);

  return filename;
}
