const express = require('express');
const puppeteer = require('puppeteer');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

let browser;

async function getBrowser() {
  if (!browser || !browser.isConnected()) {
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--no-zygote',
        '--single-process'
      ]
    });
  }
  return browser;
}

app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('X-Frame-Options', 'ALLOWALL');
  next();
});

// Serve the main site
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Proxy a game by ID
app.get('/game/:gameId', async (req, res) => {
  const gameId = req.params.gameId;
  const url = `https://play.fancade.com/${gameId}?max_w=999999&max_h=9999999&istart=1`;
  const proxyBase = `${req.protocol}://${req.get('host')}`;

  try {
    const b = await getBrowser();
    const page = await b.newPage();
    await page.setViewport({ width: 900, height: 600 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36');
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
    let content = await page.content();
    await page.close();

    // Rewrite fancade URLs to go through this proxy
    content = content.replace(/(src|href)=["'](https?:\/\/[^"']+)["']/g, function(match, attr, absUrl) {
      if (absUrl.indexOf('fancade.com') !== -1) {
        return attr + '="' + proxyBase + '/res?url=' + encodeURIComponent(absUrl) + '"';
      }
      return match;
    });

    // Remove X-Frame-Options from the content
    content = content.replace(/<meta[^>]*x-frame-options[^>]*>/gi, '');

    res.setHeader('Content-Type', 'text/html');
    res.setHeader('X-Frame-Options', 'ALLOWALL');
    res.send(content);
  } catch (err) {
    res.status(500).send('<p style="color:red;font-family:sans-serif;padding:20px;">Error loading game: ' + err.message + '</p>');
  }
});

// Proxy a resource URL
app.get('/res', async (req, res) => {
  const url = req.query.url;
  if (!url) return res.status(400).send('No URL');
  try {
    const b = await getBrowser();
    const page = await b.newPage();
    const response = await page.goto(url, { waitUntil: 'load', timeout: 15000 });
    const buffer = await response.buffer();
    const contentType = response.headers()['content-type'] || 'application/octet-stream';
    await page.close();
    res.setHeader('Content-Type', contentType);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(buffer);
  } catch (err) {
    res.status(500).send('');
  }
});

app.listen(PORT, () => {
  console.log('Server running on port ' + PORT);
});
