import { YouTubeCommentService } from './commentService';

async function main() {
  // Example Video ID (Rick Roll)
  const videoId = 'dQw4w9WgXcQ'; 
  console.log(`Fetching comments for video: ${videoId}`);

  const service = new YouTubeCommentService(videoId);
  
  try {
    const initialized = await service.initialize();
    if (!initialized) {
      console.log('Failed to initialize or comments disabled.');
      return;
    }

    let totalComments = 0;
    let page = 1;

    // Fetch first 2 pages as a test
    while (page <= 2) {
      console.log(`Fetching page ${page}...`);
      const { comments, nextContinuation } = await service.getNextBatch();
      
      if (comments.length === 0) {
        console.log('No more comments found.');
        break;
      }

      console.log(`Found ${comments.length} comments.`);
      comments.forEach(c => {
        console.log(`- [${c.publishedTime}] ${c.author}: ${c.text.substring(0, 50)}...`);
      });

      totalComments += comments.length;
      
      if (!nextContinuation) {
        console.log('Reached end of comments.');
        break;
      }
      
      page++;
      
      // Be nice to the API
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    console.log(`Total comments fetched in test: ${totalComments}`);

  } catch (error) {
    console.error('An error occurred:', error);
  }
}

main();
