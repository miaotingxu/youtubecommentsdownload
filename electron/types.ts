
export interface Comment {
  id: string;
  author: string;
  text: string;
  publishedTime: string;
  likes: string;
  authorThumbnail?: string;
  replyCount?: number;
}

export interface CommentFetchResult {
  comments: Comment[];
  nextContinuation: string | null;
}

export interface SessionData {
  apiKey: string;
  clientVersion: string;
  continuation: string | null;
  sessionContext: any;
}
