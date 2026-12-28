#!/usr/bin/env node
"use strict";

// Exercise the exact browser UMD bundle in an isolated VM. No network or browser is needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");
const { TextDecoder, TextEncoder } = require("node:util");
const { webcrypto } = require("node:crypto");

const root = path.join(__dirname, "..");
const bundlePath = path.join(root, "assets/vendor/pdf-lib/pdf-lib.min.js");

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const payload = Buffer.concat([name, data]);
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  checksum.writeUInt32BE(crc32(payload), 0);
  return Buffer.concat([length, payload, checksum]);
}

function makePng() {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);  // width
  ihdr.writeUInt32BE(1, 4);  // height
  ihdr[8] = 8;               // bit depth
  ihdr[9] = 6;               // RGBA
  const scanline = Buffer.from([0, 255, 0, 0, 255]); // filter + opaque red pixel
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(scanline)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

async function main() {
  assert.ok(fs.existsSync(bundlePath), "vendored pdf-lib bundle must exist");
  const sandbox = {
    console,
    Buffer,
    Blob,
    URL,
    TextDecoder,
    TextEncoder,
    crypto: webcrypto,
    setTimeout,
    clearTimeout
  };
  sandbox.self = sandbox;
  vm.runInNewContext(fs.readFileSync(bundlePath, "utf8"), sandbox, {
    filename: "pdf-lib.min.js",
    timeout: 15000
  });

  const PDFLib = sandbox.PDFLib;
  assert.ok(PDFLib && PDFLib.PDFDocument, "UMD bundle must expose window.PDFLib.PDFDocument");

  const doc = await PDFLib.PDFDocument.create();
  doc.setTitle("EasyPDF bundled library regression");
  const page = doc.addPage();
  page.setSize(320, 480);
  page.drawText("EasyPDF local pdf-lib runtime test", {
    x: 24, y: 440, size: 14, color: PDFLib.rgb(0.1, 0.2, 0.3)
  });

  // Use a Uint8Array allocated in the same VM realm as the UMD library.
  const pngBytes = vm.runInContext(
    `Uint8Array.from(${JSON.stringify([...makePng()])})`,
    sandbox
  );
  const image = await doc.embedPng(pngBytes);
  page.drawImage(image, { x: 24, y: 360, width: 24, height: 24 });

  const bytes = await doc.save();
  const pdfBytes = Buffer.from(bytes);
  assert.equal(pdfBytes.subarray(0, 5).toString("ascii"), "%PDF-", "saved file must be a PDF");
  assert.match(pdfBytes.toString("latin1"), /\/Subtype\s*\/Image/,
    "saved PDF must contain the embedded image object");

  const reopened = await PDFLib.PDFDocument.load(bytes);
  assert.equal(reopened.getPageCount(), 1, "saved PDF must reopen with one page");
  assert.equal(reopened.getPages()[0].getWidth(), 320);
  assert.equal(reopened.getPages()[0].getHeight(), 480);
  assert.equal(reopened.getTitle(), "EasyPDF bundled library regression");

  // Exercise the editor-style modify/export/reopen path on an existing PDF.
  reopened.getPages()[0].drawText("Edited after reopening", {
    x: 24, y: 320, size: 12, color: PDFLib.rgb(0.2, 0.1, 0.4)
  });
  const editedBytes = await reopened.save();
  const editedAgain = await PDFLib.PDFDocument.load(editedBytes);
  assert.equal(editedAgain.getPageCount(), 1, "edited PDF must survive a second export and reload");
  assert.equal(editedAgain.getPages()[0].getWidth(), 320);
  assert.equal(editedAgain.getPages()[0].getHeight(), 480);

  console.log("PASS: local pdf-lib UMD runtime; PDF creation; text and PNG insertion; export; reopen; edit existing PDF; second export/reopen.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
