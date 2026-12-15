import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  SESSION_COOKIE,
  sessionCookieOptions,
} from '../../common/session-cookie';
import { APP_CONFIG, AppConfig } from '../../config/app-config';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { TokenDto } from '../auth/dto';
import { AcceptInvitationDto, CreateInvitationDto } from './dto';
import { InvitationsService } from './invitations.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @UseGuards(AccessGuard)
  @RequirePermission('employees.invite')
  list(@CurrentAccess() access: Access) {
    return this.invitations.listPending(access);
  }

  @Post()
  @UseGuards(AccessGuard)
  @RequirePermission('employees.invite')
  create(@CurrentAccess() access: Access, @Body() dto: CreateInvitationDto) {
    return this.invitations.create(access, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AccessGuard)
  @RequirePermission('employees.invite')
  async revoke(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    await this.invitations.revoke(access, id);
  }

  // Rutas públicas: la autorización es la posesión del token de la invitación.
  @Post('preview')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  preview(@Body() dto: TokenDto) {
    return this.invitations.preview(dto.token);
  }

  @Post('accept')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  async accept(
    @Body() dto: AcceptInvitationDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Aceptar la invitación inicia la sesión de la persona nueva: devuelve lo mismo que el login.
    const { token, expiresAt, me } = await this.invitations.accept(dto);
    res.cookie(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(this.config, expiresAt),
    );
    // La cuenta se acaba de crear con contraseña y sin Google.
    return { ...me, googleLinked: false, passwordConfigured: true };
  }
}
