import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.resolve(__dirname, '..', 'uploads');   // photos (public)
export const DOC_DIR = process.env.DOC_DIR
  ? path.resolve(process.env.DOC_DIR)
  : path.resolve(__dirname, '..', 'documents'); // library files (private)

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DOC_DIR, { recursive: true });

const IMAGE_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const DOC_MIME = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
};

const makeName = (ext) => `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, makeName(IMAGE_MIME[file.mimetype] || '.bin')),
});

const documentStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, DOC_DIR),
  filename: (_req, file, cb) => cb(null, makeName(DOC_MIME[file.mimetype] || '.bin')),
});

export const uploadPhoto = multer({
  storage: imageStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_MIME[file.mimetype]) {
      return cb(new Error('Format d’image non supporté (JPEG, PNG, WebP ou GIF)'));
    }
    cb(null, true);
  },
}).single('photo');

export const uploadDocument = multer({
  storage: documentStorage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!DOC_MIME[file.mimetype]) {
      return cb(new Error('Format de document non supporté (PDF, JPG ou PNG)'));
    }
    cb(null, true);
  },
}).single('file');

export function deleteUpload(filename) {
  if (!filename) return;
  fs.rm(path.join(UPLOAD_DIR, path.basename(filename)), { force: true }, () => {});
}

export function deleteDocumentFile(filename) {
  if (!filename) return;
  fs.rm(path.join(DOC_DIR, path.basename(filename)), { force: true }, () => {});
}
