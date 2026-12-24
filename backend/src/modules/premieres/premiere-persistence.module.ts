import { Module } from '@nestjs/common';
import { PremiereRepository } from './premiere.repository';

@Module({ providers: [PremiereRepository], exports: [PremiereRepository] })
export class PremierePersistenceModule {}
