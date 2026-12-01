/**
 * ============================================================================
 * File: Security.gs
 * Fungsi: Hashing password (Salted SHA-256), token HMAC-SHA256 berbatas waktu,
 *         rate limiting anti brute-force, sanitasi HTML anti-XSS, validasi input.
 */

var HASH_ITERATIONS = 500;

/**
 * Mengonversi byte array menjadi string hex
 */
function bytesToHex(bytes) {
  var hex = [];
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) b += 256;
    var str = b.toString(16);
    if (str.length === 1) str = '0' + str;
    hex.push(str);
  }
  return hex.join('');
}

/**
 * Menghasilkan hash password dengan salt unik + iterasi SHA-256
 * Format tersimpan: "v1$<salt>$<hexHash>"
 */
function hashPassword(plainPassword) {
  var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  var derived = computeStretchedSha256(String(plainPassword), salt);
  return 'v1$' + salt + '$' + derived;
}

/**
 * Memverifikasi password terhadap hash tersimpan (perbandingan constant-time)
 */
function verifyPassword(plainPassword, storedHash) {
  if (!plainPassword || !storedHash) return false;
  var parts = String(storedHash).split('$');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  var salt = parts[1];
  var expected = parts[2];
  var actual = computeStretchedSha256(String(plainPassword), salt);
  return constantTimeEquals(actual, expected);
}

/**
 * Key stretching SHA-256 berulang
 */
function computeStretchedSha256(password, salt) {
  var current = salt + ':' + password;
  var digestBytes;
  for (var i = 0; i < HASH_ITERATIONS; i++) {
    digestBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, current, Utilities.Charset.UTF_8);
    current = bytesToHex(digestBytes) + ':' + salt;
  }
  return bytesToHex(digestBytes);
}

/**
 * Perbandingan string constant-time untuk mencegah timing attack
 */
function constantTimeEquals(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  if (strA.length !== strB.length) return false;
  var diff = 0;
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Mengambil secret HMAC dari Script Properties
 */
function getHmacSecret() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('HMAC_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('HMAC_SECRET', secret);
  }
  return secret;
}

/**
 * Membuat token bertanda tangan HMAC-SHA256 dengan masa berlaku
 */
function createSignedToken(payloadObj, ttlSeconds) {
  var nowSec = Math.floor(Date.now() / 1000);
  var body = {};
  for (var k in payloadObj) {
    if (payloadObj.hasOwnProperty(k)) body[k] = payloadObj[k];
  }
  body.iat = nowSec;
  body.exp = nowSec + (ttlSeconds || APP_CONFIG.SESSION_TTL_SECONDS);
  body.jti = Utilities.getUuid();

  var encodedPayload = Utilities.base64EncodeWebSafe(JSON.stringify(body));
  var sigBytes = Utilities.computeHmacSha256Signature(encodedPayload, getHmacSecret());
  var encodedSig = Utilities.base64EncodeWebSafe(sigBytes);
  var token = encodedPayload + '.' + encodedSig;

  // Simpan jti di CacheService agar token dapat langsung dicabut saat logout
  var cache = CacheService.getScriptCache();
  cache.put('TOKEN_ACTIVE_' + body.jti, '1', Math.min(ttlSeconds || 14400, 21600));

  return {
    token: token,
    expiresAt: body.exp * 1000,
    jti: body.jti
  };
}

/**
 * Memverifikasi integritas, masa berlaku, dan status aktif token
 */
function verifySignedToken(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'Token tidak ditemukan.' };
  }
  var parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Format token tidak valid.' };
  }
  var encodedPayload = parts[0];
  var providedSig = parts[1];

  var expectedSigBytes = Utilities.computeHmacSha256Signature(encodedPayload, getHmacSecret());
  var expectedSig = Utilities.base64EncodeWebSafe(expectedSigBytes);
  if (!constantTimeEquals(providedSig, expectedSig)) {
    return { valid: false, reason: 'Tanda tangan token tidak valid.' };
  }

  var decodedStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(encodedPayload)).getDataAsString('UTF-8');
  var payload;
  try {
    payload = JSON.parse(decodedStr);
  } catch (err) {
    return { valid: false, reason: 'Payload token rusak.' };
  }

  var nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < nowSec) {
    return { valid: false, reason: 'Sesi telah kedaluwarsa. Silakan login kembali.' };
  }

  // Cek apakah token sudah dicabut (logout)
  var cache = CacheService.getScriptCache();
  if (cache.get('TOKEN_REVOKED_' + payload.jti)) {
    return { valid: false, reason: 'Sesi telah diakhiri (logout).' };
  }

  return { valid: true, payload: payload };
}

/**
 * Mencabut token aktif (logout)
 */
function revokeSignedToken(token) {
  var check = verifySignedToken(token);
  if (check.valid && check.payload && check.payload.jti) {
    var cache = CacheService.getScriptCache();
    cache.remove('TOKEN_ACTIVE_' + check.payload.jti);
    cache.put('TOKEN_REVOKED_' + check.payload.jti, '1', 21600);
    return true;
  }
  return false;
}

/**
 * Rate Limiter berbasis CacheService
 */
function checkRateLimit(bucket, identifier, maxAttempts) {
  var key = 'RL_' + bucket + '_' + String(identifier || 'global').toLowerCase().replace(/[^a-z0-9@._-]/g, '');
  var cache = CacheService.getScriptCache();
  var count = parseInt(cache.get(key) || '0', 10);
  if (count >= maxAttempts) {
    return {
      allowed: false,
      attempts: count,
      remaining: 0
    };
  }
  return {
    allowed: true,
    attempts: count,
    remaining: maxAttempts - count
  };
}

function recordFailedAttempt(bucket, identifier, lockoutSeconds) {
  var key = 'RL_' + bucket + '_' + String(identifier || 'global').toLowerCase().replace(/[^a-z0-9@._-]/g, '');
  var cache = CacheService.getScriptCache();
  var count = parseInt(cache.get(key) || '0', 10) + 1;
  cache.put(key, String(count), Math.min(lockoutSeconds || 900, 21600));
  return count;
}

function resetRateLimit(bucket, identifier) {
  var key = 'RL_' + bucket + '_' + String(identifier || 'global').toLowerCase().replace(/[^a-z0-9@._-]/g, '');
  CacheService.getScriptCache().remove(key);
}

/**
 * Sanitasi HTML sisi server untuk mencegah XSS pada deskripsi rich text.
 * Hanya mengizinkan tag pemformatan aman: p, br, b, strong, i, em, u, ul, ol, li, a (http/https saja).
 */
function sanitizeHtmlServer(rawHtml) {
  if (!rawHtml) return '';
  var html = String(rawHtml);

  // 1. Hapus blok script, style, iframe, object, embed, svg, form beserta isinya
  html = html.replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  html = html.replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|button)[^>]*\/?>/gi, '');

  // 2. Hapus event handler on*="..." dan javascript:/data: URI
  html = html.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/(href|src)\s*=\s*(['"]?)\s*(javascript|vbscript|data):[^'">\s]*\2/gi, '');

  // 3. Whitelist tag aman
  var allowedTags = {
    'p': true, 'br': true, 'b': true, 'strong': true,
    'i': true, 'em': true, 'u': true, 'ul': true,
    'ol': true, 'li': true, 'a': true, 'div': true, 'span': true
  };

  html = html.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, function(match, tagName, attrs) {
    var tag = tagName.toLowerCase();
    if (!allowedTags[tag]) {
      return '';
    }
    var isClosing = match.indexOf('</') === 0;
    if (isClosing) {
      return '</' + tag + '>';
    }
    if (tag === 'br') {
      return '<br>';
    }
    if (tag === 'a' && attrs) {
      var hrefMatch = attrs.match(/href\s*=\s*["'](https?:\/\/[^"'\s<>]+)["']/i);
      if (hrefMatch) {
        return '<a href="' + hrefMatch[1] + '" target="_blank" rel="noopener noreferrer">';
      }
      return '<a>';
    }
    return '<' + tag + '>';
  });

  return html.trim();
}
