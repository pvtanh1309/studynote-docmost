import { Module } from '@nestjs/common';
import { PdfConversionController } from './pdf-conversion.controller';

@Module({
  controllers: [PdfConversionController],
})
export class PdfConversionModule {}
