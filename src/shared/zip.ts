// Pembuat arsip ZIP (metode store, tanpa kompresi) tanpa dependensi.
var CRC_TABLE = (function () {
  var table = new Uint32Array(256);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  var crc = 0xffffffff;
  for (var i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function utf8Encode(str: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str);
  }
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      var next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    // Lone surrogates become U+FFFD, matching TextEncoder.
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(out);
}

var WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

function sanitizeSegment(seg: string): string {
  // Characters that are invalid on Windows, plus control characters.
  seg = seg.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_");
  // Windows silently strips trailing dots and spaces.
  seg = seg.replace(/^\s+/, "").replace(/[. ]+$/, "");
  if (seg === "" || seg === "." || seg === "..") return "";
  if (WINDOWS_RESERVED.test(seg)) seg = "_" + seg;
  return seg;
}

// Produces a relative path with no "..", absolute roots, drive letters or
// backslashes, so extracting the archive cannot write outside its folder.
function sanitizeName(name: string): string {
  var parts = String(name).replace(/\\/g, "/").split("/");
  var clean = [];
  for (var i = 0; i < parts.length; i++) {
    var seg = sanitizeSegment(parts[i]!);
    if (seg !== "") clean.push(seg);
  }
  var result = clean.join("/");
  while (utf8Encode(result).length > 0xffff) {
    result = result.slice(0, -1);
  }
  return result || "file";
}

function uniqueName(name: string, used: Record<string, boolean>): string {
  if (!used[name.toLowerCase()]) return name;
  var slash = name.lastIndexOf("/");
  var dot = name.lastIndexOf(".");
  var base = dot > slash + 1 ? name.slice(0, dot) : name;
  var ext = dot > slash + 1 ? name.slice(dot) : "";
  for (var n = 2; ; n++) {
    var candidate = base + " (" + n + ")" + ext;
    if (!used[candidate.toLowerCase()]) return candidate;
  }
}

function dosDateTime(date: Date): {time: number; date: number} {
  var year = date.getFullYear();
  if (year < 1980) return { time: 0, date: (0 << 9) | (1 << 5) | 1 };
  if (year > 2107) year = 2107;
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  };
}

function makeZip(files: Record<string, string>, options?: {date?: Date}): Uint8Array<ArrayBuffer> {
  if (files === null || typeof files !== "object" || Array.isArray(files)) {
    throw new TypeError("makeZip: files harus berupa objek {namaFile: string}");
  }
  var date = options && options.date instanceof Date ? options.date : new Date();
  if (isNaN(date.getTime())) throw new TypeError("makeZip: options.date tidak valid");
  var stamp = dosDateTime(date);

  var keys = Object.keys(files);
  if (keys.length > 0xffff) {
    throw new RangeError("makeZip: terlalu banyak file (maks 65535)");
  }

  var used: Record<string, boolean> = {};
  var entries = [];
  var offset = 0;
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i]!;
    var content = files[key];
    if (typeof content !== "string") {
      throw new TypeError("makeZip: isi file \"" + key + "\" harus string");
    }
    var name = uniqueName(sanitizeName(key), used);
    used[name.toLowerCase()] = true;
    var nameBytes = utf8Encode(name);
    var data = utf8Encode(content);
    entries.push({ nameBytes: nameBytes, data: data, crc: crc32(data), offset: offset });
    offset += 30 + nameBytes.length + data.length;
    if (offset > 0xffffffff) {
      throw new RangeError("makeZip: arsip melebihi 4 GiB (ZIP64 tidak didukung)");
    }
  }

  var centralSize = 0;
  for (i = 0; i < entries.length; i++) centralSize += 46 + entries[i]!.nameBytes.length;

  var out = new Uint8Array(offset + centralSize + 22);
  var view = new DataView(out.buffer);
  var pos = 0;
  var FLAG_UTF8 = 0x0800;

  for (i = 0; i < entries.length; i++) {
    var e = entries[i]!;
    view.setUint32(pos, 0x04034b50, true);
    view.setUint16(pos + 4, 20, true); // version needed
    view.setUint16(pos + 6, FLAG_UTF8, true);
    view.setUint16(pos + 8, 0, true); // method: store
    view.setUint16(pos + 10, stamp.time, true);
    view.setUint16(pos + 12, stamp.date, true);
    view.setUint32(pos + 14, e.crc, true);
    view.setUint32(pos + 18, e.data.length, true);
    view.setUint32(pos + 22, e.data.length, true);
    view.setUint16(pos + 26, e.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    out.set(e.nameBytes, pos + 30);
    out.set(e.data, pos + 30 + e.nameBytes.length);
    pos += 30 + e.nameBytes.length + e.data.length;
  }

  var centralStart = pos;
  for (i = 0; i < entries.length; i++) {
    e = entries[i]!;
    view.setUint32(pos, 0x02014b50, true);
    view.setUint16(pos + 4, 20, true); // version made by
    view.setUint16(pos + 6, 20, true); // version needed
    view.setUint16(pos + 8, FLAG_UTF8, true);
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, stamp.time, true);
    view.setUint16(pos + 14, stamp.date, true);
    view.setUint32(pos + 16, e.crc, true);
    view.setUint32(pos + 20, e.data.length, true);
    view.setUint32(pos + 24, e.data.length, true);
    view.setUint16(pos + 28, e.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true); // extra length
    view.setUint16(pos + 32, 0, true); // comment length
    view.setUint16(pos + 34, 0, true); // disk number
    view.setUint16(pos + 36, 0, true); // internal attrs
    view.setUint32(pos + 38, 0, true); // external attrs
    view.setUint32(pos + 42, e.offset, true);
    out.set(e.nameBytes, pos + 46);
    pos += 46 + e.nameBytes.length;
  }

  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, entries.length, true);
  view.setUint16(pos + 10, entries.length, true);
  view.setUint32(pos + 12, centralSize, true);
  view.setUint32(pos + 16, centralStart, true);
  view.setUint16(pos + 20, 0, true);

  return out;
}

makeZip.crc32 = crc32;
makeZip.sanitizeName = sanitizeName;

export default makeZip;
