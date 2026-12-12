import { Router } from 'express';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';

const router = Router();

// Exports are reserved for admins and contributors (see presentation, slide 4).
router.use(requireAuth, requireRole('admin', 'contributeur'));

const pad = (n) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function sendCsv(res, base, headers, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const body = '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(';')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${base}-${today()}.csv"`);
  res.send(body);
}

async function sendXlsx(res, base, title, headers, rows) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GéoRêserve';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(title.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = headers.map((header) => ({
    header,
    key: header,
    width: Math.max(14, Math.min(40, header.length + 6)),
  }));

  const head = sheet.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F6B45' } };
  head.alignment = { vertical: 'middle' };
  head.height = 20;

  rows.forEach((row) => sheet.addRow(row));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  sheet.eachRow((row, index) => {
    if (index > 1) row.alignment = { vertical: 'top', wrapText: true };
  });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${base}-${today()}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}

function sendPdf(res, base, title, headers, rows) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${base}-${today()}.pdf"`);

  const doc = new PDFDocument({
    size: 'A4',
    layout: headers.length > 7 ? 'landscape' : 'portrait',
    margin: 36,
  });
  doc.pipe(res);

  doc.fontSize(16).fillColor('#123524').text(`GéoRêserve — ${title}`);
  doc.moveDown(0.3).fontSize(9).fillColor('#666666')
    .text(`Export du ${new Date().toLocaleDateString('fr-FR')} · ${rows.length} ligne(s)`);
  doc.moveDown(0.8);

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const colW = (right - left) / headers.length;
  const bottom = doc.page.height - doc.page.margins.bottom;
  let y = doc.y;

  const drawHeader = () => {
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#123524');
    headers.forEach((h, i) => doc.text(h, left + i * colW, y, { width: colW - 6 }));
    y += 15;
    doc.moveTo(left, y - 3).lineTo(right, y - 3).strokeColor('#d0ddd5').stroke();
    doc.font('Helvetica').fillColor('#1c2b24');
  };

  drawHeader();

  rows.forEach((row) => {
    const texts = row.map((c) => String(c ?? '—'));
    const height = Math.max(
      ...texts.map((t) => doc.heightOfString(t, { width: colW - 6 }))
    ) + 6;

    if (y + height > bottom) {
      doc.addPage();
      y = doc.page.margins.top;
      drawHeader();
    }

    texts.forEach((t, i) => doc.fontSize(8).text(t, left + i * colW, y, { width: colW - 6 }));
    y += height;
  });

  doc.end();
}

function respond(req, res, base, title, headers, rows, next) {
  const format = req.query.format || 'xlsx';
  const fail = (err) => {
    if (res.headersSent) return res.end();
    next ? next(err) : res.status(500).json({ error: 'Export impossible' });
  };

  if (format === 'pdf') {
    try {
      sendPdf(res, base, title, headers, rows);
    } catch (err) {
      fail(err);
    }
    return;
  }
  if (format === 'csv') {
    sendCsv(res, base, headers, rows);
    return;
  }
  sendXlsx(res, base, title, headers, rows).catch(fail);
}

router.get('/animals', (req, res, next) => {
  const { q, category, zoneId } = req.query;
  const where = [];
  const params = [];
  if (q) {
    where.push('(a.species LIKE ? OR a.common_name LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  if (category) { where.push('a.category = ?'); params.push(category); }
  if (zoneId) { where.push('a.zone_id = ?'); params.push(Number(zoneId)); }

  const rows = db.prepare(
    `SELECT a.species, a.common_name, a.category, a.is_public,
            z.name AS zone_name, r.name AS reserve_name, a.created_at
     FROM animals a
     LEFT JOIN zones z ON z.id = a.zone_id
     LEFT JOIN reserves r ON r.id = z.reserve_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.species`
  ).all(...params);

  respond(req, res, 'animaux', 'Animaux',
    ['Espèce', 'Nom commun', 'Catégorie', 'Zone', 'Réserve', 'Public', 'Créé le'],
    rows.map((r) => [r.species, r.common_name, r.category, r.zone_name, r.reserve_name, r.is_public ? 'Oui' : 'Non', r.created_at]),
    next
  );
});

router.get('/plants', (req, res, next) => {
  const { q, zoneId } = req.query;
  const where = [];
  const params = [];
  if (q) {
    where.push('(p.scientific_name LIKE ? OR p.common_name LIKE ? OR p.family LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (zoneId) { where.push('p.zone_id = ?'); params.push(Number(zoneId)); }

  const rows = db.prepare(
    `SELECT p.scientific_name, p.common_name, p.family, p.soil_type, p.flowering_period,
            p.is_public, z.name AS zone_name, r.name AS reserve_name, p.created_at
     FROM plants p
     LEFT JOIN zones z ON z.id = p.zone_id
     LEFT JOIN reserves r ON r.id = z.reserve_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY p.scientific_name`
  ).all(...params);

  respond(req, res, 'plantes', 'Flore',
    ['Nom scientifique', 'Nom commun', 'Famille', 'Sol', 'Floraison', 'Zone', 'Réserve', 'Public', 'Créé le'],
    rows.map((r) => [r.scientific_name, r.common_name, r.family, r.soil_type, r.flowering_period, r.zone_name, r.reserve_name, r.is_public ? 'Oui' : 'Non', r.created_at]),
    next
  );
});

const STATUS_FR = { pending: 'En attente', validated: 'Validée', rejected: 'Rejetée' };

router.get('/observations', (req, res, next) => {
  const { status } = req.query;
  const where = [];
  const params = [];
  if (status) { where.push('o.status = ?'); params.push(status); }

  // Visibility mirrors the list endpoint for the exporter's role.
  if (req.user.role === 'contributeur') {
    where.push('(o.status = \'validated\' OR o.created_by = ?)');
    params.push(req.user.id);
  }

  const rows = db.prepare(
    `SELECT COALESCE(a.species, p.scientific_name) AS subject,
            CASE WHEN o.animal_id IS NOT NULL THEN 'Animal' ELSE 'Plante' END AS kind,
            o.note, o.observed_at, o.latitude, o.longitude, o.status,
            (u.first_name || ' ' || u.last_name) AS author
     FROM observations o
     LEFT JOIN animals a ON a.id = o.animal_id
     LEFT JOIN plants p ON p.id = o.plant_id
     LEFT JOIN users u ON u.id = o.created_by
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY o.observed_at DESC`
  ).all(...params);

  respond(req, res, 'observations', 'Observations',
    ['Sujet', 'Type', 'Note', 'Date', 'Latitude', 'Longitude', 'Statut', 'Auteur'],
    rows.map((r) => [r.subject, r.kind, r.note, r.observed_at, r.latitude, r.longitude, STATUS_FR[r.status] || r.status, r.author]),
    next
  );
});

router.get('/documents', (req, res, next) => {
  const rows = db.prepare(
    `SELECT d.title, c.name AS category, d.original_name, d.mime, d.size,
            (SELECT group_concat(t.name, ', ')
             FROM document_tags dt JOIN tags t ON t.id = dt.tag_id
             WHERE dt.document_id = d.id) AS tags,
            (u.first_name || ' ' || u.last_name) AS author, d.created_at
     FROM documents d
     LEFT JOIN document_categories c ON c.id = d.category_id
     LEFT JOIN users u ON u.id = d.uploaded_by
     ORDER BY d.created_at DESC`
  ).all();

  respond(req, res, 'documents', 'Bibliothèque',
    ['Titre', 'Catégorie', 'Tags', 'Fichier', 'Type', 'Taille (Ko)', 'Ajouté par', 'Ajouté le'],
    rows.map((r) => [r.title, r.category, r.tags, r.original_name, r.mime, Math.round(r.size / 1024), r.author, r.created_at]),
    next
  );
});

export default router;
