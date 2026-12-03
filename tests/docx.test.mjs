/**
 * DOCX ingest regression test.
 *
 * This exists because every `.docx` ingest in the plugin was failing, and nothing
 * caught it. The parser called `mammoth.convertToHtml({ arrayBuffer })` — an option
 * name mammoth's Node build does not accept — so it rejected with "Could not find
 * file in options" for *every* file, valid or not, and the failure looked like a
 * problem with the user's document rather than with the parser. A real `.docx` on
 * disk would have been the nicest fixture in the world to test that against, and it
 * still would not have proved anything, because the bug is not about the file.
 *
 * So the fixture is built here: a minimal but genuinely conformant Office Open XML
 * package, zipped with stored (uncompressed) entries and real CRC-32s. That is the
 * smallest thing mammoth's unzip path will accept, and it exercises the option name,
 * the HTML conversion, the heading mapping, and the tree slicing in one go.
 *
 * Run with:  node tests/docx.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";

import { DocxParser } from "../lib/docindex/ingest/parsers/docx-parser.js";

/**
 * Assemble a zip with stored entries.
 *
 * Deliberately uncompressed: the point is a package mammoth can open, not a
 * compression test, and a stored entry keeps the local-header offsets, sizes, and
 * CRCs trivially derivable.
 */
function buildZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  // Fixed DOS timestamp — a constant keeps the archive byte-stable across runs.
  const dosTime = 0;
  const dosDate = 0x2151; // 2001-01-01

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const crc = crc32(entry.data) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(entry.data.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    chunks.push(local, name, entry.data);

    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(0, 10);
    record.writeUInt16LE(dosTime, 12);
    record.writeUInt16LE(dosDate, 14);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(entry.data.length, 20);
    record.writeUInt32LE(entry.data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE(offset, 42);
    central.push(record, name);

    offset += 30 + name.length + entry.data.length;
  }

  const centralBody = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBody.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...chunks, centralBody, end]);
}

/** A two-heading document, the minimum that proves the hierarchy survives. */
const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Release Notes</w:t></w:r></w:p>
    <w:p><w:r><w:t>The harness is the product, not the model.</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Ingest fixes</w:t></w:r></w:p>
    <w:p><w:r><w:t>DOCX parsing now reaches mammoth's buffer option.</w:t></w:r></w:p>
  </w:body>
</w:document>`;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`;

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "docindex-docx-"));
  const path = join(dir, "release-notes.docx");
  const zip = buildZip([
    { name: "[Content_Types].xml", data: Buffer.from(CONTENT_TYPES, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(ROOT_RELS, "utf8") },
    { name: "word/document.xml", data: Buffer.from(DOCUMENT_XML, "utf8") },
    { name: "word/_rels/document.xml.rels", data: Buffer.from(DOCUMENT_RELS, "utf8") },
  ]);
  await writeFile(path, zip);
  return { path, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

test("a .docx is parsed instead of dying in mammoth's option check", async () => {
  const f = await fixture();
  try {
    const output = await new DocxParser().extract(f.path);

    assert.equal(output.type, "docx");
    // The exact string the bug produced, for a perfectly valid document.
    assert.notEqual(
      JSON.stringify(output).includes("Could not find file in options"),
      true,
      "mammoth must be handed an option it recognises",
    );

    const markdown = output.pages[0].content;
    assert.match(markdown, /^# Release Notes/mu, "heading 1 becomes an ATX header");
    assert.match(markdown, /^## Ingest fixes/mu, "heading 2 keeps its level");
    assert.match(markdown, /The harness is the product/u, "body text survives");
    assert.ok((output.line_count ?? 0) > 4, "the document was actually read");
  } finally {
    await f.cleanup();
  }
});

test("the heading levels reach the tree builder as blocks", async () => {
  const f = await fixture();
  try {
    const output = await new DocxParser().extract(f.path);
    const headings = output.blocks.filter((b) => (b.headingLevel ?? 0) > 0);

    // A block carries its heading line *and* the body under it — the parser slices
    // text between headers — so this asserts the heading is present and levelled,
    // not that the block is only the title.
    const shaped = headings.map((h) => ({ level: h.headingLevel, first: h.text.trim().split("\n")[0] }));
    assert.deepEqual(
      shaped,
      [
        { level: 1, first: "# Release Notes" },
        { level: 2, first: "## Ingest fixes" },
      ],
      "the hierarchy the tree builder needs is preserved",
    );
    assert.match(headings[0].text, /The harness is the product/u, "a section carries its body");
    assert.ok(output.blocks.length >= 2, "the document produced blocks");
  } finally {
    await f.cleanup();
  }
});

test("a missing .docx still reports the path, not a mammoth internals error", async () => {
  const parser = new DocxParser();
  await assert.rejects(
    () => parser.extract(join(tmpdir(), "definitely-not-here-9f3a.docx")),
    /ENOENT|no such file/iu,
    "the read failure should name the file",
  );
});
