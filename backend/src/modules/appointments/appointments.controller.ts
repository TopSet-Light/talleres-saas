import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { AppointmentsService } from './appointments.service';
import {
  AvailabilityDto,
  CreateAppointmentDto,
  LinkRecordsDto,
  RangeDto,
  ReasonDto,
  ScheduleDto,
  SlotDto,
} from './dto';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });
@Controller('appointments')
@UseGuards(AccessGuard)
@RequirePermission('appointments.manage')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}
  @Get('schedule') schedule(@CurrentAccess() access: Access) {
    return this.appointments.schedule(access);
  }

  @Put('schedule')
  @RequirePermission('settings.manage')
  configure(@CurrentAccess() access: Access, @Body() dto: ScheduleDto) {
    return this.appointments.configure(access, dto);
  }

  @Get('availability') availability(
    @CurrentAccess() access: Access,
    @Query() query: AvailabilityDto,
  ) {
    return this.appointments.availability(access, query);
  }

  @Get() list(@CurrentAccess() access: Access, @Query() query: RangeDto) {
    return this.appointments.list(access, query);
  }

  @Get(':id') detail(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
  ) {
    return this.appointments.detail(access, id);
  }

  @Post() create(
    @CurrentAccess() access: Access,
    @Body() dto: CreateAppointmentDto,
  ) {
    return this.appointments.create(access, dto);
  }

  @Patch(':id/records')
  link(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: LinkRecordsDto,
  ) {
    return this.appointments.link(access, id, dto);
  }

  @Patch(':id/reason') edit(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.appointments.change(access, id, {
      action: 'EDITED',
      reason: dto.reason,
    });
  }

  @Patch(':id/reschedule') reschedule(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: SlotDto,
  ) {
    return this.appointments.change(access, id, {
      action: 'RESCHEDULED',
      slot: dto,
    });
  }

  @Patch(':id/cancel') cancel(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.appointments.change(access, id, {
      action: 'CANCELLED',
      reason: dto.reason,
    });
  }

  @Patch(':id/no-show') absent(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
  ) {
    return this.appointments.change(access, id, { action: 'NO_SHOW' });
  }
}
