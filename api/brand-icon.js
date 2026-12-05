'use strict';

const fs = require('fs');
const path = require('path');

// FamilyApp brand v10 — teal house with orange roof, tree and path.
// Static PNGs generated from the approved master (assets/brand/v10/icon-1024.png).
// Full-bleed opaque artwork (iOS rounds the corners itself); the maskable
// variant keeps the house inside the Android safe zone on the same teal.
// Kept as an endpoint so every existing /api/brand-icon?variant=… reference
// (manifest, apple-touch-icon, favicon, login, push) keeps working.
const FILES = Object.freeze({
  '32': path.join(__dirname, '../assets/brand/v10/icon-32.png'),
  '180': path.join(__dirname, '../assets/brand/v10/icon-180.png'),
  '192': path.join(__dirname, '../assets/brand/v10/icon-192.png'),
  '512': path.join(__dirname, '../assets/brand/v10/icon-512.png'),
  'maskable': path.join(__dirname, '../assets/brand/v10/icon-maskable-512.png'),
  'login': path.join(__dirname, '../assets/brand/v10/icon-512.png')
});
const PUBLIC = Object.freeze({
  '32': '/assets/brand/v10/icon-32.png',
  '180': '/assets/brand/v10/icon-180.png',
  '192': '/assets/brand/v10/icon-192.png',
  '512': '/assets/brand/v10/icon-512.png',
  'maskable': '/assets/brand/v10/icon-maskable-512.png',
  'login': '/assets/brand/v10/icon-512.png'
});
const cache = {};

module.exports = function handler(req, res) {
  const requested = String((req.query && (req.query.variant || req.query.size)) || '192').toLowerCase();
  const variant = Object.prototype.hasOwnProperty.call(FILES, requested) ? requested : '192';
  try {
    const bytes = cache[variant] || (cache[variant] = fs.readFileSync(FILES[variant]));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('CDN-Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', 'inline; filename="familyapp-brand-v10.png"');
    res.end(bytes);
  } catch (error) {
    res.statusCode = 302;
    res.setHeader('Location', PUBLIC[variant]);
    res.end();
  }
};
