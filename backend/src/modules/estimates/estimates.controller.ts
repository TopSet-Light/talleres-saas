import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import {
  CreateEstimateDto,
  EstimateItemDto,
  ListEstimatesQuery,
  UpdateEstimateDto,
} from './dto';
import { EstimatePdfService } from './estimate-pdf.service';
import { EstimatesService } from './estimates.service';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: 404 });

/** TS-41 · Presupuestos. Solo Dueño y Recepción: el Mecánico no ve precios. */
@Controller('estimates')
@UseGuards(AccessGuard)
@RequirePermission('estimates.manage')
export class EstimatesController {
  constructor(
    private readonly estimates: EstimatesService,
    private readonly pdf: EstimatePdfService,
  ) {}

  @Post()
  create(@CurrentAccess() access: Access, @Body() dto: CreateEstimateDto) {
    return this.estimates.create(access, dto);
  }

  @Get()
  list(@CurrentAccess() access: Access, @Query() query: ListEstimatesQuery) {
    return this.estimates.list(access, query);
  }

  @Get(':id')
  get(@CurrentAccess() access: Access, @Param('id', uuid()) id: string) {
    return this.estimates.get(access, id);
  }

  /** Cabecera completa de un Borrador, incluido el descuento. */
  @Put(':id')
  update(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateEstimateDto,
  ) {
    return this.estimates.update(access, id, dto);
  }

  /** Devuelve el presupuesto completo con los importes recalculados. */
  @Post(':id/items')
  addItem(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: EstimateItemDto,
  ) {
    return this.estimates.addItem(access, id, dto);
  }

  @Put(':id/items/:itemId')
  updateItem(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Param('itemId', uuid()) itemId: string,
    @Body() dto: EstimateItemDto,
  ) {
    return this.estimates.updateItem(access, id, itemId, dto);
  }

  @Delete(':id/items/:itemId')
  removeItem(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Param('itemId', uuid()) itemId: string,
  ) {
    return this.estimates.removeItem(access, id, itemId);
  }

  /** Marca el presupuesto como Enviado y congela la copia emitida. */
  @Post(':id/send')
  @HttpCode(200)
  send(@CurrentAccess() access: Access, @Param('id', uuid()) id: string) {
    return this.estimates.send(access, id);
  }

  /** PRE-04 · Se genera en esta misma respuesta; no se guarda. */
  @Get(':id/pdf')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async readPdf(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
  ) {
    const { content, filename } = await this.pdf.render(access, id);
    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: `inline; filename="${filename}"`,
      length: content.length,
    });
  }
}
