
const http = require('http');

const url = 'http://localhost:3000/api/stream?url=' + encodeURIComponent('https://www.youtube.com/shorts/kfgaXJPpf44');

console.log('Fetching:', url);

http.get(url, (res) => {
  console.log('Status:', res.statusCode);
  
  res.on('data', (chunk) => {
    console.log('Received chunk:', chunk.toString());
    // Stop after first chunk to verify it works
    process.exit(0);
  });

  res.on('end', () => {
    console.log('Stream ended');
  });

}).on('error', (e) => {
  console.error('Error:', e);
});
