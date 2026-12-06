import { IsNotEmpty, IsString } from 'class-validator';

// the text field of the multipart upload of a post's media; the files come
// in order as `files`
export class FeedMediaDto {
  /** link of the post, its platform id or its PfM id */
  @IsString()
  @IsNotEmpty()
  post: string;
}
