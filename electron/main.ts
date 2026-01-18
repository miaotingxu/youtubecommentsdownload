
import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import { YouTubeCommentService } from './commentService';
import { SessionData } from './types';

let mainWindow: BrowserWindow | null;
let stopFlag = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  const startUrl = process.env.ELECTRON_START_URL || `file://${path.join(__dirname, '../web/out/index.html')}`;
  
  // In dev mode, we wait for Next.js to start
  if (process.env.ELECTRON_START_URL) {
      mainWindow.loadURL(startUrl);
      mainWindow.webContents.openDevTools();
  } else {
      mainWindow.loadURL(startUrl);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});

// IPC Handlers
ipcMain.on('start-crawl', async (event, url) => {
  stopFlag = false;
  
  try {
    // Extract video ID
    let videoId = '';
    try {
      const urlObj = new URL(url);
      if (urlObj.hostname.includes('youtube.com')) {
        if (urlObj.pathname.startsWith('/shorts/')) {
          videoId = urlObj.pathname.split('/')[2];
        } else {
          videoId = urlObj.searchParams.get('v') || '';
        }
      } else if (urlObj.hostname.includes('youtu.be')) {
        videoId = urlObj.pathname.slice(1);
      }
    } catch (e) {
      event.sender.send('error', 'Invalid URL');
      return;
    }

    if (!videoId) {
      event.sender.send('error', 'Could not extract Video ID');
      return;
    }

    const sessionData = await YouTubeCommentService.initialize(videoId);

    if (!sessionData) {
      event.sender.send('error', 'Comments disabled or not found');
      return;
    }

    event.sender.send('init', { videoId });

    let currentSession: SessionData = sessionData;

    while (currentSession.continuation && !stopFlag) {
       // Random delay 500ms - 1500ms
       const delay = Math.floor(Math.random() * (1500 - 500 + 1) + 500);
       await new Promise(r => setTimeout(r, delay));

       try {
           if (stopFlag) break;

           const result = await YouTubeCommentService.getNextBatch(videoId, currentSession);
           
           if (result.comments.length > 0) {
               event.sender.send('batch', result.comments);
           }

           if (!result.nextContinuation && result.comments.length === 0) {
               break;
           }

           currentSession = {
               ...currentSession,
               continuation: result.nextContinuation
           };
       } catch (err: any) {
           console.error('Batch fetch error:', err);
           // Retry logic is inside getNextBatch, so if it throws, it's a real error
           event.sender.send('error', 'Error fetching batch: ' + err.message);
           break;
       }
    }

    if (!stopFlag) {
        event.sender.send('done');
    }

  } catch (error: any) {
    console.error('Main process error:', error);
    event.sender.send('error', error.message || 'Unknown error');
  }
});

ipcMain.on('stop-crawl', () => {
  stopFlag = true;
});
