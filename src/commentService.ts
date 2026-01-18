import axios from 'axios';
import { Comment, CommentFetchResult } from './types';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export class YouTubeCommentService {
  private videoId: string;
  private apiKey: string | null = null;
  private clientVersion: string = '2.20240101.00.00'; // Fallback
  private continuation: string | null = null;
  private sessionContext: any = null;

  constructor(videoId: string) {
    this.videoId = videoId;
  }

  /**
   * Initializes the session by fetching the video page and extracting necessary data.
   * Returns true if comments are found/enabled, false otherwise.
   */
  async initialize(): Promise<boolean> {
    const videoUrl = `https://www.youtube.com/watch?v=${this.videoId}`;
    
    try {
      const response = await axios.get(videoUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'en-US,en;q=0.9',
        }
      });
      const html = response.data;

      // Extract API Key
      const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
      if (apiKeyMatch) {
        this.apiKey = apiKeyMatch[1];
      }

      // Extract Client Version
      const clientVersionMatch = html.match(/"clientVersion":"([\d.]+)"/);
      if (clientVersionMatch) {
        this.clientVersion = clientVersionMatch[1];
      }

      // Extract ytInitialData
      const initialDataMatch = html.match(/var ytInitialData\s*=\s*({.+?});/);
      if (!initialDataMatch) {
        throw new Error('Could not find ytInitialData');
      }

      const initialData = JSON.parse(initialDataMatch[1]);
      
      // Find the initial continuation token for comments
      this.continuation = this.findInitialContinuation(initialData);

      if (!this.continuation) {
        console.warn('No comment continuation token found. Comments might be disabled or empty.');
        return false;
      }

      // Basic context for future requests
      this.sessionContext = {
        client: {
          clientName: 'WEB',
          clientVersion: this.clientVersion,
        }
      };

      return true;

    } catch (error) {
      console.error('Error initializing YouTube session:', error);
      throw error;
    }
  }

  async getNextBatch(): Promise<CommentFetchResult> {
    if (!this.continuation || !this.apiKey) {
      return { comments: [], nextContinuation: null };
    }

    const url = `https://www.youtube.com/youtubei/v1/next?key=${this.apiKey}`;
    
    try {
      const payload = {
        context: this.sessionContext,
        continuation: this.continuation
      };

      const response = await axios.post(url, payload, {
        headers: {
          'User-Agent': USER_AGENT,
          'Content-Type': 'application/json',
          'Origin': 'https://www.youtube.com',
          'Referer': `https://www.youtube.com/watch?v=${this.videoId}`
        }
      });

      const data = response.data;
      const { comments, nextContinuation } = this.parseResponse(data);
      
      this.continuation = nextContinuation;
      
      return { comments, nextContinuation };

    } catch (error) {
      console.error('Error fetching comments batch:', error);
      throw error;
    }
  }

  private findInitialContinuation(data: any): string | null {
    // Traverse the object to find the comment section
    // Structure varies, usually under twoColumnWatchNextResults -> results -> results -> contents
    
    const contents = data.contents?.twoColumnWatchNextResults?.results?.results?.contents;
    
    if (!contents) return null;

    // Look for itemSectionRenderer with sectionIdentifier "comment-item-section"
    for (const item of contents) {
      const section = item.itemSectionRenderer;
      if (section && section.sectionIdentifier === 'comment-item-section') {
        // The continuation is usually in the contents of this section
        // But often initially it's just a header and a continuation wrapper
        const contents = section.contents;
        if (contents) {
            for (const content of contents) {
                if (content.continuationItemRenderer) {
                    return content.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
                }
            }
        }
      }
    }
    
    return null;
  }

  private parseResponse(data: any): CommentFetchResult {
    const comments: Comment[] = [];
    let nextContinuation: string | null = null;
    
    // 1. Build Entity Map from frameworkUpdates
    const entityMap = new Map<string, any>();
    if (data.frameworkUpdates?.entityBatchUpdate?.mutations) {
      for (const mutation of data.frameworkUpdates.entityBatchUpdate.mutations) {
        if (mutation.payload?.commentEntityPayload) {
          entityMap.set(mutation.entityKey, mutation.payload.commentEntityPayload);
        }
      }
    }

    // 2. Process actions/endpoints
    if (data.onResponseReceivedEndpoints) {
        for (const endpoint of data.onResponseReceivedEndpoints) {
            const continuationItems = endpoint.appendContinuationItemsAction?.continuationItems || 
                                    endpoint.reloadContinuationItemsCommand?.continuationItems;
            
            if (continuationItems) {
                for (const item of continuationItems) {
                    if (item.commentThreadRenderer) {
                        const comment = item.commentThreadRenderer.comment;
                        const commentViewModel = item.commentThreadRenderer.commentViewModel?.commentViewModel;

                        if (comment && comment.commentRenderer) {
                            // Old format
                            comments.push(this.extractCommentData(comment.commentRenderer));
                        } else if (commentViewModel) {
                            // New format using Entity Store
                            const commentKey = commentViewModel.commentKey;
                            const entity = entityMap.get(commentKey);
                            if (entity) {
                                comments.push(this.extractCommentEntityData(entity, commentViewModel.commentId));
                            } else {
                                // Sometimes the entity is not in the same batch, or structure is different
                                // But usually it is in frameworkUpdates
                                // console.warn('Comment entity not found for key:', commentKey);
                            }
                        }
                    } else if (item.continuationItemRenderer) {
                        nextContinuation = item.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
                    }
                }
            }
        }
    }

    return { comments, nextContinuation };
  }

  private extractCommentData(renderer: any): Comment {
    return {
      id: renderer.commentId,
      author: renderer.authorText?.simpleText,
      text: renderer.contentText?.runs?.map((r: any) => r.text).join('') || '',
      publishedTime: renderer.publishedTimeText?.runs?.[0]?.text || '',
      likes: renderer.voteCount?.simpleText || renderer.voteCount?.accessibility?.accessibilityData?.label || '0', 
      authorThumbnail: renderer.authorThumbnail?.thumbnails?.[0]?.url,
      replyCount: renderer.replyCount || 0
    };
  }

  private extractCommentEntityData(entity: any, commentId: string): Comment {
    return {
      id: commentId,
      author: entity.author?.displayName || '',
      text: entity.properties?.content?.content || '',
      publishedTime: entity.properties?.publishedTime || '',
      likes: entity.toolbar?.likeCountLiked || entity.toolbar?.likeCountNotLiked || '0', 
      authorThumbnail: entity.author?.avatar?.image?.sources?.[0]?.url,
      replyCount: entity.toolbar?.replyCount || 0
    };
  }
}
