import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@vibeschedule/nestjs-libraries/user/org.from.request';
import { IntegrationService } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/integration.service';
import { PostsService } from '@vibeschedule/nestjs-libraries/database/prisma/posts/posts.service';
import { MediaService } from '@vibeschedule/nestjs-libraries/database/prisma/media/media.service';
import { GetPostsDto } from '@vibeschedule/nestjs-libraries/dtos/posts/get.posts.dto';
import { CreatePostDto } from '@vibeschedule/nestjs-libraries/dtos/posts/create.post.dto';
import { UploadDto } from '@vibeschedule/nestjs-libraries/dtos/media/upload.dto';
import { GetMediaDto } from '@vibeschedule/nestjs-libraries/dtos/media/get.media.dto';
import { ManualOnlyDto } from '@vibeschedule/nestjs-libraries/dtos/integrations/manual.only.dto';
import { ManualPostsService } from '@vibeschedule/nestjs-libraries/database/prisma/posts/manual.posts.service';
import { MarkPostedDto } from '@vibeschedule/nestjs-libraries/dtos/posts/mark.posted.dto';
import { streamUploadOptions } from '@vibeschedule/nestjs-libraries/upload/multer.stream.engine';
import { assertValidPosts } from '@vibeschedule/backend/api/routes/posts.validation.exception';
import { analyticsDays } from '@vibeschedule/backend/api/routes/analytics.controller';
import { IntegrationAppDto } from '@vibeschedule/nestjs-libraries/dtos/integrations/app.dto';
import { IntegrationHandleDto } from '@vibeschedule/nestjs-libraries/dtos/integrations/integration.handle.dto';
import {
  IntegrationProfileDto,
  RefreshProfilesDto,
} from '@vibeschedule/nestjs-libraries/dtos/integrations/integration.profile.dto';
import { channelUrl } from '@vibeschedule/helpers/channels/channel.handle';
import {
  AddTeamMemberDto,
  ChannelUsersDto,
  ClipperAccountsDto,
} from '@vibeschedule/nestjs-libraries/dtos/settings/add.team.member.dto';
import { OrganizationService } from '@vibeschedule/nestjs-libraries/database/prisma/organizations/organization.service';
import { ClipperPayService } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/clipper.pay.service';
import { ChannelUsersService } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/channel.users.service';
import { toTeamUsers } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/integration.repository';
import { channelFilter } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/channel.filter';
import {
  isOfflineChannel,
  isPendingChannel,
} from '@vibeschedule/helpers/channels/pending.channel';
import { OfflineChannelDto } from '@vibeschedule/nestjs-libraries/dtos/integrations/offline.channel.dto';
import { OfflineFeedDto } from '@vibeschedule/nestjs-libraries/dtos/integrations/offline.feed.dto';
import { FeedMediaDto } from '@vibeschedule/nestjs-libraries/dtos/integrations/feed.media.dto';
import {
  MAX_MEDIA_FILE_SIZE,
  MAX_MEDIA_FILES,
} from '@vibeschedule/nestjs-libraries/database/prisma/integrations/feed.media.service';
import { postImageUrls } from '@vibeschedule/helpers/posts/post.media';

@Controller('/public/v1')
export class PublicIntegrationsController {
  constructor(
    private _integrationService: IntegrationService,
    private _postsService: PostsService,
    private _mediaService: MediaService,
    private _channelUsersService: ChannelUsersService,
    private _organizationService: OrganizationService,
    private _clipperPayService: ClipperPayService,
    private _manualPostsService: ManualPostsService
  ) {}

  @Get('/users')
  listUsers(@GetOrgFromRequest() org: Organization) {
    return this._channelUsersService.team(org.id);
  }

  // same as Settings > Nutzer: a login for a team member or a clipper
  @Post('/users')
  async createUser(
    @GetOrgFromRequest() org: Organization,
    @Body() body: AddTeamMemberDto
  ) {
    const user = await this._organizationService.addTeamMember(org.id, body);
    return {
      ...user,
      ...(await this._channelUsersService.setUserChannels(
        org.id,
        user.id,
        body.channels || []
      )),
    };
  }

  @Put('/clippers/:id/accounts')
  setClipperAccounts(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: ClipperAccountsDto
  ) {
    return this._clipperPayService.setAccounts(org.id, id, body.accounts);
  }

  @Get('/clippers/pay')
  clipperPay(
    @GetOrgFromRequest() org: Organization,
    @Query('month') month?: string
  ) {
    return this._clipperPayService.month(org.id, month);
  }

  @Get('/integrations')
  async listIntegrations(
    @GetOrgFromRequest() org: Organization,
    @Query('app') app?: string,
    @Query('user') user?: string,
    @Query('clippers') clippers?: string
  ) {
    return (
      await this._integrationService.getIntegrationsList(
        org.id,
        channelFilter({ app, user, clippers })
      )
    ).map((integration) => ({
      id: integration.id,
      name: integration.customName || integration.name,
      identifier: integration.providerIdentifier,
      picture: integration.picture,
      disabled: integration.disabled,
      // posts of this channel are published by hand, never through PfM
      manualOnly: integration.manualOnly,
      // a clipper's onboarding account that is not connected yet: plan its
      // posts here (by hand), they stay when it gets connected
      pending: isPendingChannel(integration),
      // never connected: posted by hand somewhere PfM does not reach
      offline: isOfflineChannel(integration),
      profile: integration.profile,
      // the real @ (PfM's profile is only the display name) and its page
      handle: integration.handle,
      url: channelUrl(integration.providerIdentifier, integration.handle),
      app: integration.app
        ? { id: integration.app.id, name: integration.app.name }
        : null,
      users: toTeamUsers(integration.users),
    }));
  }

  // a channel without a connection (pending.channel.ts), e.g. for an account
  // on a cloud phone; the responsible people are set with /integrations/:id/users
  @Post('/integrations/offline')
  createOffline(
    @GetOrgFromRequest() org: Organization,
    @Body() body: OfflineChannelDto
  ) {
    return this._integrationService.createOffline(org.id, body, null);
  }

  // what the public profile of a channel without a connection shows, read by
  // a collector without a login: its analytics and the numbers of its manual
  // posts, which get linked to their profile posts right away
  @Put('/integrations/:id/feed')
  async setOfflineFeed(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: OfflineFeedDto
  ) {
    const saved = await this._integrationService.saveOfflineFeed(
      org.id,
      id,
      body.posts
    );
    await this._manualPostsService.linkPending(org.id, id);
    return saved;
  }

  // The slides (or other images) of a published post for the media archive,
  // in order, e.g. read in a browser: the feed has only the cover of a
  // TikTok photo post. Multipart: `post` (link or id) and `files`.
  @Put('/integrations/:id/posts/media')
  @UseInterceptors(
    FilesInterceptor('files', MAX_MEDIA_FILES, {
      limits: { fileSize: MAX_MEDIA_FILE_SIZE },
    })
  )
  uploadPostMedia(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: FeedMediaDto,
    @UploadedFiles() files: Express.Multer.File[] = []
  ) {
    return this._integrationService.uploadFeedMedia(
      org.id,
      id,
      body.post,
      files
    );
  }

  @Put('/integrations/:id/app')
  setApp(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: IntegrationAppDto
  ) {
    return this._integrationService.setApp(org.id, id, body.appId || null);
  }

  // name and picture as TikTok shows them now (one channel or all TikTok
  // channels); the PfM sync keeps them afterwards
  @Post('/integrations/refresh-profiles')
  refreshProfiles(
    @GetOrgFromRequest() org: Organization,
    @Body() body: RefreshProfilesDto
  ) {
    return this._integrationService.refreshProfiles(org.id, body.id);
  }

  // name and/or picture (a link) by hand
  @Put('/integrations/:id/profile')
  setProfile(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: IntegrationProfileDto
  ) {
    return this._integrationService.setProfile(org.id, id, body);
  }

  // the @ on the platform: "@name", "name" or a profile link, "none" clears
  @Put('/integrations/:id/handle')
  setHandle(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: IntegrationHandleDto
  ) {
    return this._integrationService.setHandle(org.id, id, body.handle);
  }

  // a clipper among the users makes the channel manual-only
  @Put('/integrations/:id/users')
  setUsers(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: ChannelUsersDto
  ) {
    return this._channelUsersService.setChannelUsers(org.id, id, body.userIds);
  }

  // Takes over the accounts connected in PfM, e.g. after somebody finished
  // a connect link in a browser without a login
  @Post('/integrations/sync')
  syncIntegrations(@GetOrgFromRequest() org: Organization) {
    return this._channelUsersService.sync(org.id);
  }

  // The link the owner of an account opens to connect it
  @Get('/integrations/connect-url/:identifier')
  getConnectUrl(
    @GetOrgFromRequest() org: Organization,
    @Param('identifier') identifier: string
  ) {
    return this._integrationService.getConnectUrl(org.id, identifier, {});
  }

  // nothing of a manual-only channel goes to PfM, people post it themselves
  @Put('/integrations/:id/manual-only')
  setManualOnly(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: ManualOnlyDto
  ) {
    return this._postsService.setChannelManualOnly(org.id, id, body.manualOnly);
  }

  @Get('/integration-settings/:id')
  async getIntegrationSettings(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return {
      output: await this._integrationService.getSettingsSchema(org.id, id),
    };
  }

  @Post('/upload')
  @UseInterceptors(FileInterceptor('file', streamUploadOptions))
  upload(
    @GetOrgFromRequest() org: Organization,
    @UploadedFile('file') file: Express.Multer.File
  ) {
    if (!file) {
      throw new HttpException({ msg: 'No file provided' }, 400);
    }
    return this._mediaService.saveFile(
      org.id,
      file.filename,
      file.path,
      file.originalname
    );
  }

  @Post('/upload-from-url')
  uploadFromUrl(
    @GetOrgFromRequest() org: Organization,
    @Body() body: UploadDto
  ) {
    return this._mediaService.uploadFromUrl(org.id, body.url);
  }

  @Get('/media')
  getMedia(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetMediaDto
  ) {
    return this._mediaService.getMedia(org.id, query.page, query.search);
  }

  // `media=1` adds the media URLs of each post in order
  @Get('/posts')
  async getPosts(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetPostsDto
  ) {
    const withMedia = query.media === '1';
    const posts = await this._postsService.getPosts(
      org.id,
      query,
      channelFilter(query),
      withMedia
    );
    return {
      posts: withMedia
        ? posts.map(({ image, ...post }) => ({
            ...post,
            media: postImageUrls(image),
          }))
        : posts,
    };
  }

  @Post('/posts')
  async createPost(
    @GetOrgFromRequest() org: Organization,
    @Body() body: CreatePostDto,
    @Body('creationMethod') creationMethod?: string
  ) {
    assertValidPosts(
      await this._postsService.validatePosts(org.id, body.posts),
      body.type === 'draft'
    );
    return this._postsService.createPost(
      org.id,
      body,
      creationMethod === 'CLI' ? 'CLI' : 'API'
    );
  }

  @Delete('/posts/:id')
  async deletePost(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    const { group } = await this._postsService.getPost(org.id, id);
    return this._postsService.deletePost(org.id, group);
  }

  // a manual post somebody published by hand, e.g. on a cloud phone
  @Post('/posts/:id/posted')
  markPosted(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: MarkPostedDto
  ) {
    return this._manualPostsService.markPosted(org.id, null, id, body.url);
  }

  @Delete('/posts/:id/posted')
  unmarkPosted(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._manualPostsService.unmarkPosted(org.id, null, id);
  }

  @Delete('/posts/group/:group')
  deletePostByGroup(
    @GetOrgFromRequest() org: Organization,
    @Param('group') group: string
  ) {
    return this._postsService.deletePost(org.id, group);
  }

  @Get('/find-slot/:id')
  async findSlot(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return { date: await this._postsService.findFreeDateTime(org.id, id) };
  }

  @Get('/analytics/overview')
  getAnalyticsOverview(
    @GetOrgFromRequest() org: Organization,
    @Query('days') days: string,
    @Query('app') app?: string,
    @Query('user') user?: string,
    @Query('clippers') clippers?: string,
    @Query('fresh') fresh?: string
  ) {
    return this._integrationService.analyticsOverview(
      org.id,
      analyticsDays(days),
      channelFilter({ app, user, clippers }),
      fresh === '1'
    );
  }

  @Get('/analytics/account/:integration')
  getAccountAnalytics(
    @GetOrgFromRequest() org: Organization,
    @Param('integration') integration: string,
    @Query('days') days: string,
    @Query('fresh') fresh?: string,
    @Query('media') media?: string
  ) {
    return this._integrationService.accountAnalytics(
      org.id,
      integration,
      analyticsDays(days),
      fresh === '1',
      media === '1'
    );
  }

  @Get('/analytics/:integration')
  getAnalytics(
    @GetOrgFromRequest() org: Organization,
    @Param('integration') integration: string,
    @Query('date') date: string
  ) {
    return this._integrationService.analytics(
      org.id,
      integration,
      Number(date) > 0 ? Math.min(Number(date), 365) : 7
    );
  }

  @Get('/analytics/post/:postId')
  getPostAnalytics(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._postsService.postAnalytics(org.id, postId);
  }
}
