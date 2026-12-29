// tiny static server for the EmbedMaster bridge test (dev only)
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = __dirname;
const port = 4173;
http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url || "/").split("?")[0]).replace(/^\/+/, "");
  const f = path.join(root, rel || "em-bridge-test.html");
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404); res.end("not found: " + rel); return; }
    const ext = path.extname(f);
    const type = ext === ".html" ? "text/html; charset=utf-8" : ext === ".js" ? "text/javascript" : "application/octet-stream";
    res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
    res.end(buf);
  });
}).listen(port, () => console.log("serving " + root + " on http://localhost:" + port));
