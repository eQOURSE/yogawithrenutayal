import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG } from '../../core/config/config.tokens';
import type { AppConfig } from '../../core/config/config.schema';

export const STUDENT_ENTITLEMENT = 'STUDENT_ENTITLEMENT';

export interface StudentEntitlement {
  hasActiveSubscription(studentId: string, at: Date): boolean | Promise<boolean>;
}

@Injectable()
export class DefaultStudentEntitlement implements StudentEntitlement {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  hasActiveSubscription(): boolean {
    // TODO(Task 28): replace with subscription_periods lookup (FR-015)
    return this.config.DEV_ENTITLE_ALL_STUDENTS;
  }
}
