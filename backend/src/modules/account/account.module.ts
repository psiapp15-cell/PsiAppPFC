import { Module } from '@nestjs/common';
import { AccountController, PasswordResetController } from './account.controller';

@Module({ controllers: [AccountController, PasswordResetController] })
export class AccountModule {}
