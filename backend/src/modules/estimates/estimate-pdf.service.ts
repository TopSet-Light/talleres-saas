import { Injectable } from '@nestjs/common';
import type { Access } from '../auth/access';
import { WorkshopSettingsService } from '../workshop-settings/workshop-settings.service';
import { renderEstimatePdf } from './estimate-pdf';
import { EstimatesService } from './estimates.service';

/** PRE-04 · PDF comercial bajo demanda. La descarga no cambia el estado del presupuesto. */
@Injectable()
export class EstimatePdfService {
  constructor(
    private readonly estimates: EstimatesService,
    private readonly settings: WorkshopSettingsService,
  ) {}

  async render(access: Access, id: string, version?: number) {
    const content =
      version === undefined
        ? await this.estimates.pdfContent(access, id)
        : (await this.estimates.getVersion(access, id, version)).content;
    const suffix = version === undefined ? '' : `-v${version}`;
    const logo = await this.settings.readLogoForPdf(access);
    return {
      content: await renderEstimatePdf(content, logo),
      filename: `presupuesto-${content.number}${suffix}.pdf`,
    };
  }
}
