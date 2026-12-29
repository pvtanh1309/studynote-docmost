import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  PayloadTooLargeException,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import * as bytes from 'bytes';
import { FastifyReply } from 'fastify';
import * as path from 'path';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { bufferMultipartFile } from '../../common/helpers';
import { FileInterceptor } from '../../common/interceptors/file.interceptor';
import { EnvironmentService } from '../environment/environment.service';
import { readOfficeArchive } from '../import/documents/imported-document';
import { convertToPdf } from './convert-to-pdf';

@Controller()
export class PdfConversionController {
  private readonly logger = new Logger(PdfConversionController.name);

  constructor(private readonly environmentService: EnvironmentService) {}

  @UseInterceptors(FileInterceptor)
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('files/convert-to-pdf')
  async convertToPdf(@Req() req: any, @Res() res: FastifyReply) {
    const gotenbergUrl = this.environmentService.getGotenbergUrl();
    if (!gotenbergUrl) {
      throw new ServiceUnavailableException(
        'PowerPoint embedding is not configured',
      );
    }

    const pptx = await this.readPresentation(req);

    let pdf: Buffer;
    try {
      pdf = await convertToPdf(gotenbergUrl, pptx, 'slides.pptx');
    } catch (err) {
      this.logger.error('PowerPoint conversion failed', err);
      throw new ServiceUnavailableException(
        'PowerPoint conversion is unavailable',
      );
    }
    res.header('Content-Type', 'application/pdf').send(pdf);
  }

  private async readPresentation(req: any): Promise<Buffer> {
    const sizeLimit = this.environmentService.getFileUploadSizeLimit();

    let fileName: string;
    let data: Buffer;
    try {
      const file = await req.file({
        limits: { fileSize: bytes(sizeLimit), fields: 0, files: 1 },
      });
      fileName = file.filename;
      data = await bufferMultipartFile(file);
    } catch (err: any) {
      if (err?.statusCode === 413) {
        throw new PayloadTooLargeException(
          `File too large. Exceeds the ${sizeLimit} limit`,
        );
      }
      this.logger.error(err);
      throw new BadRequestException('Failed to upload file');
    }

    // LibreOffice opens files by content, so a renamed HTML page must not reach it
    const files =
      path.extname(fileName).toLowerCase() === '.pptx'
        ? await readOfficeArchive(data).catch((): undefined => undefined)
        : undefined;
    if (!files?.has('ppt/presentation.xml')) {
      throw new BadRequestException('This is not a valid PowerPoint file');
    }
    return data;
  }
}
