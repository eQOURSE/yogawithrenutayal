import { Injectable } from '@nestjs/common';
import type { PersonalDataPurger } from './personal-data-purger';

@Injectable()
export class PersonalDataPurgerRegistry {
  private readonly purgers: PersonalDataPurger[] = [];

  register(purger: PersonalDataPurger): void {
    if (this.purgers.some((entry) => entry.name === purger.name))
      throw new Error(`Personal data purger already registered: ${purger.name}`);
    this.purgers.push(purger);
  }

  all(): readonly PersonalDataPurger[] {
    return this.purgers;
  }
}
