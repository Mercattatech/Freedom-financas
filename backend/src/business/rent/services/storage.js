// Adapter de armazenamento persistente isolado por empresa (preparado para driver local ou nuvem em produção)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { badRequest, notFound, forbidden } = require('../../lib/errors');

const BASE_UPLOAD_DIR = path.resolve(__dirname, '../../../../uploads/rent');

const ALLOWED_FOLDERS = new Set(['inspections', 'documents', 'vehicles', 'signatures', 'claims', 'work-orders']);
const ALLOWED_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

const MAX_BYTES = {
  'video/mp4': 25 * 1024 * 1024,
  'video/webm': 25 * 1024 * 1024,
};
const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function sanitizeCompanyId(companyId) {
  const safe = String(companyId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safe) throw badRequest('Identificador de empresa inválido para armazenamento');
  return safe;
}

function sanitizeFolder(folder = 'inspections') {
  const f = String(folder || 'inspections').toLowerCase();
  if (!ALLOWED_FOLDERS.has(f)) throw badRequest(`Pasta de upload inválida. Permitidas: ${[...ALLOWED_FOLDERS].join(', ')}`);
  return f;
}

async function saveBuffer({ companyId, folder = 'inspections', originalName = 'arquivo', mimeType, buffer }) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw badRequest('Arquivo vazio ou inválido');
  }
  const safeCompany = sanitizeCompanyId(companyId);
  const safeFolder = sanitizeFolder(folder);
  const mime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = ALLOWED_MIME[mime];
  if (!ext) {
    throw badRequest(`Tipo de arquivo não permitido (${mime || 'desconhecido'}). Envie JPG, PNG, WebP, PDF, MP4 ou WebM.`);
  }
  const maxBytes = MAX_BYTES[mime] || DEFAULT_MAX_BYTES;
  if (buffer.length > maxBytes) {
    throw badRequest(`Arquivo excede o limite máximo de ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }

  const targetDir = path.join(BASE_UPLOAD_DIR, safeCompany, safeFolder);
  ensureDir(targetDir);

  const id = crypto.randomUUID();
  const filename = `${Date.now()}-${id}.${ext}`;
  const fullPath = path.join(targetDir, filename);
  await fs.promises.writeFile(fullPath, buffer);

  return {
    id,
    driver: process.env.RENT_STORAGE_DRIVER || 'local',
    folder: safeFolder,
    filename,
    original_name: path.basename(String(originalName)).slice(0, 140),
    mime_type: mime,
    size_bytes: buffer.length,
    url: `/api/biz/rent/uploads/${safeFolder}/${filename}`,
  };
}

async function readCompanyFile({ companyId, folder, filename }) {
  const safeCompany = sanitizeCompanyId(companyId);
  const safeFolder = sanitizeFolder(folder);
  const cleanName = path.basename(String(filename || ''));
  if (!cleanName || cleanName !== filename || cleanName.includes('..')) {
    throw forbidden('Caminho de arquivo inválido');
  }

  const tenantRoot = path.resolve(BASE_UPLOAD_DIR, safeCompany);
  const resolved = path.resolve(tenantRoot, safeFolder, cleanName);
  if (!resolved.startsWith(tenantRoot + path.sep)) {
    throw forbidden('Acesso negado fora do diretório da empresa');
  }
  if (!fs.existsSync(resolved)) {
    throw notFound('Arquivo');
  }
  const ext = path.extname(cleanName).slice(1).toLowerCase();
  const mimeMap = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm' };
  return {
    fullPath: resolved,
    mimeType: mimeMap[ext] || 'application/octet-stream',
    filename: cleanName,
  };
}

module.exports = {
  BASE_UPLOAD_DIR,
  ALLOWED_FOLDERS,
  ALLOWED_MIME,
  saveBuffer,
  readCompanyFile,
};
