import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  FormatKind,
  FormatLifecycle,
  FormatLogKind,
  FormatStatus,
} from '@prisma/client';
import type {
  FormatResource,
  FormatSpec,
} from '@vibeschedule/helpers/formats/format.metrics';

// What create and update take besides the name. `null` clears a field,
// a missing field stays as it is on update.
class FormatFieldsDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  /** the app the format is made for, null for none */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  appId?: string | null;

  @IsOptional()
  @IsEnum(FormatKind)
  kind?: FormatKind | null;

  /** content language, e.g. de or en */
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string | null;

  @IsOptional()
  @IsEnum(FormatLifecycle)
  lifecycle?: FormatLifecycle;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  retiredReason?: string | null;

  /** Markdown */
  @IsOptional()
  @IsString()
  @MaxLength(50000)
  playbook?: string | null;

  /** see FormatSpec in helpers/formats/format.metrics.ts */
  @IsOptional()
  @IsObject()
  spec?: FormatSpec | null;

  @IsOptional()
  @IsArray()
  resources?: FormatResource[] | null;
}

export class FormatDto extends FormatFieldsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;
}

export class UpdateFormatDto extends FormatFieldsDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  /** why the playbook changed, goes into the format's log */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeNote?: string;
}

export class IntegrationFormatDto {
  @IsOptional()
  @IsEnum(FormatStatus)
  status?: FormatStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class FormatsOverviewQueryDto {
  /** App id, `none` for channels without an app */
  @IsOptional()
  @IsString()
  app?: string;

  /** responsible user id, `me` for the signed-in user */
  @IsOptional()
  @IsString()
  user?: string;

  /** `no` leaves out clipper channels, otherwise `user` includes the channels of their clippers */
  @IsOptional()
  @IsString()
  clippers?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}

export class FeedPostFormatDto {
  /** share link, platform post id or PfM post id of the published post */
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  post: string;

  /** format id, null removes the format */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  formatId?: string | null;
}

export class FormatDetailQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number = 30;

  /** views from which a post counts as a hit, else the format's spec */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  hitThreshold?: number;
}

export class FormatLogDto {
  @IsOptional()
  @IsEnum(FormatLogKind)
  kind?: FormatLogKind;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  postUrl?: string | null;
}

export class FormatAssetDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label: string;

  /** R2 URL, link or path */
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  path: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  kind?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class FormatReferencePostDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  integrationId: string;

  /** share link or platform post id of the published post */
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  post: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class MergeFormatDto {
  /** the format that is merged into this one and then deleted */
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  sourceFormatId: string;
}
