
import axios from 'axios';
import { Comment, CommentFetchResult, SessionData } from './types';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export class YouTubeCommentService {
  
  static async initialize(videoId: string): Promise<SessionData | null> {
    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    
    try {
      const response = await axios.get(videoUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'en-US,en;q=0.9',
        }
      });
      const html = response.data;

      let apiKey = '';
      let clientVersion = '2.20240101.00.00';

      const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
      if (apiKeyMatch) apiKey = apiKeyMatch[1];

      const clientVersionMatch = html.match(/"clientVersion":"([\d.]+)"/);
      if (clientVersionMatch) clientVersion = clientVersionMatch[1];

      const initialDataMatch = html.match(/var ytInitialData\s*=\s*({.+?});/);
      if (!initialDataMatch) throw new Error('Could not find ytInitialData');

      const initialData = JSON.parse(initialDataMatch[1]);
      const continuation = this.findInitialContinuation(initialData);

      if (!continuation || !apiKey) return null;

      const sessionContext = {
        client: {
          clientName: 'WEB',
          clientVersion: clientVersion,
        }
      };

      return { apiKey, clientVersion, continuation, sessionContext };

    } catch (error) {
      console.error('Error initializing YouTube session:', error);
      throw error;
    }
  }

  static async getNextBatch(videoId: string, sessionData: SessionData): Promise<CommentFetchResult> {
    const { apiKey, continuation, sessionContext } = sessionData;

    if (!continuation || !apiKey) {
      return { comments: [], nextContinuation: null };
    }

    const url = `https://www.youtube.com/youtubei/v1/next?key=${apiKey}`;
    
    try {
      const payload = {
        context: sessionContext,
        continuation: continuation
      };

      const response = await this.requestWithRetry(() => 
        axios.post(url, payload, {
          headers: {
            'User-Agent': USER_AGENT,
            'Content-Type': 'application/json',
            'Origin': 'https://www.youtube.com',
            'Referer': `https://www.youtube.com/watch?v=${videoId}`
          }
        })
      );

      const data = response.data;
      return this.parseResponse(data);

    } catch (error) {
      console.error('Error fetching comments batch:', error);
      throw error;
    }
  }

  private static async requestWithRetry(requestFn: () => Promise<any>, retries = 3, delayMs = 2000): Promise<any> {
    try {
      return await requestFn();
    } catch (error: any) {
      if (retries > 0 && (error.response?.status === 403 || error.response?.status === 429)) {
        console.warn(`Request failed with ${error.response.status}. Retrying in ${delayMs}ms... (${retries} retries left)`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
        // Exponential backoff
        return this.requestWithRetry(requestFn, retries - 1, delayMs * 2);
      }
      throw error;
    }
  }

  private static findInitialContinuation(data: any): string | null {
    const contents = data.contents?.twoColumnWatchNextResults?.results?.results?.contents;
    if (!contents) return null;

    for (const item of contents) {
      const section = item.itemSectionRenderer;
      if (section && section.sectionIdentifier === 'comment-item-section') {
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

  private static parseResponse(data: any): CommentFetchResult {
    const comments: Comment[] = [];
    let nextContinuation: string | null = null;
    
    const entityMap = new Map<string, any>();
    if (data.frameworkUpdates?.entityBatchUpdate?.mutations) {
      for (const mutation of data.frameworkUpdates.entityBatchUpdate.mutations) {
        if (mutation.payload?.commentEntityPayload) {
          entityMap.set(mutation.entityKey, mutation.payload.commentEntityPayload);
        }
      }
    }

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
                            comments.push(this.extractCommentData(comment.commentRenderer));
                        } else if (commentViewModel) {
                            const commentKey = commentViewModel.commentKey;
                            const entity = entityMap.get(commentKey);
                            if (entity) {
                                comments.push(this.extractCommentEntityData(entity, commentViewModel.commentId));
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

  private static extractCommentData(renderer: any): Comment {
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

  private static extractCommentEntityData(entity: any, commentId: string): Comment {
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
