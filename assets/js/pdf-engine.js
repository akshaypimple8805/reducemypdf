/*!
 * ReduceMyPDF - Zero-Dependency Client-Side Binary PDF Compression Engine
 * Uses only Web APIs: CompressionStream('deflate'), DecompressionStream('deflate'),
 * createImageBitmap, HTML5 Canvas, TextEncoder/TextDecoder, pure-JS CRC32 & Store ZIP.
 * Supports both classic xref tables and PDF 1.5+ /Type /XRef + /ObjStm object streams.
 * Exports UMD: window.ReduceMyPDFEngine (Browser) / module.exports (Node)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ReduceMyPDFEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PRESETS = {
    light: {
      id: 'light',
      maxDpi: 200,
      quality: 0.85,
      grayscale: false,
      stripMetadata: true,
      compressStreams: true
    },
    balanced: {
      id: 'balanced',
      maxDpi: 150,
      quality: 0.72,
      grayscale: false,
      stripMetadata: true,
      compressStreams: true
    },
    extreme: {
      id: 'extreme',
      maxDpi: 96,
      quality: 0.50,
      grayscale: false,
      stripMetadata: true,
      compressStreams: true
    },
    target_kb: {
      id: 'target_kb',
      maxDpi: 150,
      quality: 0.75,
      grayscale: false,
      stripMetadata: true,
      compressStreams: true
    }
  };

  function PdfEngineError(code, message) {
    var err = new Error(message || code);
    err.name = 'PdfEngineError';
    err.code = code;
    return err;
  }

  /* ========================================================================
     Byte, String & Web CompressionStream Helpers
     ======================================================================== */
  var utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

  function encodeUtf8(str) {
    if (utf8Encoder) return utf8Encoder.encode(String(str));
    var s = unescape(encodeURIComponent(String(str)));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function asciiBytes(str) {
    var s = String(str);
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) {
      out[i] = s.charCodeAt(i) & 0xff;
    }
    return out;
  }

  function bytesToLatin1(u8, start, end) {
    var s = start == null ? 0 : Math.max(0, start);
    var e = end == null ? u8.length : Math.min(u8.length, end);
    var out = '';
    var chunk = 16384;
    for (var i = s; i < e; i += chunk) {
      var stop = Math.min(e, i + chunk);
      var sub = u8.subarray(i, stop);
      out += String.fromCharCode.apply(null, sub);
    }
    return out;
  }

  function concatBytes(parts) {
    var total = 0;
    for (var i = 0; i < parts.length; i++) {
      total += parts[i].length;
    }
    var out = new Uint8Array(total);
    var pos = 0;
    for (var j = 0; j < parts.length; j++) {
      out.set(parts[j], pos);
      pos += parts[j].length;
    }
    return out;
  }

  function toUint8Array(input) {
    if (!input) return new Uint8Array(0);
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(input);
  }

  function makeBlob(bytes, mime) {
    if (typeof Blob !== 'undefined') {
      return new Blob([bytes], { type: mime || 'application/octet-stream' });
    }
    return { size: bytes.length, type: mime, _bytes: bytes };
  }

  async function runStreamTransform(u8, createStreamFn) {
    var stream = createStreamFn();
    var writer = stream.writable.getWriter();
    writer.write(u8).catch(function () {});
    writer.close().catch(function () {});
    var reader = stream.readable.getReader();
    var chunks = [];
    try {
      while (true) {
        var res = await reader.read();
        if (res.done) break;
        if (res.value && res.value.length) chunks.push(res.value);
      }
    } catch (err) {
      if (chunks.length === 0) throw err;
    }
    return concatBytes(chunks);
  }

  async function deflateBytes(u8) {
    if (typeof CompressionStream === 'undefined') {
      throw PdfEngineError('UNSUPPORTED_BROWSER', 'CompressionStream is not supported in this browser.');
    }
    return runStreamTransform(u8, function () {
      return new CompressionStream('deflate');
    });
  }

  async function inflateBytes(u8) {
    if (typeof DecompressionStream === 'undefined') {
      throw PdfEngineError('UNSUPPORTED_BROWSER', 'DecompressionStream is not supported in this browser.');
    }
    try {
      return await runStreamTransform(u8, function () {
        return new DecompressionStream('deflate');
      });
    } catch (err) {
      // Fallback for streams missing the 2-byte zlib header
      return await runStreamTransform(u8, function () {
        return new DecompressionStream('deflate-raw');
      });
    }
  }

  function paethPredictor(a, b, c) {
    var p = a + b - c;
    var pa = Math.abs(p - a);
    var pb = Math.abs(p - b);
    var pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  }

  function decodePredictor(raw, predictor, columns, colors, bpc) {
    var pred = Number(predictor) || 1;
    if (pred <= 1) return raw;
    var cols = Math.max(1, Number(columns) || 1);
    var comp = Math.max(1, Number(colors) || 1);
    var bits = Math.max(1, Number(bpc) || 8);
    var bytesPerPixel = Math.max(1, Math.ceil((comp * bits) / 8));
    var rowBytes = Math.ceil((cols * comp * bits) / 8);

    if (pred === 2) {
      // TIFF Predictor 2 (horizontal differencing)
      var outTiff = new Uint8Array(raw.length);
      outTiff.set(raw);
      var rowsTiff = Math.floor(raw.length / rowBytes);
      for (var rt = 0; rt < rowsTiff; rt++) {
        var rStart = rt * rowBytes;
        for (var ct = bytesPerPixel; ct < rowBytes; ct++) {
          outTiff[rStart + ct] = (outTiff[rStart + ct] + outTiff[rStart + ct - bytesPerPixel]) & 0xff;
        }
      }
      return outTiff;
    }

    if (pred >= 10 && pred <= 15) {
      var stride = rowBytes + 1;
      var rows = Math.floor(raw.length / stride);
      var out = new Uint8Array(rows * rowBytes);
      for (var y = 0; y < rows; y++) {
        var inOff = y * stride;
        var outOff = y * rowBytes;
        var filterType = raw[inOff];
        for (var x = 0; x < rowBytes; x++) {
          var v = raw[inOff + 1 + x];
          var left = x >= bytesPerPixel ? out[outOff + x - bytesPerPixel] : 0;
          var up = y > 0 ? out[outOff - rowBytes + x] : 0;
          var upLeft = (y > 0 && x >= bytesPerPixel) ? out[outOff - rowBytes + x - bytesPerPixel] : 0;
          if (filterType === 0) {
            out[outOff + x] = v;
          } else if (filterType === 1) {
            out[outOff + x] = (v + left) & 0xff;
          } else if (filterType === 2) {
            out[outOff + x] = (v + up) & 0xff;
          } else if (filterType === 3) {
            out[outOff + x] = (v + ((left + up) >> 1)) & 0xff;
          } else if (filterType === 4) {
            out[outOff + x] = (v + paethPredictor(left, up, upLeft)) & 0xff;
          } else {
            out[outOff + x] = v;
          }
        }
      }
      return out;
    }

    return raw;
  }

  /* ========================================================================
     PDF Lexical Tokenizer & Object Parser
     ======================================================================== */
  function isWs(b) {
    return b === 0x00 || b === 0x09 || b === 0x0a || b === 0x0c || b === 0x0d || b === 0x20;
  }

  function isDelim(b) {
    return (
      b === 0x28 || b === 0x29 || // ( )
      b === 0x3c || b === 0x3e || // < >
      b === 0x5b || b === 0x5d || // [ ]
      b === 0x7b || b === 0x7d || // { }
      b === 0x2f || b === 0x25    // / %
    );
  }

  function makeDict() {
    return { __pdfDict: true, entries: Object.create(null), keys: [] };
  }

  function isDict(v) {
    return Boolean(v && typeof v === 'object' && v.__pdfDict);
  }

  function dictGet(d, key) {
    if (!isDict(d)) return undefined;
    return d.entries[key];
  }

  function dictSet(d, key, val) {
    if (!isDict(d)) return;
    if (!(key in d.entries)) {
      d.keys.push(key);
    }
    d.entries[key] = val;
  }

  function dictDel(d, key) {
    if (!isDict(d)) return false;
    if (!(key in d.entries)) return false;
    delete d.entries[key];
    var idx = d.keys.indexOf(key);
    if (idx !== -1) d.keys.splice(idx, 1);
    return true;
  }

  function dictClone(d) {
    var copy = makeDict();
    if (!isDict(d)) return copy;
    for (var i = 0; i < d.keys.length; i++) {
      var k = d.keys[i];
      copy.keys.push(k);
      copy.entries[k] = d.entries[k];
    }
    return copy;
  }

  function makeName(val) {
    return { __pdfName: true, value: val };
  }

  function isName(v, expected) {
    if (!v || !v.__pdfName) return false;
    return expected == null ? true : v.value === expected;
  }

  function makeRef(num, gen) {
    return { __pdfRef: true, num: num, gen: gen || 0 };
  }

  function isRef(v) {
    return Boolean(v && v.__pdfRef);
  }

  function makeStr(bytes, isHex) {
    return { __pdfStr: true, bytes: bytes, isHex: Boolean(isHex) };
  }

  function isStr(v) {
    return Boolean(v && v.__pdfStr);
  }

  function PdfReader(bytes) {
    this.bytes = bytes;
    this.pos = 0;
    this.len = bytes.length;
  }

  PdfReader.prototype.skipWs = function () {
    var b = this.bytes;
    while (this.pos < this.len) {
      var ch = b[this.pos];
      if (isWs(ch)) {
        this.pos++;
      } else if (ch === 0x25) { // % comment
        while (this.pos < this.len && b[this.pos] !== 0x0a && b[this.pos] !== 0x0d) {
          this.pos++;
        }
      } else {
        break;
      }
    }
  };

  PdfReader.prototype.readTokenStr = function () {
    this.skipWs();
    var b = this.bytes;
    var start = this.pos;
    while (this.pos < this.len && !isWs(b[this.pos]) && !isDelim(b[this.pos])) {
      this.pos++;
    }
    return bytesToLatin1(b, start, this.pos);
  };

  PdfReader.prototype.readLiteralString = function () {
    var b = this.bytes;
    this.pos++; // skip '('
    var out = [];
    var depth = 1;
    while (this.pos < this.len && depth > 0) {
      var ch = b[this.pos++];
      if (ch === 0x5c) { // '\'
        if (this.pos >= this.len) break;
        var esc = b[this.pos++];
        if (esc === 0x6e) out.push(0x0a);
        else if (esc === 0x72) out.push(0x0d);
        else if (esc === 0x74) out.push(0x09);
        else if (esc === 0x62) out.push(0x08);
        else if (esc === 0x66) out.push(0x0c);
        else if (esc === 0x0d) {
          if (this.pos < this.len && b[this.pos] === 0x0a) this.pos++;
        } else if (esc === 0x0a) {
          // line continuation
        } else if (esc >= 0x30 && esc <= 0x37) {
          var oct = String.fromCharCode(esc);
          for (var k = 0; k < 2 && this.pos < this.len; k++) {
            var d = b[this.pos];
            if (d >= 0x30 && d <= 0x37) {
              oct += String.fromCharCode(d);
              this.pos++;
            } else break;
          }
          out.push(parseInt(oct, 8) & 0xff);
        } else {
          out.push(esc);
        }
      } else if (ch === 0x28) {
        depth++;
        out.push(ch);
      } else if (ch === 0x29) {
        depth--;
        if (depth > 0) out.push(ch);
      } else {
        out.push(ch);
      }
    }
    return makeStr(new Uint8Array(out), false);
  };

  PdfReader.prototype.readHexString = function () {
    var b = this.bytes;
    this.pos++; // skip '<'
    var hex = '';
    while (this.pos < this.len) {
      var ch = b[this.pos++];
      if (ch === 0x3e) break; // '>'
      if (!isWs(ch)) {
        hex += String.fromCharCode(ch);
      }
    }
    if (hex.length % 2 === 1) hex += '0';
    var out = new Uint8Array(hex.length >> 1);
    for (var i = 0; i < out.length; i++) {
      var v = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      out[i] = isNaN(v) ? 0 : v;
    }
    return makeStr(out, true);
  };

  PdfReader.prototype.readName = function () {
    var b = this.bytes;
    this.pos++; // skip '/'
    var raw = '';
    while (this.pos < this.len && !isWs(b[this.pos]) && !isDelim(b[this.pos])) {
      var ch = b[this.pos++];
      if (ch === 0x23 && this.pos + 1 < this.len) {
        var hx = bytesToLatin1(b, this.pos, this.pos + 2);
        var code = parseInt(hx, 16);
        if (!isNaN(code)) {
          raw += String.fromCharCode(code);
          this.pos += 2;
          continue;
        }
      }
      raw += String.fromCharCode(ch);
    }
    return makeName(raw);
  };

  PdfReader.prototype.readObject = function () {
    this.skipWs();
    if (this.pos >= this.len) return undefined;
    var b = this.bytes;
    var ch = b[this.pos];

    if (ch === 0x2f) { // '/'
      return this.readName();
    }
    if (ch === 0x28) { // '('
      return this.readLiteralString();
    }
    if (ch === 0x3c) { // '<' or '<<'
      if (this.pos + 1 < this.len && b[this.pos + 1] === 0x3c) {
        return this.readDict();
      }
      return this.readHexString();
    }
    if (ch === 0x3e) { // '>' or '>>'
      if (this.pos + 1 < this.len && b[this.pos + 1] === 0x3e) {
        this.pos += 2;
        return { __pdfToken: '>>' };
      }
      this.pos++;
      return { __pdfToken: '>' };
    }
    if (ch === 0x5b) { // '['
      return this.readArray();
    }
    if (ch === 0x5d) { // ']'
      this.pos++;
      return { __pdfToken: ']' };
    }

    var tok = this.readTokenStr();
    if (!tok) return undefined;
    if (tok === 'true') return true;
    if (tok === 'false') return false;
    if (tok === 'null') return null;

    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(tok)) {
      var num = Number(tok);
      // Check for indirect reference: INT INT R
      if (/^\d+$/.test(tok)) {
        var save = this.pos;
        this.skipWs();
        var t2 = this.readTokenStr();
        if (/^\d+$/.test(t2)) {
          this.skipWs();
          var t3 = this.readTokenStr();
          if (t3 === 'R') {
            return makeRef(parseInt(tok, 10), parseInt(t2, 10));
          }
        }
        this.pos = save;
      }
      return num;
    }

    return { __pdfKeyword: tok };
  };

  PdfReader.prototype.readArray = function () {
    this.pos++; // skip '['
    var arr = [];
    while (this.pos < this.len) {
      this.skipWs();
      if (this.pos >= this.len) break;
      if (this.bytes[this.pos] === 0x5d) {
        this.pos++;
        break;
      }
      var item = this.readObject();
      if (item && item.__pdfToken === ']') break;
      arr.push(item);
    }
    return arr;
  };

  PdfReader.prototype.readDict = function () {
    this.pos += 2; // skip '<<'
    var dict = makeDict();
    while (this.pos < this.len) {
      this.skipWs();
      if (this.pos >= this.len) break;
      if (this.bytes[this.pos] === 0x3e && this.bytes[this.pos + 1] === 0x3e) {
        this.pos += 2;
        break;
      }
      var keyObj = this.readObject();
      if (keyObj && keyObj.__pdfToken === '>>') break;
      var key = isName(keyObj) ? keyObj.value : String(keyObj);
      var val = this.readObject();
      if (val && val.__pdfToken === '>>') break;
      dictSet(dict, key, val);
    }
    return dict;
  };

  /* ========================================================================
     PDF Serializer (Objects, Dicts, Classic XRef)
     ======================================================================== */
  function serializeValue(val, chunks) {
    if (val === null || val === undefined) {
      chunks.push(asciiBytes('null'));
    } else if (typeof val === 'boolean') {
      chunks.push(asciiBytes(val ? 'true' : 'false'));
    } else if (typeof val === 'number') {
      if (Number.isInteger(val)) {
        chunks.push(asciiBytes(String(val)));
      } else {
        var s = Number(val.toFixed(5)).toString();
        chunks.push(asciiBytes(s));
      }
    } else if (isName(val)) {
      var nameStr = '/';
      for (var i = 0; i < val.value.length; i++) {
        var code = val.value.charCodeAt(i);
        if (code < 0x21 || code > 0x7e || code === 0x23 || isDelim(code)) {
          nameStr += '#' + ('0' + code.toString(16)).slice(-2);
        } else {
          nameStr += val.value[i];
        }
      }
      chunks.push(asciiBytes(nameStr));
    } else if (isRef(val)) {
      chunks.push(asciiBytes(val.num + ' ' + (val.gen || 0) + ' R'));
    } else if (isStr(val)) {
      if (val.isHex) {
        var hex = '<';
        for (var h = 0; h < val.bytes.length; h++) {
          hex += ('0' + val.bytes[h].toString(16)).slice(-2);
        }
        hex += '>';
        chunks.push(asciiBytes(hex));
      } else {
        var out = [0x28]; // '('
        for (var k = 0; k < val.bytes.length; k++) {
          var b = val.bytes[k];
          if (b === 0x28 || b === 0x29 || b === 0x5c) {
            out.push(0x5c, b);
          } else if (b === 0x0a) {
            out.push(0x5c, 0x6e);
          } else if (b === 0x0d) {
            out.push(0x5c, 0x72);
          } else {
            out.push(b);
          }
        }
        out.push(0x29); // ')'
        chunks.push(new Uint8Array(out));
      }
    } else if (Array.isArray(val)) {
      chunks.push(asciiBytes('['));
      for (var a = 0; a < val.length; a++) {
        if (a > 0) chunks.push(asciiBytes(' '));
        serializeValue(val[a], chunks);
      }
      chunks.push(asciiBytes(']'));
    } else if (isDict(val)) {
      chunks.push(asciiBytes('<< '));
      for (var d = 0; d < val.keys.length; d++) {
        var key = val.keys[d];
        serializeValue(makeName(key), chunks);
        chunks.push(asciiBytes(' '));
        serializeValue(val.entries[key], chunks);
        chunks.push(asciiBytes(' '));
      }
      chunks.push(asciiBytes('>>'));
    } else if (val && val.__pdfKeyword) {
      chunks.push(asciiBytes(val.__pdfKeyword));
    } else {
      chunks.push(asciiBytes(String(val)));
    }
  }

  /* ========================================================================
     PDF Document Loader (Classic XRef + PDF 1.5+ /XRef + /ObjStm)
     ======================================================================== */
  function findPdfHeader(bytes) {
    var limit = Math.min(bytes.length, 1024);
    var head = bytesToLatin1(bytes, 0, limit);
    var idx = head.indexOf('%PDF-');
    return idx;
  }

  function findBytesSubstr(bytes, needleStr, fromPos, toPos) {
    var needle = asciiBytes(needleStr);
    var start = Math.max(0, fromPos || 0);
    var end = Math.min(bytes.length - needle.length, toPos == null ? bytes.length : toPos);
    for (var i = start; i <= end; i++) {
      var match = true;
      for (var j = 0; j < needle.length; j++) {
        if (bytes[i + j] !== needle[j]) {
          match = false;
          break;
        }
      }
      if (match) return i;
    }
    return -1;
  }

  function findStartXref(bytes) {
    var tailStart = Math.max(0, bytes.length - 4096);
    var tailStr = bytesToLatin1(bytes, tailStart, bytes.length);
    var m = tailStr.match(/startxref\s+(\d+)\s+%%EOF[\s\S]*$/);
    if (!m) {
      var idx = tailStr.lastIndexOf('startxref');
      if (idx !== -1) {
        var sub = tailStr.slice(idx + 9).match(/^\s*(\d+)/);
        if (sub) return parseInt(sub[1], 10);
      }
      return -1;
    }
    return parseInt(m[1], 10);
  }

  function readUintBE(bytes, off, width) {
    var val = 0;
    for (var i = 0; i < width; i++) {
      val = val * 256 + bytes[off + i];
    }
    return val;
  }

  function parseIndirectObjAt(bytes, offset, resolveLenFn) {
    var reader = new PdfReader(bytes);
    reader.pos = offset;
    reader.skipWs();
    var numTok = reader.readTokenStr();
    var genTok = reader.readTokenStr();
    var objTok = reader.readTokenStr();
    if (!/^\d+$/.test(numTok) || !/^\d+$/.test(genTok) || objTok !== 'obj') {
      return null;
    }
    var objNum = parseInt(numTok, 10);
    var gen = parseInt(genTok, 10);
    var val = reader.readObject();
    reader.skipWs();
    var afterPos = reader.pos;
    var nextTok = reader.readTokenStr();
    var streamBytes = null;
    if (nextTok === 'stream') {
      // PDF spec: stream is followed by CRLF or LF (or lone CR)
      if (reader.pos < bytes.length && bytes[reader.pos] === 0x0d) {
        reader.pos++;
        if (reader.pos < bytes.length && bytes[reader.pos] === 0x0a) reader.pos++;
      } else if (reader.pos < bytes.length && bytes[reader.pos] === 0x0a) {
        reader.pos++;
      }
      var streamStart = reader.pos;
      var declaredLen = isDict(val) ? dictGet(val, 'Length') : null;
      var lenNum = typeof declaredLen === 'number' ? declaredLen : (resolveLenFn ? resolveLenFn(declaredLen) : null);
      if (typeof lenNum === 'number' && lenNum >= 0 && streamStart + lenNum <= bytes.length) {
        streamBytes = bytes.subarray(streamStart, streamStart + lenNum);
      } else {
        var endPos = findBytesSubstr(bytes, 'endstream', streamStart, bytes.length);
        if (endPos !== -1) {
          var trimEnd = endPos;
          if (trimEnd > streamStart && bytes[trimEnd - 1] === 0x0a) trimEnd--;
          if (trimEnd > streamStart && bytes[trimEnd - 1] === 0x0d) trimEnd--;
          streamBytes = bytes.subarray(streamStart, trimEnd);
        } else {
          streamBytes = new Uint8Array(0);
        }
      }
    } else {
      reader.pos = afterPos;
    }
    return {
      num: objNum,
      gen: gen,
      value: val,
      stream: streamBytes
    };
  }

  function scanFallbackObjects(bytes) {
    var text = bytesToLatin1(bytes, 0, bytes.length);
    var re = /(?:^|[\r\n])\s*(\d+)\s+(\d+)\s+obj\b/g;
    var offsets = new Map();
    var match;
    while ((match = re.exec(text)) !== null) {
      var objNum = parseInt(match[1], 10);
      var off = match.index + match[0].search(/\d/);
      offsets.set(objNum, { type: 1, offset: off, gen: parseInt(match[2], 10) });
    }
    var trailerIdx = text.lastIndexOf('trailer');
    var trailer = null;
    if (trailerIdx !== -1) {
      var r = new PdfReader(bytes);
      r.pos = trailerIdx + 7;
      trailer = r.readObject();
    }
    return { entries: offsets, trailer: trailer };
  }

  async function parsePdfDocument(inputBytes) {
    var bytes = toUint8Array(inputBytes);
    if (!bytes || bytes.length === 0) {
      throw PdfEngineError('EMPTY_FILE', 'The selected file is empty.');
    }
    if (bytes.length < 8) {
      throw PdfEngineError('INVALID_PDF', 'This file is not a valid PDF document.');
    }
    var headerOffset = findPdfHeader(bytes);
    if (headerOffset === -1) {
      throw PdfEngineError('INVALID_PDF', 'This file is not a valid PDF document.');
    }

    var xrefEntries = new Map(); // objNum -> { type: 1|2, offset|stmNum, gen|index }
    var rootRef = null;
    var trailerDict = null;
    var visitedXref = new Set();

    var startXref = findStartXref(bytes);
    var cursor = startXref;

    while (cursor >= 0 && cursor < bytes.length && !visitedXref.has(cursor)) {
      visitedXref.add(cursor);
      var r = new PdfReader(bytes);
      r.pos = cursor;
      r.skipWs();
      var firstTok = r.readTokenStr();

      if (firstTok === 'xref') {
        // Classic xref table
        while (r.pos < bytes.length) {
          r.skipWs();
          var t = r.readTokenStr();
          if (t === 'trailer') {
            var tr = r.readObject();
            if (isDict(tr)) {
              if (!trailerDict) trailerDict = tr;
              if (dictGet(tr, 'Encrypt') !== undefined) {
                throw PdfEngineError('ENCRYPTED_PDF', 'This PDF is password-protected or encrypted.');
              }
              if (!rootRef && dictGet(tr, 'Root')) {
                rootRef = dictGet(tr, 'Root');
              }
              var prev = dictGet(tr, 'Prev');
              cursor = typeof prev === 'number' ? prev : -1;
            } else {
              cursor = -1;
            }
            break;
          }
          if (!/^\d+$/.test(t)) {
            cursor = -1;
            break;
          }
          var startNum = parseInt(t, 10);
          var countTok = r.readTokenStr();
          var count = parseInt(countTok, 10) || 0;
          r.skipWs();
          for (var i = 0; i < count; i++) {
            var offTok = r.readTokenStr();
            var genTok = r.readTokenStr();
            var flagTok = r.readTokenStr();
            var objId = startNum + i;
            if (!xrefEntries.has(objId)) {
              if (flagTok === 'n') {
                xrefEntries.set(objId, {
                  type: 1,
                  offset: parseInt(offTok, 10),
                  gen: parseInt(genTok, 10) || 0
                });
              } else {
                xrefEntries.set(objId, { type: 0 });
              }
            }
          }
        }
      } else if (/^\d+$/.test(firstTok)) {
        // PDF 1.5+ /Type /XRef stream
        var xrefObj = parseIndirectObjAt(bytes, cursor, null);
        if (!xrefObj || !isDict(xrefObj.value) || !isName(dictGet(xrefObj.value, 'Type'), 'XRef')) {
          cursor = -1;
          break;
        }
        var xd = xrefObj.value;
        if (!trailerDict) trailerDict = xd;
        if (dictGet(xd, 'Encrypt') !== undefined) {
          throw PdfEngineError('ENCRYPTED_PDF', 'This PDF is password-protected or encrypted.');
        }
        if (!rootRef && dictGet(xd, 'Root')) {
          rootRef = dictGet(xd, 'Root');
        }
        var xRaw = xrefObj.stream || new Uint8Array(0);
        if (isName(dictGet(xd, 'Filter'), 'FlateDecode') ||
            (Array.isArray(dictGet(xd, 'Filter')) && isName(dictGet(xd, 'Filter')[0], 'FlateDecode'))) {
          xRaw = await inflateBytes(xRaw);
        }
        var dp = dictGet(xd, 'DecodeParms');
        if (Array.isArray(dp)) dp = dp[0];
        if (isDict(dp)) {
          xRaw = decodePredictor(
            xRaw,
            dictGet(dp, 'Predictor') || 1,
            dictGet(dp, 'Columns') || 1,
            dictGet(dp, 'Colors') || 1,
            dictGet(dp, 'BitsPerComponent') || 8
          );
        }
        var wArr = dictGet(xd, 'W') || [1, 2, 1];
        var w0 = wArr[0] || 0;
        var w1 = wArr[1] || 0;
        var w2 = wArr[2] || 0;
        var rowLen = w0 + w1 + w2;
        var sizeVal = dictGet(xd, 'Size') || 0;
        var indexArr = dictGet(xd, 'Index') || [0, sizeVal];
        var pos = 0;
        for (var idxPair = 0; idxPair < indexArr.length; idxPair += 2) {
          var subStart = indexArr[idxPair];
          var subCount = indexArr[idxPair + 1];
          for (var k = 0; k < subCount && pos + rowLen <= xRaw.length; k++) {
            var f0 = w0 === 0 ? 1 : readUintBE(xRaw, pos, w0);
            var f1 = w1 === 0 ? 0 : readUintBE(xRaw, pos + w0, w1);
            var f2 = w2 === 0 ? 0 : readUintBE(xRaw, pos + w0 + w1, w2);
            pos += rowLen;
            var id = subStart + k;
            if (!xrefEntries.has(id)) {
              if (f0 === 0) {
                xrefEntries.set(id, { type: 0 });
              } else if (f0 === 1) {
                xrefEntries.set(id, { type: 1, offset: f1, gen: f2 });
              } else if (f0 === 2) {
                xrefEntries.set(id, { type: 2, stmNum: f1, index: f2 });
              }
            }
          }
        }
        var prevX = dictGet(xd, 'Prev');
        cursor = typeof prevX === 'number' ? prevX : -1;
      } else {
        cursor = -1;
      }
    }

    // Fallback scan if xref was missing or incomplete
    if (xrefEntries.size === 0 || !rootRef) {
      var fb = scanFallbackObjects(bytes);
      fb.entries.forEach(function (entry, objNum) {
        if (!xrefEntries.has(objNum)) xrefEntries.set(objNum, entry);
      });
      if (isDict(fb.trailer)) {
        if (dictGet(fb.trailer, 'Encrypt') !== undefined) {
          throw PdfEngineError('ENCRYPTED_PDF', 'This PDF is password-protected or encrypted.');
        }
        if (!rootRef) rootRef = dictGet(fb.trailer, 'Root');
        if (!trailerDict) trailerDict = fb.trailer;
      }
    }

    // Parse all type-1 indirect objects first (so indirect /Length references resolve)
    var objects = new Map();
    function resolveLenRef(lenVal) {
      if (typeof lenVal === 'number') return lenVal;
      if (isRef(lenVal)) {
        var existing = objects.get(lenVal.num);
        if (existing && typeof existing.value === 'number') return existing.value;
        var ent = xrefEntries.get(lenVal.num);
        if (ent && ent.type === 1) {
          var parsed = parseIndirectObjAt(bytes, ent.offset, null);
          if (parsed && typeof parsed.value === 'number') {
            objects.set(lenVal.num, parsed);
            return parsed.value;
          }
        }
      }
      return null;
    }

    xrefEntries.forEach(function (ent, objNum) {
      if (ent.type === 1 && !objects.has(objNum)) {
        var obj = parseIndirectObjAt(bytes, ent.offset, resolveLenRef);
        if (obj) {
          objects.set(objNum, obj);
        }
      }
    });

    // Check /Encrypt on any Catalog or Info/trailer fallback
    if (isDict(trailerDict) && dictGet(trailerDict, 'Encrypt') !== undefined) {
      throw PdfEngineError('ENCRYPTED_PDF', 'This PDF is password-protected or encrypted.');
    }

    // Expand all /ObjStm streams (type 2 entries)
    var objStmNums = new Set();
    xrefEntries.forEach(function (ent) {
      if (ent.type === 2) objStmNums.add(ent.stmNum);
    });
    objects.forEach(function (obj) {
      if (isDict(obj.value) && isName(dictGet(obj.value, 'Type'), 'ObjStm')) {
        objStmNums.add(obj.num);
      }
    });

    var stmArr = Array.from(objStmNums);
    for (var s = 0; s < stmArr.length; s++) {
      var stmObj = objects.get(stmArr[s]);
      if (!stmObj || !isDict(stmObj.value) || !stmObj.stream) continue;
      var sd = stmObj.value;
      var stmData = stmObj.stream;
      var stmFilter = dictGet(sd, 'Filter');
      if (isName(stmFilter, 'FlateDecode') || (Array.isArray(stmFilter) && isName(stmFilter[0], 'FlateDecode'))) {
        stmData = await inflateBytes(stmData);
      }
      var stmDp = dictGet(sd, 'DecodeParms');
      if (Array.isArray(stmDp)) stmDp = stmDp[0];
      if (isDict(stmDp)) {
        stmData = decodePredictor(
          stmData,
          dictGet(stmDp, 'Predictor') || 1,
          dictGet(stmDp, 'Columns') || 1,
          dictGet(stmDp, 'Colors') || 1,
          dictGet(stmDp, 'BitsPerComponent') || 8
        );
      }
      var countN = dictGet(sd, 'N') || 0;
      var firstOff = dictGet(sd, 'First') || 0;
      var hdrReader = new PdfReader(stmData);
      var pairs = [];
      for (var p = 0; p < countN; p++) {
        var idNum = hdrReader.readObject();
        var relOff = hdrReader.readObject();
        if (typeof idNum === 'number' && typeof relOff === 'number') {
          pairs.push({ id: idNum, offset: firstOff + relOff });
        }
      }
      var bodyReader = new PdfReader(stmData);
      for (var q = 0; q < pairs.length; q++) {
        bodyReader.pos = pairs[q].offset;
        var innerVal = bodyReader.readObject();
        if (!objects.has(pairs[q].id)) {
          objects.set(pairs[q].id, {
            num: pairs[q].id,
            gen: 0,
            value: innerVal,
            stream: null
          });
        }
      }
    }

    // Locate /Root if still missing
    if (!isRef(rootRef)) {
      objects.forEach(function (obj) {
        if (!rootRef && isDict(obj.value) && isName(dictGet(obj.value, 'Type'), 'Catalog')) {
          rootRef = makeRef(obj.num, obj.gen);
        }
      });
    }

    if (objects.size === 0 || !isRef(rootRef)) {
      throw PdfEngineError('INVALID_PDF', 'Could not read PDF document structure.');
    }

    return {
      objects: objects,
      rootRef: rootRef,
      trailer: trailerDict,
      originalSize: bytes.length
    };
  }

  /* ========================================================================
     Page Tree, Image Usage & CTM DPI Inspector
     ======================================================================== */
  function resolveObj(doc, val) {
    if (isRef(val)) {
      var o = doc.objects.get(val.num);
      return o ? o.value : undefined;
    }
    return val;
  }

  function resolveStreamObj(doc, val) {
    if (isRef(val)) return doc.objects.get(val.num) || null;
    return null;
  }

  async function inspectPagesAndUsage(doc) {
    var catalog = resolveObj(doc, doc.rootRef);
    var pagesRef = isDict(catalog) ? dictGet(catalog, 'Pages') : null;
    var pageCount = 0;
    var firstPageSize = { w: 595.28, h: 841.89 };
    var imageDrawnSizes = new Map(); // objNum -> { maxDrawW, maxDrawH }
    var visitedPages = new Set();

    async function getContentStreamBytes(ref) {
      var stObj = resolveStreamObj(doc, ref);
      if (!stObj || !stObj.stream) return null;
      var f = isDict(stObj.value) ? dictGet(stObj.value, 'Filter') : null;
      if (!f) return stObj.stream;
      if (isName(f, 'FlateDecode') || (Array.isArray(f) && f.length === 1 && isName(f[0], 'FlateDecode'))) {
        try {
          return await inflateBytes(stObj.stream);
        } catch (e) {
          return null;
        }
      }
      return null;
    }

    function scanContentForCtm(contentText, xobjectDict) {
      if (!contentText || !isDict(xobjectDict)) return;
      // Match CTM matrices followed by /ImName Do (supports common PDF content patterns)
      var re = /([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+[+-]?\d*\.?\d+\s+[+-]?\d*\.?\d+\s+cm[\s\S]{0,120}?\/([A-Za-z0-9_.-]+)\s+Do\b/g;
      var m;
      while ((m = re.exec(contentText)) !== null) {
        var a = parseFloat(m[1]);
        var b = parseFloat(m[2]);
        var c = parseFloat(m[3]);
        var d = parseFloat(m[4]);
        var name = m[5];
        var ref = dictGet(xobjectDict, name);
        if (!isRef(ref)) continue;
        var drawW = Math.hypot(a, b);
        var drawH = Math.hypot(c, d);
        if (drawW > 0 && drawH > 0) {
          var prev = imageDrawnSizes.get(ref.num);
          if (!prev) {
            imageDrawnSizes.set(ref.num, { w: drawW, h: drawH });
          } else {
            imageDrawnSizes.set(ref.num, {
              w: Math.max(prev.w, drawW),
              h: Math.max(prev.h, drawH)
            });
          }
        }
      }
    }

    async function walkNode(ref, inheritedResources) {
      if (!isRef(ref) || visitedPages.has(ref.num)) return;
      visitedPages.add(ref.num);
      var node = resolveObj(doc, ref);
      if (!isDict(node)) return;
      var type = dictGet(node, 'Type');
      var res = resolveObj(doc, dictGet(node, 'Resources')) || inheritedResources;

      if (isName(type, 'Pages') || dictGet(node, 'Kids')) {
        var kids = resolveObj(doc, dictGet(node, 'Kids'));
        if (Array.isArray(kids)) {
          for (var i = 0; i < kids.length; i++) {
            await walkNode(kids[i], res);
          }
        }
        return;
      }

      if (isName(type, 'Page') || dictGet(node, 'Contents') !== undefined) {
        pageCount++;
        if (pageCount === 1) {
          var mb = resolveObj(doc, dictGet(node, 'MediaBox'));
          if (Array.isArray(mb) && mb.length >= 4) {
            var pw = Math.abs(Number(mb[2]) - Number(mb[0]));
            var ph = Math.abs(Number(mb[3]) - Number(mb[1]));
            if (pw > 10 && ph > 10) firstPageSize = { w: pw, h: ph };
          }
        }
        var xobj = isDict(res) ? resolveObj(doc, dictGet(res, 'XObject')) : null;
        var contents = dictGet(node, 'Contents');
        var contentRefs = Array.isArray(contents) ? contents : (contents ? [contents] : []);
        for (var c = 0; c < contentRefs.length; c++) {
          var cb = await getContentStreamBytes(contentRefs[c]);
          if (cb) {
            scanContentForCtm(bytesToLatin1(cb, 0, Math.min(cb.length, 524288)), xobj);
          }
        }
      }
    }

    await walkNode(pagesRef, null);
    if (pageCount === 0) {
      doc.objects.forEach(function (obj) {
        if (isDict(obj.value) && isName(dictGet(obj.value, 'Type'), 'Page')) pageCount++;
      });
    }
    return {
      pageCount: Math.max(1, pageCount),
      firstPageSize: firstPageSize,
      imageDrawnSizes: imageDrawnSizes
    };
  }

  /* ========================================================================
     Image XObject Decoder & Browser Canvas Transcoder
     ======================================================================== */
  function getSingleFilterName(dict) {
    var f = dictGet(dict, 'Filter');
    if (!f) return '';
    if (isName(f)) return f.value;
    if (Array.isArray(f) && f.length === 1 && isName(f[0])) return f[0].value;
    if (Array.isArray(f) && f.length > 1) return '__MULTI__';
    return '';
  }

  function resolveColorSpaceInfo(doc, csVal) {
    var cs = resolveObj(doc, csVal);
    if (isName(cs)) {
      if (cs.value === 'DeviceRGB' || cs.value === 'CalRGB') return { kind: 'rgb', channels: 3 };
      if (cs.value === 'DeviceGray' || cs.value === 'CalGray') return { kind: 'gray', channels: 1 };
      return { kind: 'unsupported', channels: 0 };
    }
    if (Array.isArray(cs) && cs.length >= 2 && isName(cs[0])) {
      var tag = cs[0].value;
      if (tag === 'CalRGB') return { kind: 'rgb', channels: 3 };
      if (tag === 'CalGray') return { kind: 'gray', channels: 1 };
      if (tag === 'ICCBased') {
        var prof = resolveObj(doc, cs[1]);
        var n = isDict(prof) ? dictGet(prof, 'N') : 0;
        if (n === 3) return { kind: 'rgb', channels: 3 };
        if (n === 1) return { kind: 'gray', channels: 1 };
        return { kind: 'unsupported', channels: 0 };
      }
      if (tag === 'Indexed') {
        var baseInfo = resolveColorSpaceInfo(doc, cs[1]);
        if (baseInfo.kind !== 'rgb' && baseInfo.kind !== 'gray') {
          return { kind: 'unsupported', channels: 0 };
        }
        var maxIdx = Number(cs[2]) || 0;
        var lookupVal = cs[3];
        var paletteBytes = null;
        if (isStr(lookupVal)) {
          paletteBytes = lookupVal.bytes;
        } else if (isRef(lookupVal)) {
          var lObj = doc.objects.get(lookupVal.num);
          if (lObj && lObj.stream) {
            paletteBytes = { compressedObj: lObj };
          } else if (lObj && isStr(lObj.value)) {
            paletteBytes = lObj.value.bytes;
          }
        }
        return {
          kind: 'indexed',
          baseKind: baseInfo.kind,
          baseChannels: baseInfo.channels,
          maxIdx: maxIdx,
          paletteSource: paletteBytes
        };
      }
    }
    return { kind: 'unsupported', channels: 0 };
  }

  async function resolvePaletteBytes(csInfo) {
    if (!csInfo.paletteSource) return null;
    if (csInfo.paletteSource instanceof Uint8Array) return csInfo.paletteSource;
    if (csInfo.paletteSource.compressedObj) {
      var obj = csInfo.paletteSource.compressedObj;
      var f = isDict(obj.value) ? getSingleFilterName(obj.value) : '';
      if (f === 'FlateDecode') {
        return await inflateBytes(obj.stream);
      }
      return obj.stream;
    }
    return null;
  }

  function decodeRawPixelsToRgba(raw, width, height, bpc, csInfo, palette) {
    var pixelCount = width * height;
    var rgba = new Uint8ClampedArray(pixelCount * 4);

    if (csInfo.kind === 'indexed') {
      if (!palette) return null;
      var bc = csInfo.baseChannels;
      var bitPos = 0;
      var mask = (1 << bpc) - 1;
      for (var p = 0; p < pixelCount; p++) {
        var idx = 0;
        if (bpc === 8) {
          idx = raw[p] || 0;
        } else {
          var byteIdx = bitPos >> 3;
          var shift = 8 - bpc - (bitPos & 7);
          idx = ((raw[byteIdx] || 0) >> shift) & mask;
          bitPos += bpc;
          if ((p + 1) % width === 0 && (bitPos & 7) !== 0) {
            bitPos = (bitPos + 7) & ~7;
          }
        }
        var palOff = idx * bc;
        if (bc === 3) {
          rgba[p * 4] = palette[palOff] || 0;
          rgba[p * 4 + 1] = palette[palOff + 1] || 0;
          rgba[p * 4 + 2] = palette[palOff + 2] || 0;
        } else {
          var g = palette[palOff] || 0;
          rgba[p * 4] = g;
          rgba[p * 4 + 1] = g;
          rgba[p * 4 + 2] = g;
        }
        rgba[p * 4 + 3] = 255;
      }
      return rgba;
    }

    if (bpc !== 8) {
      // Support 1/2/4-bit Gray
      if (csInfo.kind === 'gray' && (bpc === 1 || bpc === 2 || bpc === 4)) {
        var bPos = 0;
        var gMask = (1 << bpc) - 1;
        var scaleVal = 255 / gMask;
        for (var gp = 0; gp < pixelCount; gp++) {
          var by = bPos >> 3;
          var sh = 8 - bpc - (bPos & 7);
          var gv = Math.round((((raw[by] || 0) >> sh) & gMask) * scaleVal);
          rgba[gp * 4] = gv;
          rgba[gp * 4 + 1] = gv;
          rgba[gp * 4 + 2] = gv;
          rgba[gp * 4 + 3] = 255;
          bPos += bpc;
          if ((gp + 1) % width === 0 && (bPos & 7) !== 0) {
            bPos = (bPos + 7) & ~7;
          }
        }
        return rgba;
      }
      return null;
    }

    if (csInfo.kind === 'rgb') {
      var expectedRgb = pixelCount * 3;
      if (raw.length < expectedRgb) return null;
      for (var i = 0; i < pixelCount; i++) {
        rgba[i * 4] = raw[i * 3];
        rgba[i * 4 + 1] = raw[i * 3 + 1];
        rgba[i * 4 + 2] = raw[i * 3 + 2];
        rgba[i * 4 + 3] = 255;
      }
      return rgba;
    }

    if (csInfo.kind === 'gray') {
      if (raw.length < pixelCount) return null;
      for (var j = 0; j < pixelCount; j++) {
        var gr = raw[j];
        rgba[j * 4] = gr;
        rgba[j * 4 + 1] = gr;
        rgba[j * 4 + 2] = gr;
        rgba[j * 4 + 3] = 255;
      }
      return rgba;
    }

    return null;
  }

  function createCanvas2d(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') {
      var oc = new OffscreenCanvas(w, h);
      return { canvas: oc, ctx: oc.getContext('2d') };
    }
    if (typeof document !== 'undefined') {
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return { canvas: c, ctx: c.getContext('2d') };
    }
    return null;
  }

  async function canvasToJpegBytes(canvas, quality) {
    var q = Math.max(0.08, Math.min(0.95, quality));
    if (typeof canvas.convertToBlob === 'function') {
      var b1 = await canvas.convertToBlob({ type: 'image/jpeg', quality: q });
      return new Uint8Array(await b1.arrayBuffer());
    }
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) return reject(new Error('Canvas JPEG export failed.'));
        blob.arrayBuffer().then(function (buf) {
          resolve(new Uint8Array(buf));
        }, reject);
      }, 'image/jpeg', q);
    });
  }

  function applyGrayscaleToImageData(ctx, w, h) {
    var imgData = ctx.getImageData(0, 0, w, h);
    var d = imgData.data;
    for (var i = 0; i < d.length; i += 4) {
      var lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  async function decodeImageCandidate(doc, obj, imageDrawnSizes, customTranscoder) {
    var d = obj.value;
    if (!isDict(d) || !obj.stream || obj.stream.length === 0) return null;
    if (!isName(dictGet(d, 'Subtype'), 'Image')) return null;
    if (dictGet(d, 'ImageMask') === true) return null;

    var w = dictGet(d, 'Width');
    var h = dictGet(d, 'Height');
    if (typeof w !== 'number' || typeof h !== 'number' || w < 4 || h < 4) return null;

    var filterName = getSingleFilterName(d);
    if (filterName === 'CCITTFaxDecode' || filterName === 'JBIG2Decode' ||
        filterName === 'JPXDecode' || filterName === '__MULTI__') {
      return null;
    }

    var csInfo = resolveColorSpaceInfo(doc, dictGet(d, 'ColorSpace'));
    if (csInfo.kind === 'unsupported') return null;

    var hasMask = dictGet(d, 'SMask') !== undefined || dictGet(d, 'Mask') !== undefined;
    var drawn = imageDrawnSizes.get(obj.num) || null;
    var bpc = Number(dictGet(d, 'BitsPerComponent')) || 8;

    if (filterName === 'DCTDecode') {
      if (customTranscoder) {
        return {
          objNum: obj.num,
          origW: w,
          origH: h,
          origBytes: obj.stream,
          hasMask: hasMask,
          drawn: drawn,
          kind: 'jpeg',
          bitmap: obj.stream,
          rgba: null
        };
      }
      if (typeof createImageBitmap !== 'function') return null;
      try {
        var bmp = await createImageBitmap(new Blob([obj.stream], { type: 'image/jpeg' }));
        return {
          objNum: obj.num,
          origW: bmp.width || w,
          origH: bmp.height || h,
          origBytes: obj.stream,
          hasMask: hasMask,
          drawn: drawn,
          kind: 'jpeg',
          bitmap: bmp,
          rgba: null
        };
      } catch (e) {
        return null;
      }
    }

    if (filterName === 'FlateDecode' || filterName === '') {
      try {
        var raw = filterName === 'FlateDecode' ? await inflateBytes(obj.stream) : obj.stream;
        var dp = dictGet(d, 'DecodeParms');
        if (Array.isArray(dp)) dp = dp[0];
        if (isDict(dp)) {
          var cols = dictGet(dp, 'Columns') || w;
          var colors = dictGet(dp, 'Colors') || (csInfo.kind === 'indexed' ? 1 : csInfo.channels);
          var dpBpc = dictGet(dp, 'BitsPerComponent') || bpc;
          raw = decodePredictor(raw, dictGet(dp, 'Predictor') || 1, cols, colors, dpBpc);
        }
        var palette = csInfo.kind === 'indexed' ? await resolvePaletteBytes(csInfo) : null;
        var rgba = decodeRawPixelsToRgba(raw, w, h, bpc, csInfo, palette);
        if (!rgba) return null;

        var srcCanvas = null;
        if (!customTranscoder) {
          var pair = createCanvas2d(w, h);
          if (!pair || !pair.ctx) return null;
          var imgData = typeof ImageData !== 'undefined'
            ? new ImageData(rgba, w, h)
            : pair.ctx.createImageData(w, h);
          if (!imgData.data.set) {
            imgData.data.set(rgba);
          } else if (typeof ImageData === 'undefined') {
            imgData.data.set(rgba);
          }
          pair.ctx.putImageData(imgData, 0, 0);
          srcCanvas = pair.canvas;
        }

        return {
          objNum: obj.num,
          origW: w,
          origH: h,
          origBytes: obj.stream,
          hasMask: hasMask,
          drawn: drawn,
          kind: 'rgba',
          bitmap: srcCanvas,
          rgba: rgba
        };
      } catch (e) {
        return null;
      }
    }

    return null;
  }

  function computeTargetImageDims(cand, maxDpi, forceScale) {
    if (cand.hasMask) {
      return { w: cand.origW, h: cand.origH };
    }
    var scale = 1;
    if (typeof forceScale === 'number' && forceScale > 0 && forceScale < 1) {
      scale = forceScale;
    }
    if (maxDpi && maxDpi > 0) {
      var dpiScale = 1;
      if (cand.drawn && cand.drawn.w > 8 && cand.drawn.h > 8) {
        var effDpiX = cand.origW / (cand.drawn.w / 72);
        var effDpiY = cand.origH / (cand.drawn.h / 72);
        var effDpi = Math.max(effDpiX, effDpiY);
        if (effDpi > maxDpi) {
          dpiScale = maxDpi / effDpi;
        }
      } else {
        // Fallback: assume A4-ish span (~8.27 in) for full-width scans
        var maxPx = Math.round(maxDpi * 8.27);
        var maxDim = Math.max(cand.origW, cand.origH);
        if (maxDim > maxPx) {
          dpiScale = maxPx / maxDim;
        }
      }
      scale = Math.min(scale, dpiScale);
    }
    var tw = Math.max(16, Math.round(cand.origW * scale));
    var th = Math.max(16, Math.round(cand.origH * scale));
    if (tw > cand.origW) tw = cand.origW;
    if (th > cand.origH) th = cand.origH;
    return { w: tw, h: th };
  }

  async function encodeCandidateJpeg(cand, targetW, targetH, quality, grayscale, customTranscoder) {
    if (customTranscoder) {
      return await customTranscoder({
        kind: cand.kind,
        origW: cand.origW,
        origH: cand.origH,
        targetW: targetW,
        targetH: targetH,
        quality: quality,
        grayscale: grayscale,
        origBytes: cand.origBytes,
        rgba: cand.rgba
      });
    }
    var pair = createCanvas2d(targetW, targetH);
    if (!pair || !pair.ctx) return null;
    pair.ctx.fillStyle = '#ffffff';
    pair.ctx.fillRect(0, 0, targetW, targetH);
    pair.ctx.drawImage(cand.bitmap, 0, 0, targetW, targetH);
    if (grayscale) {
      applyGrayscaleToImageData(pair.ctx, targetW, targetH);
    }
    return await canvasToJpegBytes(pair.canvas, quality);
  }

  function releaseCandidate(cand) {
    if (cand && cand.kind === 'jpeg' && cand.bitmap && typeof cand.bitmap.close === 'function') {
      try { cand.bitmap.close(); } catch (e) {}
    }
    cand.bitmap = null;
    cand.rgba = null;
  }

  /* ========================================================================
     Clean PDF Builder (Metadata Strip + Content Deflation + Image Patches)
     ======================================================================== */
  function pad10(num) {
    var s = String(Math.max(0, Math.floor(num)));
    while (s.length < 10) s = '0' + s;
    return s;
  }

  async function prepareBaseObjects(doc, opts) {
    var stripMeta = opts.stripMetadata !== false;
    var compressStreams = opts.compressStreams !== false;

    var skipObjs = new Set();
    var patchedDicts = new Map();
    var deflatedStreams = new Map();
    var strippedBytes = 0;

    doc.objects.forEach(function (obj, num) {
      if (isDict(obj.value)) {
        var t = dictGet(obj.value, 'Type');
        if (isName(t, 'ObjStm') || isName(t, 'XRef')) {
          skipObjs.add(num);
          return;
        }
        if (stripMeta && isName(t, 'Metadata')) {
          skipObjs.add(num);
          strippedBytes += obj.stream ? obj.stream.length : 128;
          return;
        }
      }
    });

    // Strip /Metadata and /PieceInfo from Catalog; /PieceInfo and /Thumb from Pages
    doc.objects.forEach(function (obj, num) {
      if (skipObjs.has(num) || !isDict(obj.value)) return;
      var d = obj.value;
      var modified = false;
      var clone = null;

      function ensureClone() {
        if (!clone) clone = dictClone(d);
        modified = true;
        return clone;
      }

      if (stripMeta) {
        if (dictGet(d, 'Metadata') !== undefined) {
          var mRef = dictGet(d, 'Metadata');
          if (isRef(mRef) && doc.objects.has(mRef.num)) {
            var mObj = doc.objects.get(mRef.num);
            if (!skipObjs.has(mRef.num)) {
              strippedBytes += mObj && mObj.stream ? mObj.stream.length : 128;
              skipObjs.add(mRef.num);
            }
          }
          dictDel(ensureClone(), 'Metadata');
        }
        if (dictGet(d, 'PieceInfo') !== undefined) {
          dictDel(ensureClone(), 'PieceInfo');
        }
        if (dictGet(d, 'Thumb') !== undefined) {
          var tRef = dictGet(d, 'Thumb');
          if (isRef(tRef) && doc.objects.has(tRef.num) && !skipObjs.has(tRef.num)) {
            var tObj = doc.objects.get(tRef.num);
            strippedBytes += tObj && tObj.stream ? tObj.stream.length : 128;
            skipObjs.add(tRef.num);
          }
          dictDel(ensureClone(), 'Thumb');
        }
      }

      // Losslessly deflate uncompressed non-image streams
      if (compressStreams && obj.stream && obj.stream.length > 64 &&
          !dictGet(d, 'Filter') && !isName(dictGet(d, 'Subtype'), 'Image')) {
        deflatedStreams.set(num, obj.stream);
        ensureClone();
      }

      if (modified) {
        patchedDicts.set(num, clone);
      }
    });

    // Compress queued uncompressed streams asynchronously
    var deflateEntries = Array.from(deflatedStreams.entries());
    for (var i = 0; i < deflateEntries.length; i++) {
      var id = deflateEntries[i][0];
      var raw = deflateEntries[i][1];
      try {
        var comp = await deflateBytes(raw);
        if (comp.length + 24 < raw.length) {
          var pd = patchedDicts.get(id);
          dictSet(pd, 'Filter', makeName('FlateDecode'));
          dictSet(pd, 'Length', comp.length);
          deflatedStreams.set(id, comp);
        } else {
          deflatedStreams.delete(id);
        }
      } catch (e) {
        deflatedStreams.delete(id);
      }
    }

    return {
      skipObjs: skipObjs,
      patchedDicts: patchedDicts,
      deflatedStreams: deflatedStreams,
      strippedBytes: strippedBytes
    };
  }

  function serializeDocument(doc, baseState, imagePatches) {
    var chunks = [];
    var bytePos = 0;

    function pushBytes(u8) {
      chunks.push(u8);
      bytePos += u8.length;
    }

    function pushAscii(str) {
      pushBytes(asciiBytes(str));
    }

    pushBytes(new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a
    ]));

    var maxId = 0;
    doc.objects.forEach(function (_, num) {
      if (num > maxId) maxId = num;
    });

    var offsets = new Array(maxId + 1);
    offsets[0] = -1;

    var sortedIds = Array.from(doc.objects.keys()).sort(function (a, b) { return a - b; });
    for (var i = 0; i < sortedIds.length; i++) {
      var id = sortedIds[i];
      if (baseState.skipObjs.has(id)) continue;
      var obj = doc.objects.get(id);
      var val = baseState.patchedDicts.has(id) ? baseState.patchedDicts.get(id) : obj.value;
      var stream = obj.stream;

      if (imagePatches && imagePatches.has(id)) {
        var patch = imagePatches.get(id);
        var imgDict = dictClone(val);
        dictSet(imgDict, 'Subtype', makeName('Image'));
        dictSet(imgDict, 'Width', patch.w);
        dictSet(imgDict, 'Height', patch.h);
        dictSet(imgDict, 'ColorSpace', makeName('DeviceRGB'));
        dictSet(imgDict, 'BitsPerComponent', 8);
        dictSet(imgDict, 'Filter', makeName('DCTDecode'));
        dictSet(imgDict, 'Length', patch.bytes.length);
        dictDel(imgDict, 'DecodeParms');
        dictDel(imgDict, 'Decode');
        val = imgDict;
        stream = patch.bytes;
      } else if (baseState.deflatedStreams.has(id)) {
        stream = baseState.deflatedStreams.get(id);
      } else if (stream && isDict(val)) {
        // Ensure /Length matches actual stream byte length
        if (dictGet(val, 'Length') !== stream.length) {
          val = dictClone(val);
          dictSet(val, 'Length', stream.length);
        }
      }

      offsets[id] = bytePos;
      pushAscii(id + ' 0 obj\n');
      var valChunks = [];
      serializeValue(val, valChunks);
      for (var vc = 0; vc < valChunks.length; vc++) {
        pushBytes(valChunks[vc]);
      }
      if (stream !== null) {
        pushAscii('\nstream\n');
        pushBytes(stream);
        pushAscii('\nendstream');
      }
      pushAscii('\nendobj\n');
    }

    var xrefOffset = bytePos;
    var size = maxId + 1;
    var xrefLines = ['xref\n0 ' + size + '\n0000000000 65535 f \n'];
    for (var n = 1; n < size; n++) {
      if (typeof offsets[n] === 'number' && offsets[n] >= 0) {
        xrefLines.push(pad10(offsets[n]) + ' 00000 n \n');
      } else {
        xrefLines.push('0000000000 65535 f \n');
      }
    }
    pushAscii(xrefLines.join(''));

    var trailerDict = makeDict();
    dictSet(trailerDict, 'Size', size);
    dictSet(trailerDict, 'Root', doc.rootRef);
    if (isDict(doc.trailer) && isRef(dictGet(doc.trailer, 'Info')) &&
        !baseState.skipObjs.has(dictGet(doc.trailer, 'Info').num)) {
      dictSet(trailerDict, 'Info', dictGet(doc.trailer, 'Info'));
    }

    pushAscii('trailer\n');
    var trChunks = [];
    serializeValue(trailerDict, trChunks);
    for (var tc = 0; tc < trChunks.length; tc++) pushBytes(trChunks[tc]);
    pushAscii('\nstartxref\n' + xrefOffset + '\n%%EOF\n');

    return concatBytes(chunks);
  }

  /* ========================================================================
     Public Compression Entrypoint & Target KB Binary-Search Solver
     ======================================================================== */
  async function compressPdf(inputBytes, options) {
    var opts = options || {};
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var presetId = PRESETS[opts.preset] ? opts.preset : 'balanced';
    var presetCfg = PRESETS[presetId];

    var maxDpi = opts.maxDpi > 0 ? Number(opts.maxDpi) : presetCfg.maxDpi;
    var quality = opts.quality > 0 ? Math.max(0.08, Math.min(0.95, Number(opts.quality))) : presetCfg.quality;
    var grayscale = Boolean(opts.grayscale);
    var stripMetadata = opts.stripMetadata !== undefined ? Boolean(opts.stripMetadata) : true;
    var compressStreams = opts.compressStreams !== undefined ? Boolean(opts.compressStreams) : true;
    var targetBytes = Number(opts.targetBytes) > 0
      ? Math.round(Number(opts.targetBytes))
      : (Number(opts.targetKB) > 0 ? Math.round(Number(opts.targetKB) * 1024) : 0);

    onProgress({ phase: 'parse', percent: 10 });
    var doc = await parsePdfDocument(inputBytes);
    var usage = await inspectPagesAndUsage(doc);

    onProgress({ phase: 'analyze', percent: 25 });
    var baseState = await prepareBaseObjects(doc, {
      stripMetadata: stripMetadata,
      compressStreams: compressStreams
    });

    // Decode all compressible raster images once
    var candidates = [];
    var totalImageObjects = 0;
    var objEntries = Array.from(doc.objects.values());
    for (var i = 0; i < objEntries.length; i++) {
      var o = objEntries[i];
      if (!baseState.skipObjs.has(o.num) && isDict(o.value) && isName(dictGet(o.value, 'Subtype'), 'Image')) {
        totalImageObjects++;
        var cand = await decodeImageCandidate(doc, o, usage.imageDrawnSizes, opts.imageTranscoder);
        if (cand) candidates.push(cand);
      }
    }

    async function renderWithParams(dpiVal, qVal, scaleOverride) {
      var patches = new Map();
      var recompressed = 0;
      for (var c = 0; c < candidates.length; c++) {
        var cand = candidates[c];
        var dims = computeTargetImageDims(cand, dpiVal, scaleOverride);
        var jpegBytes = await encodeCandidateJpeg(
          cand,
          dims.w,
          dims.h,
          qVal,
          grayscale,
          opts.imageTranscoder
        );
        if (jpegBytes && jpegBytes.length > 0 && jpegBytes.length < cand.origBytes.length) {
          patches.set(cand.objNum, { w: dims.w, h: dims.h, bytes: jpegBytes });
          recompressed++;
        }
      }
      var pdfBytes = serializeDocument(doc, baseState, patches);
      return { pdfBytes: pdfBytes, recompressed: recompressed };
    }

    var finalBytes = null;
    var recompressedCount = 0;
    var warning = null;
    var targetMet = true;

    try {
      if (targetBytes > 0) {
        onProgress({ phase: 'solve', percent: 45 });
        // Step 1: check lossless baseline
        var baselineBytes = serializeDocument(doc, baseState, null);
        if (baselineBytes.length <= targetBytes) {
          finalBytes = baselineBytes;
          targetMet = true;
        } else if (candidates.length === 0) {
          finalBytes = baselineBytes;
          targetMet = false;
          warning = 'VECTOR_ONLY_NO_IMAGES';
        } else {
          // Step 2: binary search across DPI/scale ladder + JPEG quality
          var dpiLadder = [maxDpi > 0 ? maxDpi : 200, 150, 110, 80, 55, 38, 26];
          var scaleLadder = [1, 1, 0.88, 0.68, 0.48, 0.32, 0.18];
          var bestUnder = null;
          var smallestOver = { pdfBytes: baselineBytes, recompressed: 0 };

          for (var dIdx = 0; dIdx < dpiLadder.length; dIdx++) {
            var curDpi = dpiLadder[dIdx];
            var curScale = scaleLadder[dIdx];
            var lowTest = await renderWithParams(curDpi, 0.12, curScale);
            if (lowTest.pdfBytes.length < smallestOver.pdfBytes.length) {
              smallestOver = lowTest;
            }
            if (lowTest.pdfBytes.length > targetBytes) {
              // Even q=0.12 at this DPI is too big -> drop down a DPI tier
              onProgress({ phase: 'solve', percent: 45 + Math.round(((dIdx + 1) / dpiLadder.length) * 40) });
              continue;
            }
            // Binary search quality [0.12 .. 0.92] at this DPI tier to maximize quality <= targetBytes
            var lo = 0.12;
            var hi = 0.92;
            bestUnder = lowTest;
            for (var step = 0; step < 7; step++) {
              var mid = (lo + hi) / 2;
              var attempt = await renderWithParams(curDpi, mid, curScale);
              if (attempt.pdfBytes.length <= targetBytes) {
                bestUnder = attempt;
                lo = mid;
              } else {
                hi = mid;
              }
            }
            break;
          }

          if (bestUnder) {
            finalBytes = bestUnder.pdfBytes;
            recompressedCount = bestUnder.recompressed;
            targetMet = true;
          } else {
            finalBytes = smallestOver.pdfBytes;
            recompressedCount = smallestOver.recompressed;
            targetMet = false;
            warning = 'TARGET_TOO_SMALL';
          }
        }
      } else {
        onProgress({ phase: 'compress', percent: 60 });
        var pass = await renderWithParams(maxDpi, quality, 1);
        finalBytes = pass.pdfBytes;
        recompressedCount = pass.recompressed;
        // If preset yielded slightly larger file (already hyper-optimized PDF), try lossless baseline
        if (finalBytes.length > doc.originalSize) {
          var lossless = serializeDocument(doc, baseState, null);
          if (lossless.length < finalBytes.length) {
            finalBytes = lossless;
            recompressedCount = 0;
          }
        }
      }
    } finally {
      for (var r = 0; r < candidates.length; r++) {
        releaseCandidate(candidates[r]);
      }
    }

    onProgress({ phase: 'done', percent: 100 });

    var origSize = doc.originalSize;
    var newSize = finalBytes.length;
    var savedBytes = origSize - newSize;
    var savedPercent = origSize > 0 ? Math.round((savedBytes / origSize) * 100) : 0;

    return {
      bytes: finalBytes,
      blob: makeBlob(finalBytes, 'application/pdf'),
      originalBytes: origSize,
      compressedBytes: newSize,
      savedBytes: savedBytes,
      savedPercent: savedPercent,
      pageCount: usage.pageCount,
      firstPageSize: usage.firstPageSize,
      imageCount: totalImageObjects,
      compressibleImages: candidates.length,
      recompressedImages: recompressedCount,
      strippedMetadataBytes: baseState.strippedBytes,
      preset: presetId,
      targetBytes: targetBytes,
      targetMet: targetMet,
      warning: warning
    };
  }

  /* ========================================================================
     Pure-JS CRC32 & Store ZIP Builder (Zero Dependencies)
     ======================================================================== */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function writeU16LE(buf, off, val) {
    buf[off] = val & 0xff;
    buf[off + 1] = (val >>> 8) & 0xff;
  }

  function writeU32LE(buf, off, val) {
    buf[off] = val & 0xff;
    buf[off + 1] = (val >>> 8) & 0xff;
    buf[off + 2] = (val >>> 16) & 0xff;
    buf[off + 3] = (val >>> 24) & 0xff;
  }

  function dosDateTime(date) {
    var d = date instanceof Date ? date : new Date();
    var year = Math.max(1980, d.getFullYear());
    var dosTime = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
    var dosDate = (((year - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
    return { time: dosTime, date: dosDate };
  }

  function buildZipBytes(entries) {
    var list = Array.isArray(entries) ? entries : [];
    var dt = dosDateTime(new Date());
    var localParts = [];
    var cdParts = [];
    var offset = 0;
    var usedNames = Object.create(null);

    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var rawName = String(item.name || ('file-' + (i + 1) + '.pdf'));
      if (usedNames[rawName]) {
        var dot = rawName.lastIndexOf('.');
        rawName = dot > 0
          ? rawName.slice(0, dot) + '-' + (i + 1) + rawName.slice(dot)
          : rawName + '-' + (i + 1);
      }
      usedNames[rawName] = true;

      var nameBytes = encodeUtf8(rawName);
      var data = toUint8Array(item.bytes);
      var crc = crc32(data);
      var size = data.length >>> 0;

      var lfh = new Uint8Array(30 + nameBytes.length);
      writeU32LE(lfh, 0, 0x04034b50);
      writeU16LE(lfh, 4, 20);
      writeU16LE(lfh, 6, 0x0800);
      writeU16LE(lfh, 8, 0);
      writeU16LE(lfh, 10, dt.time);
      writeU16LE(lfh, 12, dt.date);
      writeU32LE(lfh, 14, crc);
      writeU32LE(lfh, 18, size);
      writeU32LE(lfh, 22, size);
      writeU16LE(lfh, 26, nameBytes.length);
      writeU16LE(lfh, 28, 0);
      lfh.set(nameBytes, 30);

      localParts.push(lfh, data);

      var cdh = new Uint8Array(46 + nameBytes.length);
      writeU32LE(cdh, 0, 0x02014b50);
      writeU16LE(cdh, 4, 20);
      writeU16LE(cdh, 6, 20);
      writeU16LE(cdh, 8, 0x0800);
      writeU16LE(cdh, 10, 0);
      writeU16LE(cdh, 12, dt.time);
      writeU16LE(cdh, 14, dt.date);
      writeU32LE(cdh, 16, crc);
      writeU32LE(cdh, 20, size);
      writeU32LE(cdh, 24, size);
      writeU16LE(cdh, 28, nameBytes.length);
      writeU16LE(cdh, 30, 0);
      writeU16LE(cdh, 32, 0);
      writeU16LE(cdh, 34, 0);
      writeU16LE(cdh, 36, 0);
      writeU32LE(cdh, 38, 0);
      writeU32LE(cdh, 42, offset >>> 0);
      cdh.set(nameBytes, 46);

      cdParts.push(cdh);
      offset += lfh.length + data.length;
    }

    var cdSize = 0;
    for (var j = 0; j < cdParts.length; j++) cdSize += cdParts[j].length;

    var eocd = new Uint8Array(22);
    writeU32LE(eocd, 0, 0x06054b50);
    writeU16LE(eocd, 4, 0);
    writeU16LE(eocd, 6, 0);
    writeU16LE(eocd, 8, list.length);
    writeU16LE(eocd, 10, list.length);
    writeU32LE(eocd, 12, cdSize >>> 0);
    writeU32LE(eocd, 16, offset >>> 0);
    writeU16LE(eocd, 20, 0);

    return concatBytes(localParts.concat(cdParts, [eocd]));
  }

  function buildZipBlob(entries) {
    return makeBlob(buildZipBytes(entries), 'application/zip');
  }

  /**
   * Extract lightweight page count + first embedded image preview data for UI canvases.
   */
  async function extractPreviewData(inputBytes) {
    var doc = await parsePdfDocument(inputBytes);
    var usage = await inspectPagesAndUsage(doc);
    var firstImg = null;
    var objs = Array.from(doc.objects.values());
    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      if (!isDict(o.value) || !o.stream || !isName(dictGet(o.value, 'Subtype'), 'Image')) continue;
      if (dictGet(o.value, 'ImageMask') === true) continue;
      var w = dictGet(o.value, 'Width');
      var h = dictGet(o.value, 'Height');
      if (typeof w !== 'number' || typeof h !== 'number' || w < 4 || h < 4) continue;
      var filterName = getSingleFilterName(o.value);
      if (filterName === 'DCTDecode') {
        firstImg = { kind: 'jpeg', width: w, height: h, bytes: o.stream };
        break;
      }
      if (filterName === 'FlateDecode' || filterName === '') {
        var csInfo = resolveColorSpaceInfo(doc, dictGet(o.value, 'ColorSpace'));
        if (csInfo.kind !== 'unsupported') {
          try {
            var raw = filterName === 'FlateDecode' ? await inflateBytes(o.stream) : o.stream;
            var bpc = Number(dictGet(o.value, 'BitsPerComponent')) || 8;
            var dp = dictGet(o.value, 'DecodeParms');
            if (Array.isArray(dp)) dp = dp[0];
            if (isDict(dp)) {
              raw = decodePredictor(
                raw,
                dictGet(dp, 'Predictor') || 1,
                dictGet(dp, 'Columns') || w,
                dictGet(dp, 'Colors') || (csInfo.kind === 'indexed' ? 1 : csInfo.channels),
                dictGet(dp, 'BitsPerComponent') || bpc
              );
            }
            var palette = csInfo.kind === 'indexed' ? await resolvePaletteBytes(csInfo) : null;
            var rgba = decodeRawPixelsToRgba(raw, w, h, bpc, csInfo, palette);
            if (rgba) {
              firstImg = { kind: 'rgba', width: w, height: h, rgba: rgba };
              break;
            }
          } catch (e) {}
        }
      }
    }
    return {
      pageCount: usage.pageCount,
      firstPageSize: usage.firstPageSize,
      firstImage: firstImg
    };
  }

  return {
    PRESETS: PRESETS,
    PdfEngineError: PdfEngineError,
    parsePdfDocument: parsePdfDocument,
    inspectPdf: extractPreviewData,
    compressPdf: compressPdf,
    deflateBytes: deflateBytes,
    inflateBytes: inflateBytes,
    decodePredictor: decodePredictor,
    crc32: crc32,
    buildZipBytes: buildZipBytes,
    buildZipBlob: buildZipBlob
  };
});
