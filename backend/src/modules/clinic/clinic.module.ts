import { Module } from '@nestjs/common';
import { ClinicController, ClinicRegistrationController } from './clinic.controller';

@Module({ controllers: [ClinicController, ClinicRegistrationController] })
export class ClinicModule {}
