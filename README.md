# YouTube Comment Downloader (Node.js/TypeScript)

A core module to fetch comments from YouTube videos without using the official Data API. It mimics the behavior of `yt-dlp` by using the internal InnerTube API.

## Features
- Fetches comments using `https://www.youtube.com/youtubei/v1/next`.
- Handles pagination (continuation tokens).
- Supports modern YouTube response formats (Entity Store / `commentViewModel`).
- No API key required (extracts it from the video page).

## Usage

1. Install dependencies:
   ```bash
   npm install
   ```

2. Run the example:
   ```bash
   npx ts-node src/index.ts
   ```

3. Use in your code:
   ```typescript
   import { YouTubeCommentService } from './commentService';

   const service = new YouTubeCommentService('VIDEO_ID');
   await service.initialize();
   
   const { comments, nextContinuation } = await service.getNextBatch();
   console.log(comments);
   ```

## Files
- `src/commentService.ts`: Core logic.
- `src/types.ts`: TypeScript interfaces.
- `src/index.ts`: Example usage script.
