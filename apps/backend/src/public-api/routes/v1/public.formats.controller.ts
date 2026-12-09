import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@vibeschedule/nestjs-libraries/user/org.from.request';
import { FormatsService } from '@vibeschedule/nestjs-libraries/database/prisma/formats/formats.service';
import {
  FeedPostFormatDto,
  FormatAssetDto,
  FormatDetailQueryDto,
  FormatDto,
  FormatLogDto,
  FormatReferencePostDto,
  FormatsOverviewQueryDto,
  IntegrationFormatDto,
  MergeFormatDto,
  UpdateFormatDto,
} from '@vibeschedule/nestjs-libraries/dtos/formats/format.dto';
import { channelFilter } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/channel.filter';

@Controller('/public/v1/formats')
export class PublicFormatsController {
  constructor(private _formatsService: FormatsService) {}

  @Get('/')
  list(@GetOrgFromRequest() org: Organization) {
    return this._formatsService.list(org.id);
  }

  @Get('/overview')
  overview(
    @GetOrgFromRequest() org: Organization,
    @Query() query: FormatsOverviewQueryDto
  ) {
    return this._formatsService.overview(
      org.id,
      channelFilter(query),
      query.days || 30
    );
  }

  // format of a published post, also one posted by hand outside vibeschedule
  @Put('/posts/:integrationId')
  setPostFormat(
    @GetOrgFromRequest() org: Organization,
    @Param('integrationId') integrationId: string,
    @Body() body: FeedPostFormatDto
  ) {
    return this._formatsService.setFeedPostFormat(org.id, integrationId, body);
  }

  @Get('/:id')
  detail(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Query() query: FormatDetailQueryDto
  ) {
    return this._formatsService.detail(org.id, id, query);
  }

  @Post('/')
  create(@GetOrgFromRequest() org: Organization, @Body() body: FormatDto) {
    return this._formatsService.create(org.id, body);
  }

  @Put('/:id')
  update(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: UpdateFormatDto
  ) {
    return this._formatsService.update(org.id, id, body, null);
  }

  @Delete('/:id')
  remove(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._formatsService.remove(org.id, id);
  }

  @Post('/:id/logs')
  addLog(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: FormatLogDto
  ) {
    return this._formatsService.addLog(org.id, id, body, null);
  }

  @Delete('/:id/logs/:logId')
  removeLog(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('logId') logId: string
  ) {
    return this._formatsService.removeLog(org.id, id, logId);
  }

  @Post('/:id/assets')
  addAsset(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: FormatAssetDto
  ) {
    return this._formatsService.addAsset(org.id, id, body);
  }

  @Delete('/:id/assets/:assetId')
  removeAsset(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('assetId') assetId: string
  ) {
    return this._formatsService.removeAsset(org.id, id, assetId);
  }

  // pins a published post as an example of the format
  @Put('/:id/references')
  setReference(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: FormatReferencePostDto
  ) {
    return this._formatsService.setReference(org.id, id, body);
  }

  @Delete('/:id/references/:refId')
  removeReference(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('refId') refId: string
  ) {
    return this._formatsService.removeReference(org.id, id, refId);
  }

  // moves everything of sourceFormatId to this format and deletes it
  @Post('/:id/merge')
  merge(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: MergeFormatDto
  ) {
    return this._formatsService.merge(org.id, id, body.sourceFormatId, null);
  }

  @Put('/:id/integrations/:integrationId')
  assign(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('integrationId') integrationId: string,
    @Body() body: IntegrationFormatDto
  ) {
    return this._formatsService.assign(org.id, id, integrationId, body);
  }

  @Delete('/:id/integrations/:integrationId')
  unassign(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('integrationId') integrationId: string
  ) {
    return this._formatsService.unassign(org.id, id, integrationId);
  }
}
