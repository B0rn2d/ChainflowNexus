// server.js
const http = require('http');
const fs = require('fs');
const path = require('path');

const server = http.createServer((req, res) => {
  // 将请求路径转换为本地文件路径
  let filePath = path.join(__dirname, req.url === '/' ? 'marketplace.html' : req.url);

  // 简单防止路径穿越（安全）
  if (!filePath.startsWith(__dirname + path.sep)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  // 读取文件并返回
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
    } else {
      // 自动设置 Content-Type（简单版）
      const ext = path.extname(filePath).toLowerCase();
      const contentType = 
        ext === '.html' ? 'text/html; charset=utf-8' :
        ext === '.js'   ? 'application/javascript; charset=utf-8' :
        ext === '.css'  ? 'text/css; charset=utf-8' :
        'application/octet-stream';

      res.writeHead(200, { 'Content-Type': contentType });
      res.end(data);
    }
  });
});

server.listen(3001, () => {
  console.log('Server running at http://localhost:3001/');
});