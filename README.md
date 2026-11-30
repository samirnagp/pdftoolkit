# Home page + tools.js update (Word to Excel, HTML to PDF)

Copy into the pdftoolkit repo (replace the old files):
  index.html                   (home page: two new cards, menu, drawer and footer links)
  assets/tools.js              (two new tools, with their server route, file types and page-size option)
  word-to-excel/index.html     (no longer loads assets/new-tools.js)
  html-to-pdf/index.html       (no longer loads assets/new-tools.js)
Then add the two lines in sitemap-add.xml to sitemap.xml. You can delete assets/new-tools.js.

DO NOT run build_pages.py: it rewrites index.html, assets/tools.js, every tool page and sitemap.xml from the old
templates, which would undo the new home page, the logo and these two tools.
