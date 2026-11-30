/* Adds Word to Excel and HTML to PDF to the EasyPDF engine WITHOUT editing tools.js or easypdf.js.
   Load it right after /assets/tools.js and before /assets/easypdf.js. Safe to load twice. */
(function () {
  var M = window.TOOLS_META;
  if (!Array.isArray(M)) return;
  var by = function (id) { for (var i = 0; i < M.length; i++) if (M[i].id === id) return M[i]; };
  var add = function (t) { if (!by(t.id)) M.push(t); };
  var excel = by('p2x') || by('x2p') || {};      // borrow group and icon from existing tools
  var word = by('w2p') || by('p2w') || {};
  var grp = excel.g || 'convert';
  add({ id: 'w2x', name: 'Word to Excel', short: 'Tables from Word into XLSX.', g: grp, ic: excel.ic, cta: 'Convert to Excel',
        kw: 'word docx tables spreadsheet xlsx', srv: 'word-to-excel', ext: ['docx', 'doc', 'odt', 'rtf'] });
  add({ id: 'h2p', name: 'HTML to PDF', short: 'Upload an HTML file, get a PDF.', g: word.g || grp, ic: word.ic, cta: 'Convert to PDF',
        kw: 'html web page convert pdf', srv: 'html-to-pdf', ext: ['html', 'htm'],
        opts: [{ id: 'hpg', name: 'page', label: 'Page size', type: 'select', choices: [['A4', 'A4'], ['Letter', 'Letter']], def: 'A4' }] });
})();
