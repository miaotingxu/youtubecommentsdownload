export interface Comment {
  id: string;
  author: string;
  text: string;
  publishedTime: string;
  likes: string; // concise string like "1.2K" or number if parsed
  authorThumbnail?: string;
  replyCount?: number;
}

export interface CommentFetchResult {
  comments: Comment[];
  nextContinuation: string | null;
}
