import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { User } from '@docmost/db/types/entity.types';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { RequireSessionAuth } from '../../common/decorators/require-session-auth.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { UserRole } from '../../common/helpers/types/permission';
import {
  AI_CHAT_THROTTLER,
  ALL_NAMED_THROTTLERS_SKIPPED,
} from '../../integrations/throttle/throttler-names';
import { UserThrottlerGuard } from '../../integrations/throttle/user-throttler.guard';
import { AskAiDto, UpdateAskAiSettingsDto } from './ask-ai.dto';
import { AskAiSettingsService } from './ask-ai-settings.service';
import { AskAiService } from './ask-ai.service';

@Controller('ask-ai')
export class AskAiController {
  constructor(
    private readonly askAiService: AskAiService,
    private readonly settingsService: AskAiSettingsService,
  ) {}

  @RequireSessionAuth()
  @UseGuards(JwtAuthGuard, UserThrottlerGuard)
  @SkipThrottle({ ...ALL_NAMED_THROTTLERS_SKIPPED, [AI_CHAT_THROTTLER]: false })
  @HttpCode(HttpStatus.OK)
  @Post()
  async ask(@Body() dto: AskAiDto, @AuthUser() user: User) {
    this.assertOwner(user);
    return this.askAiService.ask(dto, user);
  }

  @RequireSessionAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('settings')
  async getSettings(@AuthUser() user: User) {
    this.assertOwner(user);
    return this.settingsService.getSettings(user.workspaceId);
  }

  @RequireSessionAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('settings/update')
  async updateSettings(
    @Body() dto: UpdateAskAiSettingsDto,
    @AuthUser() user: User,
  ) {
    this.assertOwner(user);
    return this.settingsService.update(dto, user.workspaceId);
  }

  // study-ai runs on the owner's personal subscription or API key
  private assertOwner(user: User): void {
    if (user.role !== UserRole.OWNER) {
      throw new ForbiddenException('Only the workspace owner can use Ask AI');
    }
  }
}
